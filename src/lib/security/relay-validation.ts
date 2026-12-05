export interface RelayValidationResult {
  valid: boolean;
  url?: URL;
  error?: string;
}

const ALLOWED_EVECHAIN_GET_PATHS = new Set(["/v1/network/info", "/v1/web4/summary", "/v1/ledger/events"]);
const ALLOWED_EVECHAIN_POST_PATTERNS = [
  /^\/v1\/transactions$/,
  /^\/v1\/web4\/read\/entities\/[A-Za-z0-9_.:-]{1,128}$/,
  /^\/v1\/web4\/read\/persons\/[A-Za-z0-9_.:-]{1,128}$/,
];

function stripBrackets(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "");
}

export function isLoopbackHost(hostname: string): boolean {
  const host = stripBrackets(hostname);
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export function isBlockedPrivateOrMetadataHost(hostname: string): boolean {
  const host = stripBrackets(hostname);
  if (
    host === "169.254.169.254" ||
    host === "metadata.google.internal" ||
    host === "100.100.100.200" ||
    host.startsWith("fe80:") ||
    host === "::" ||
    host === "0.0.0.0"
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 0) return true;
  }
  if (host.startsWith("fc") || host.startsWith("fd")) return true;
  return false;
}

export function validateEvechainRelayTarget(
  rawUrl: string,
  method: string,
  configuredOrigins: string[] = [],
): RelayValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, error: "Invalid target URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, error: "Target URL must use http or https" };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: "Target URL must not contain embedded credentials" };
  }
  const host = stripBrackets(parsed.hostname);
  if (!host) return { valid: false, error: "Target hostname is missing" };

  const originAllowed = configuredOrigins.includes(parsed.origin);
  if (!originAllowed) {
    if (isBlockedPrivateOrMetadataHost(host)) {
      return { valid: false, error: "Target host is blocked by SSRF protection" };
    }
    if (parsed.protocol === "http:" && !isLoopbackHost(host)) {
      return { valid: false, error: "Plain HTTP relay is restricted to localhost development endpoints" };
    }
  }

  const normalizedMethod = method.toUpperCase();
  const path = parsed.pathname;
  if (normalizedMethod === "GET") {
    if (!ALLOWED_EVECHAIN_GET_PATHS.has(path)) {
      return { valid: false, error: `Unsupported GET route for Evechain relay: ${path}` };
    }
    if (path === "/v1/ledger/events") {
      for (const [key, value] of parsed.searchParams.entries()) {
        if (key !== "limit" && key !== "offset") {
          return { valid: false, error: `Unexpected query parameter: ${key}` };
        }
        if (!/^\d+$/.test(value)) {
          return { valid: false, error: `Invalid numeric query parameter: ${key}` };
        }
      }
    } else if (parsed.search) {
      return { valid: false, error: "Unexpected query string on Evechain relay route" };
    }
  } else if (normalizedMethod === "POST") {
    if (!ALLOWED_EVECHAIN_POST_PATTERNS.some((pattern) => pattern.test(path))) {
      return { valid: false, error: `Unsupported POST route for Evechain relay: ${path}` };
    }
  } else {
    return { valid: false, error: "Only GET and POST are supported by the Evechain relay" };
  }

  return { valid: true, url: parsed };
}

export function validateModelRelayBaseUrl(
  rawBaseUrl: string,
  allowRemoteInference: boolean,
  configuredOrigins: string[] = [],
): RelayValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    return { valid: false, error: "Invalid model provider base URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, error: "Model endpoint must use http or https" };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: "Model endpoint must not embed credentials" };
  }
  const host = stripBrackets(parsed.hostname);
  const local = isLoopbackHost(host);
  if (!local && !allowRemoteInference) {
    return { valid: false, error: "Remote inference consent is required for non-local model endpoints" };
  }
  if (!configuredOrigins.includes(parsed.origin) && isBlockedPrivateOrMetadataHost(host)) {
    return { valid: false, error: "Model host is blocked by SSRF protection" };
  }
  if (!local && parsed.protocol !== "https:" && !configuredOrigins.includes(parsed.origin)) {
    return { valid: false, error: "Remote model endpoints must use HTTPS" };
  }
  return { valid: true, url: parsed };
}

export function containsSecretKeyMaterial(body: unknown, depth = 0): boolean {
  if (depth > 8 || body === null || typeof body !== "object") return false;
  if (Array.isArray(body)) {
    return body.some((item) => containsSecretKeyMaterial(item, depth + 1));
  }
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (
      lower === "private_key_hex" ||
      lower === "privatekey" ||
      lower === "private_key" ||
      lower === "signing_seed" ||
      lower === "mnemonic"
    ) {
      return true;
    }
    if (containsSecretKeyMaterial(value, depth + 1)) return true;
  }
  return false;
}
