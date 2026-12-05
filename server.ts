import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  containsSecretKeyMaterial,
  validateEvechainRelayTarget,
  validateModelRelayBaseUrl,
} from "./src/lib/security/relay-validation.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

function collectConfiguredOrigins(): string[] {
  const candidates = [
    process.env.EVECHAIN_SANDBOX_API_URL,
    process.env.EVECHAIN_BETA_API_URL,
    process.env.EVECHAIN_LIVE_API_URL,
    process.env.BOT_MODEL_BASE_URL,
  ];
  const origins: string[] = [];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      origins.push(new URL(candidate).origin);
    } catch {
      // Ignore malformed env entries here; UI validation reports them cleanly.
    }
  }
  return origins;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, maxRequests = 180, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.use("/api", (req, res, next) => {
    const ip = req.ip || "unknown";
    if (!checkRateLimit(ip)) {
      res.status(429).json({ message: "Too many API requests; please wait a moment." });
      return;
    }
    next();
  });

  // Non-secret runtime configuration exposed to the Studio UI
  app.get("/api/config", (_req, res) => {
    res.json({
      environments: {
        SANDBOX: {
          apiUrl: process.env.EVECHAIN_SANDBOX_API_URL ?? "",
          expectedNetworkId: process.env.EVECHAIN_SANDBOX_NETWORK_ID ?? "",
        },
        BETA: {
          apiUrl: process.env.EVECHAIN_BETA_API_URL ?? "",
          expectedNetworkId: process.env.EVECHAIN_BETA_NETWORK_ID ?? "",
        },
        LIVE: {
          apiUrl: process.env.EVECHAIN_LIVE_API_URL ?? "",
          expectedNetworkId: process.env.EVECHAIN_LIVE_NETWORK_ID ?? "",
        },
      },
      modelDefaults: {
        providerId: process.env.BOT_MODEL_PROVIDER || "openai-compatible",
        modelId: process.env.BOT_MODEL_ID ?? "",
        baseUrl: process.env.BOT_MODEL_BASE_URL ?? "",
        allowRemoteInference: process.env.BOT_MODEL_REMOTE_INFERENCE === "true",
        hasServerModelKey: Boolean(process.env.BOT_MODEL_API_KEY),
      },
    });
  });

  // Safe CORS-bypassing relay for already-signed Evechain transactions & public ledger reads
  app.post("/api/evechain/relay", async (req, res) => {
    const body = req.body as { targetUrl?: unknown; method?: unknown; body?: unknown } | undefined;
    if (!body || typeof body.targetUrl !== "string" || typeof body.method !== "string") {
      res.status(400).json({ message: "Relay request requires targetUrl and method" });
      return;
    }

    if (containsSecretKeyMaterial(body.body)) {
      res.status(400).json({
        message: "Security policy violation: private key material must never leave the browser",
      });
      return;
    }

    const validation = validateEvechainRelayTarget(
      body.targetUrl,
      body.method,
      collectConfiguredOrigins(),
    );
    if (!validation.valid || !validation.url) {
      res.status(400).json({ message: validation.error ?? "Invalid relay target" });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const upstream = await fetch(validation.url.toString(), {
        method: body.method.toUpperCase(),
        signal: controller.signal,
        headers: { "content-type": "application/json", accept: "application/json" },
        ...(body.method.toUpperCase() === "POST" && body.body !== undefined
          ? { body: JSON.stringify(body.body) }
          : {}),
      });
      const text = await upstream.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { message: text.slice(0, 1000) };
        }
      }
      res.status(upstream.status).json(parsed ?? {});
    } catch (error) {
      const msg =
        error instanceof Error && error.name === "AbortError"
          ? "Evechain node request timed out after 15s"
          : error instanceof Error
            ? error.message
            : "Failed to reach Evechain endpoint";
      res.status(502).json({ message: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  // Safe OpenAI-compatible inference relay (never exposes private keys; respects consent)
  app.post("/api/model/chat", async (req, res) => {
    const body = req.body as
      | {
          baseUrl?: unknown;
          allowRemoteInference?: unknown;
          apiKey?: unknown;
          payload?: unknown;
        }
      | undefined;

    if (
      !body ||
      typeof body.baseUrl !== "string" ||
      typeof body.allowRemoteInference !== "boolean" ||
      !body.payload ||
      typeof body.payload !== "object"
    ) {
      res.status(400).json({ message: "Model relay requires baseUrl, allowRemoteInference, and payload" });
      return;
    }

    if (containsSecretKeyMaterial(body.payload)) {
      res.status(400).json({
        message: "Security policy violation: private key material cannot enter model prompts",
      });
      return;
    }

    const validation = validateModelRelayBaseUrl(
      body.baseUrl,
      body.allowRemoteInference,
      collectConfiguredOrigins(),
    );
    if (!validation.valid || !validation.url) {
      res.status(400).json({ message: validation.error ?? "Invalid model provider URL" });
      return;
    }

    const apiKey =
      typeof body.apiKey === "string" && body.apiKey.trim().length > 0
        ? body.apiKey.trim()
        : process.env.BOT_MODEL_API_KEY?.trim();

    const endpoint = `${validation.url.toString().replace(/\/+$/, "")}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const upstream = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(body.payload),
      });
      const text = await upstream.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { error: text.slice(0, 1000) };
        }
      }
      res.status(upstream.status).json(parsed ?? {});
    } catch (error) {
      const msg =
        error instanceof Error && error.name === "AbortError"
          ? "Model provider request timed out after 60s"
          : error instanceof Error
            ? error.message
            : "Failed to reach model provider";
      res.status(502).json({ error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("/{*splat}", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Evechain Entity Studio listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Evechain Entity Studio server:", err);
  process.exit(1);
});
