import type { EnvironmentConfig, EnvironmentId } from "../../types/evechain";

export const DEFAULT_ENVIRONMENTS: Record<EnvironmentId, EnvironmentConfig> = {
  SANDBOX: {
    id: "SANDBOX",
    label: "Sandbox",
    apiUrl: "",
    expectedNetworkId: "",
    useRelay: true,
    connectionState: "UNCONFIGURED",
    protocolCompatible: false,
    networkInfo: null,
    lastError: null,
    lastCheckedAtMs: null,
  },
  BETA: {
    id: "BETA",
    label: "Beta",
    apiUrl: "",
    expectedNetworkId: "",
    useRelay: true,
    connectionState: "UNCONFIGURED",
    protocolCompatible: false,
    networkInfo: null,
    lastError: null,
    lastCheckedAtMs: null,
  },
  LIVE: {
    id: "LIVE",
    label: "Live",
    apiUrl: "",
    expectedNetworkId: "",
    useRelay: true,
    connectionState: "UNCONFIGURED",
    protocolCompatible: false,
    networkInfo: null,
    lastError: null,
    lastCheckedAtMs: null,
  },
};

export function validateEndpointUrl(rawUrl: string, envId: EnvironmentId): { valid: boolean; normalized: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalized: "", error: "API endpoint URL is required." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalized: "", error: "Enter a valid http:// or https:// URL." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, normalized: "", error: "Endpoint URL must use http:// or https://." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, normalized: "", error: "Endpoint URL must not embed credentials." };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (envId === "LIVE" && parsed.protocol !== "https:" && !isLocal) {
    return { valid: false, normalized: "", error: "LIVE environment requires HTTPS for remote endpoints." };
  }
  if (host === "169.254.169.254") {
    return { valid: false, normalized: "", error: "Metadata IP addresses are blocked." };
  }
  return { valid: true, normalized: parsed.toString().replace(/\/+$/, "") };
}
