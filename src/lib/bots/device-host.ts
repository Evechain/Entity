import type { ActionProposal, DeviceCapabilities, JsonValue, UserApproval } from "../../types/evechain";
import { evaluateProposal, type PolicyConfig, type PolicyDecision } from "./runtime";

export interface DeviceToolContext {
  agentId: string;
  ownerId: string;
  signal?: AbortSignal;
}

export type DeviceToolHandler = (
  args: Record<string, JsonValue>,
  context: DeviceToolContext,
) => Promise<JsonValue> | JsonValue;

export interface ToolExecutionResult {
  executed: boolean;
  decision: PolicyDecision;
  output?: JsonValue;
  error?: string;
}

function denied(reason: string): PolicyDecision {
  return { allowed: false, requiresApproval: false, effectiveRisk: "CRITICAL", reason };
}

function platformCapabilityAllowed(tool: string, capabilities: DeviceCapabilities): boolean {
  if ((tool.startsWith("external.call") || tool.startsWith("external.message")) && !capabilities.allow_outbound_calls) {
    return false;
  }
  if (tool.startsWith("voice.capture") && !capabilities.allow_microphone) return false;
  if (tool.startsWith("notifications.") && !capabilities.allow_notifications) return false;
  if (tool.startsWith("network.external") && !capabilities.allow_external_network) return false;
  return true;
}

export class DeviceToolHost {
  private readonly handlers = new Map<string, DeviceToolHandler>();

  constructor(
    private readonly capabilities: DeviceCapabilities,
    private readonly policy: PolicyConfig,
  ) {}

  register(name: string, handler: DeviceToolHandler): void {
    if (!/^[a-z][a-z0-9_.-]{1,127}$/.test(name)) throw new Error("Invalid device tool name");
    if (!this.capabilities.tools.has(name)) {
      throw new Error("Tool is not enabled by device capabilities");
    }
    if (this.handlers.has(name)) throw new Error("Device tool is already registered");
    this.handlers.set(name, handler);
  }

  listTools(): string[] {
    return [...this.handlers.keys()].sort();
  }

  async execute(
    proposal: ActionProposal,
    context: DeviceToolContext,
    approval?: UserApproval,
    now = Date.now(),
  ): Promise<ToolExecutionResult> {
    if (!context.agentId || context.agentId !== proposal.agent_id) {
      return {
        executed: false,
        decision: denied("Execution context does not belong to the Agent that proposed this action."),
      };
    }
    if (!context.ownerId.trim()) {
      return {
        executed: false,
        decision: denied("An owner identity is required for device actions."),
      };
    }
    if (context.signal?.aborted) {
      return { executed: false, decision: denied("Action was cancelled before execution.") };
    }
    if (!platformCapabilityAllowed(proposal.tool, this.capabilities)) {
      return {
        executed: false,
        decision: denied("Required device permission is disabled by the participant."),
      };
    }
    const decision = evaluateProposal(proposal, this.capabilities, this.policy, approval, now);
    if (!decision.allowed) return { executed: false, decision };

    const handler = this.handlers.get(proposal.tool);
    if (!handler) {
      return {
        executed: false,
        decision: { ...decision, allowed: false, reason: "Tool has not been registered by the host." },
      };
    }
    try {
      const output = await handler(proposal.arguments, context);
      return { executed: true, decision, output };
    } catch (error) {
      return {
        executed: false,
        decision,
        error: error instanceof Error ? error.message : "Device tool failed",
      };
    }
  }
}

export function normalizeHttpUrl(input: string): string {
  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    throw new Error("Enter a valid web address");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only HTTP and HTTPS links can be staged");
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new Error("The web address is not allowed");
  }
  return parsed.toString();
}

export interface BrowserToolMetadata {
  name: string;
  description: string;
  defaultRisk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  exampleArgs: Record<string, JsonValue>;
}

export const BROWSER_TOOL_CATALOG: BrowserToolMetadata[] = [
  {
    name: "notes.draft",
    description: "Draft a structured local note inside the Agent's encrypted browser journal.",
    defaultRisk: "LOW",
    exampleArgs: { title: "Weekly checklist", body: "Verify Sandbox Entity metadata." },
  },
  {
    name: "clipboard.write_text",
    description: "Copy an approved text snippet to the browser clipboard.",
    defaultRisk: "LOW",
    exampleArgs: { text: "ent_example" },
  },
  {
    name: "network.external.stage_url",
    description: "Validate and stage an external HTTP/HTTPS link for explicit user navigation.",
    defaultRisk: "MEDIUM",
    exampleArgs: { url: "https://github.com/Evechain/bots" },
  },
  {
    name: "notifications.notify",
    description: "Display a browser notification if browser permission has been granted.",
    defaultRisk: "MEDIUM",
    exampleArgs: { title: "Agent reminder", body: "Review pending Entity metadata." },
  },
  {
    name: "evechain.read_summary",
    description: "Query /v1/web4/summary from the currently connected Evechain network.",
    defaultRisk: "LOW",
    exampleArgs: {},
  },
];

export function createBrowserToolHost(options: {
  policy: PolicyConfig;
  allowNotifications?: boolean;
  allowExternalNetwork?: boolean;
  onDraftNote?: (note: { title: string; body: string }) => Promise<void> | void;
  onReadSummary?: () => Promise<JsonValue>;
}): DeviceToolHost {
  const capabilities: DeviceCapabilities = {
    tools: new Set(BROWSER_TOOL_CATALOG.map((item) => item.name)),
    max_compute_units: 1000,
    max_storage_bytes: 512 * 1024,
    allow_background: false,
    allow_microphone: false,
    allow_notifications: options.allowNotifications ?? true,
    allow_outbound_calls: false,
    allow_external_network: options.allowExternalNetwork ?? true,
  };

  const host = new DeviceToolHost(capabilities, options.policy);

  host.register("notes.draft", async (args) => {
    const title = String(args.title ?? "").trim().slice(0, 120);
    const body = String(args.body ?? "").trim().slice(0, 4000);
    if (!title || !body) throw new Error("Note title and body are required");
    await options.onDraftNote?.({ title, body });
    return { saved: true, title, length: body.length };
  });

  host.register("clipboard.write_text", async (args) => {
    const text = String(args.text ?? "");
    if (!text || text.length > 4000) {
      throw new Error("Clipboard text must be between 1 and 4000 characters");
    }
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      throw new Error("Browser clipboard API is unavailable in this context");
    }
    await navigator.clipboard.writeText(text);
    return { copied: true, length: text.length };
  });

  host.register("network.external.stage_url", (args) => {
    const url = normalizeHttpUrl(String(args.url ?? ""));
    return { staged: true, url };
  });

  host.register("notifications.notify", async (args) => {
    if (typeof Notification === "undefined") {
      throw new Error("Browser Notification API is unavailable in this environment");
    }
    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }
    if (permission !== "granted") {
      throw new Error("Browser notification permission was not granted");
    }
    const title = String(args.title ?? "Evechain Agent").slice(0, 80);
    const body = String(args.body ?? "").slice(0, 180);
    new Notification(title, { body });
    return { delivered: true, title };
  });

  host.register("evechain.read_summary", async () => {
    if (!options.onReadSummary) {
      throw new Error("No connected Evechain network is available to query summary");
    }
    return options.onReadSummary();
  });

  return host;
}
