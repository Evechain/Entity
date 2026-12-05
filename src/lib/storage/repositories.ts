import { blake3Hex, canonicalJsonBytes, createId, verifyLedgerEvent } from "../bots/canonical";
import type {
  AgentEvent,
  AgentEventKind,
  AgentV2,
  EnvironmentConfig,
  EnvironmentId,
  JsonValue,
  LedgerEvent,
  StudioActivityItem,
  TrackedEntityRef,
} from "../../types/evechain";
import type { JsonVault } from "./vault-types";

interface ProfileDocument {
  version: 1;
  agents: Record<string, AgentV2>;
}

export class DeviceAgentRepository {
  constructor(private readonly vault: JsonVault) {}

  private async root(): Promise<Record<string, unknown>> {
    return this.vault.load<Record<string, unknown>>({});
  }

  private document(root: Record<string, unknown>): ProfileDocument {
    const current = root["agent-profile-store"];
    if (current && typeof current === "object" && !Array.isArray(current)) {
      const candidate = current as Partial<ProfileDocument>;
      if (candidate.version === 1 && candidate.agents && typeof candidate.agents === "object") {
        return candidate as ProfileDocument;
      }
    }
    return { version: 1, agents: {} };
  }

  async list(): Promise<AgentV2[]> {
    const root = await this.root();
    return Object.values(this.document(root).agents).sort((a, b) => b.created_at_ms - a.created_at_ms);
  }

  async load(agentId: string): Promise<AgentV2 | null> {
    const root = await this.root();
    return this.document(root).agents[agentId] ?? null;
  }

  async save(agent: AgentV2): Promise<void> {
    const root = await this.root();
    const document = this.document(root);
    document.agents[agent.agent_id] = agent;
    root["agent-profile-store"] = document;
    await this.vault.save(root);
  }

  async removeLocalProfile(agentId: string): Promise<void> {
    const root = await this.root();
    const document = this.document(root);
    delete document.agents[agentId];
    root["agent-profile-store"] = document;
    await this.vault.save(root);
  }
}

export interface DeviceAgentPrivateKeyRecord {
  public_key_hex: string;
  private_key_hex: string;
}

export class DeviceAgentKeyRepository {
  constructor(private readonly vault: JsonVault) {}

  async persist(agentId: string, record: DeviceAgentPrivateKeyRecord): Promise<void> {
    if (
      !/^[0-9a-f]{64}$/i.test(record.public_key_hex) ||
      !/^[0-9a-f]{64}$/i.test(record.private_key_hex)
    ) {
      throw new Error("Agent key record must contain 32-byte Ed25519 hex values");
    }
    const root = await this.vault.load<Record<string, unknown>>({});
    const raw = root["agent-device-key-store"];
    const keys =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, DeviceAgentPrivateKeyRecord>)
        : {};
    keys[agentId] = { ...record };
    root["agent-device-key-store"] = keys;
    await this.vault.save(root);
  }

  async load(agentId: string): Promise<DeviceAgentPrivateKeyRecord | null> {
    const root = await this.vault.load<Record<string, unknown>>({});
    const raw = root["agent-device-key-store"];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const record = (raw as Record<string, DeviceAgentPrivateKeyRecord>)[agentId];
    if (!record) return null;
    if (
      !/^[0-9a-f]{64}$/i.test(record.public_key_hex) ||
      !/^[0-9a-f]{64}$/i.test(record.private_key_hex)
    ) {
      throw new Error("Stored Agent key record is malformed");
    }
    return { ...record };
  }

  async remove(agentId: string): Promise<void> {
    const root = await this.vault.load<Record<string, unknown>>({});
    const raw = root["agent-device-key-store"];
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      delete (raw as Record<string, DeviceAgentPrivateKeyRecord>)[agentId];
      root["agent-device-key-store"] = raw;
      await this.vault.save(root);
    }
  }
}

export interface SemanticSummary {
  summary_id: string;
  agent_id: string;
  through_sequence: number;
  anchor_root: string;
  event_count: number;
  topics: string[];
  compacted_at_ms: number;
}

export interface AgentMemorySnapshot {
  version: 1;
  agent_id: string;
  events: AgentEvent[];
  semantic_summaries: SemanticSummary[];
  last_known_root: string;
  next_sequence: number;
  network_history_cursor: number;
}

function emptySnapshot(agentId: string): AgentMemorySnapshot {
  return {
    version: 1,
    agent_id: agentId,
    events: [],
    semantic_summaries: [],
    last_known_root: "",
    next_sequence: 1,
    network_history_cursor: 0,
  };
}

function calculateEventHash(event: AgentEvent): string {
  const { hash, ...base } = event;
  void hash;
  return blake3Hex(canonicalJsonBytes(base));
}

function objectValue(value: JsonValue): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function referencesAgent(event: LedgerEvent, agentId: string, publicKey: string): boolean {
  if (event.actor_pubkey.toLowerCase() === publicKey.toLowerCase()) return true;
  const data = objectValue(event.payload);
  const agent = objectValue((data.agent ?? null) as JsonValue);
  const assignment = objectValue((data.assignment ?? null) as JsonValue);
  const grant = objectValue((data.grant ?? null) as JsonValue);
  const subject = objectValue((grant.subject ?? data.subject ?? null) as JsonValue);
  return (
    data.agent_id === agentId ||
    agent.agent_id === agentId ||
    assignment.agent_id === agentId ||
    (subject.kind === "AGENT" && subject.id === agentId)
  );
}

export class DeviceMemoryStore {
  constructor(private readonly vault: JsonVault, private readonly agentId: string) {}

  private key(): string {
    return "agent-memory:" + this.agentId;
  }

  private async all(): Promise<Record<string, unknown>> {
    return this.vault.load<Record<string, unknown>>({});
  }

  async snapshot(): Promise<AgentMemorySnapshot> {
    const all = await this.all();
    return (all[this.key()] as AgentMemorySnapshot | undefined) ?? emptySnapshot(this.agentId);
  }

  async removeLocalJournal(): Promise<void> {
    const all = await this.all();
    if (Object.prototype.hasOwnProperty.call(all, this.key())) {
      delete all[this.key()];
      await this.vault.save(all);
    }
  }

  async append(kind: AgentEventKind, payload: JsonValue, confidence = 1, now = Date.now()): Promise<AgentEvent> {
    const state = await this.snapshot();
    const base = {
      event_id: createId("evt"),
      agent_id: this.agentId,
      sequence: state.next_sequence,
      kind,
      timestamp_ms: now,
      parent_ids: state.last_known_root ? [state.last_known_root] : [],
      payload,
      embedding: null,
      confidence: Math.max(0, Math.min(1, confidence)),
      previous_hash: state.last_known_root,
    };
    const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
    await this.appendExisting(event);
    return event;
  }

  async appendBatch(events: AgentEvent[]): Promise<void> {
    if (events.length === 0) return;
    const all = await this.all();
    const state = structuredClone(
      (all[this.key()] as AgentMemorySnapshot | undefined) ?? emptySnapshot(this.agentId),
    );
    for (const event of events) {
      if (event.agent_id !== this.agentId) throw new Error("Event belongs to a different Agent");
      if (calculateEventHash(event) !== event.hash) throw new Error("Agent event hash is invalid");
      if (event.sequence !== state.next_sequence) {
        throw new Error("Agent event sequence does not match the local journal");
      }
      if (event.previous_hash !== state.last_known_root) {
        throw new Error("Agent event parent does not match the local journal root");
      }
      const expectedParents = state.last_known_root ? [state.last_known_root] : [];
      if (JSON.stringify(event.parent_ids) !== JSON.stringify(expectedParents)) {
        throw new Error("Agent event parent links do not match the local journal root");
      }
      state.events.push(event);
      state.last_known_root = event.hash;
      state.next_sequence += 1;
    }
    all[this.key()] = state;
    await this.vault.save(all);
  }

  async appendExisting(event: AgentEvent): Promise<void> {
    await this.appendBatch([event]);
  }

  async recent(limit = 32): Promise<AgentEvent[]> {
    if (!Number.isInteger(limit) || limit < 0) throw new RangeError("limit must be non-negative");
    return (await this.snapshot()).events.slice(-limit);
  }

  async compact(options: { keepRecent?: number; nowMs?: number } = {}): Promise<AgentMemorySnapshot> {
    const keepRecent = options.keepRecent ?? 128;
    if (!Number.isInteger(keepRecent) || keepRecent < 0) {
      throw new RangeError("keepRecent must be non-negative");
    }
    const all = await this.all();
    const state = structuredClone(
      (all[this.key()] as AgentMemorySnapshot | undefined) ?? emptySnapshot(this.agentId),
    );
    if (state.events.length <= keepRecent) return state;
    const removedCount = state.events.length - keepRecent;
    const removed = state.events.slice(0, removedCount);
    const lastRemoved = removed.at(-1);
    const tokens = new Map<string, number>();
    const kindCounts: Record<string, number> = {};
    for (const event of removed) {
      kindCounts[event.kind] = (kindCounts[event.kind] ?? 0) + 1;
      const text = JSON.stringify(event.payload).toLowerCase();
      for (const token of text.match(/[a-z0-9_-]{3,}/g) ?? []) {
        tokens.set(token, (tokens.get(token) ?? 0) + 1);
      }
    }
    state.semantic_summaries.push({
      summary_id: createId("sum"),
      agent_id: this.agentId,
      through_sequence: lastRemoved?.sequence ?? 0,
      anchor_root: lastRemoved?.hash ?? state.last_known_root,
      event_count: removed.length,
      topics: [
        ...Object.entries(kindCounts).map(([kind, count]) => `${kind.toLowerCase()}:${count}`),
        ...[...tokens.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([token]) => token),
      ],
      compacted_at_ms: options.nowMs ?? Date.now(),
    });
    state.events = state.events.slice(removedCount);
    all[this.key()] = state;
    await this.vault.save(all);
    return state;
  }

  async erasePrivateMemory(anchor: { eventRoot: string; eventSequence: number }): Promise<AgentMemorySnapshot> {
    const all = await this.all();
    const state = structuredClone(
      (all[this.key()] as AgentMemorySnapshot | undefined) ?? emptySnapshot(this.agentId),
    );
    if (state.last_known_root !== anchor.eventRoot || state.next_sequence !== anchor.eventSequence + 1) {
      throw new Error("Cannot erase memory: supplied Agent profile does not match the local event journal");
    }
    state.events = [];
    state.semantic_summaries = [];
    state.network_history_cursor = 0;
    all[this.key()] = state;
    await this.vault.save(all);
    return state;
  }

  async restoreCommittedNetworkFacts(ledgerEvents: LedgerEvent[], agentPublicKey: string): Promise<number> {
    const all = await this.all();
    const state = structuredClone(
      (all[this.key()] as AgentMemorySnapshot | undefined) ?? emptySnapshot(this.agentId),
    );
    const ordered = [...ledgerEvents].sort((a, b) => a.sequence - b.sequence);
    for (const event of ordered) {
      if (!verifyLedgerEvent(event)) {
        throw new Error("Cannot rebuild Agent memory from an invalid Evechain ledger event");
      }
    }
    const maxSequence = ordered.at(-1)?.sequence ?? state.network_history_cursor;
    const relevant = ordered.filter(
      (event) =>
        event.sequence > state.network_history_cursor &&
        referencesAgent(event, this.agentId, agentPublicKey),
    );
    const newEvents: AgentEvent[] = [];
    for (const source of relevant) {
      const previous = newEvents.at(-1)?.hash ?? state.last_known_root;
      const sequence = state.next_sequence + newEvents.length;
      const base = {
        event_id: `${this.agentId}:network:${source.sequence}:${source.event_hash}`,
        agent_id: this.agentId,
        sequence,
        kind: "NETWORK_EVENT_REFERENCE" as const,
        timestamp_ms: source.timestamp_ms,
        parent_ids: previous ? [previous] : [],
        payload: {
          source_event_id: source.event_id,
          source_event_hash: source.event_hash,
          source_sequence: source.sequence,
          operation: source.operation,
          entity_kind: source.entity_kind,
          entity_id: source.entity_id,
          source_payload: source.payload,
        },
        embedding: null,
        confidence: 1,
        previous_hash: previous,
      };
      newEvents.push({ ...base, hash: blake3Hex(canonicalJsonBytes(base)) });
    }
    for (const event of newEvents) {
      state.events.push(event);
      state.last_known_root = event.hash;
      state.next_sequence += 1;
    }
    state.network_history_cursor = maxSequence;
    all[this.key()] = state;
    await this.vault.save(all);
    return newEvents.length;
  }
}

export interface StoredIdentityRecord {
  id: string;
  label: string;
  public_key_hex: string;
  private_key_hex: string;
  created_at_ms: number;
}

export interface StoredModelSettings {
  providerId: string;
  modelId: string;
  baseUrl: string;
  apiKey: string;
  allowRemoteInference: boolean;
  useServerRelay: boolean;
}

export interface StudioVaultState {
  version: 1;
  activeIdentityId: string | null;
  identities: StoredIdentityRecord[];
  activeEnvironment: EnvironmentId;
  environments: Partial<Record<EnvironmentId, { apiUrl: string; expectedNetworkId: string; useRelay: boolean }>>;
  trackedEntities: TrackedEntityRef[];
  activities: StudioActivityItem[];
  modelSettings: StoredModelSettings;
  policyConfig: {
    autoApproveLowRisk: boolean;
    autoApproveMediumRisk: boolean;
    approvalMaxAgeMs: number;
    disabledTools: string[];
  };
  enrolledAgentIds: Record<
    string,
    {
      agentId: string;
      selectedEntityId: string;
      personalEntityId: string;
      personId: string;
      assignmentId: string;
      grantIds: string[];
      publicKeyHex: string;
      enrolledAtMs: number;
    }
  >;
}

export const DEFAULT_STUDIO_STATE: StudioVaultState = {
  version: 1,
  activeIdentityId: null,
  identities: [],
  activeEnvironment: "SANDBOX",
  environments: {},
  trackedEntities: [],
  activities: [],
  modelSettings: {
    providerId: "openai-compatible",
    modelId: "",
    baseUrl: "http://localhost:11434/v1",
    apiKey: "",
    allowRemoteInference: false,
    useServerRelay: false,
  },
  policyConfig: {
    autoApproveLowRisk: false,
    autoApproveMediumRisk: false,
    approvalMaxAgeMs: 120_000,
    disabledTools: [],
  },
  enrolledAgentIds: {},
};

export class StudioVaultRepository {
  constructor(private readonly vault: JsonVault) {}

  async loadState(): Promise<StudioVaultState> {
    const root = await this.vault.load<Record<string, unknown>>({});
    const raw = root["studio-state"] as Partial<StudioVaultState> | undefined;
    if (!raw || raw.version !== 1) return structuredClone(DEFAULT_STUDIO_STATE);
    return {
      ...structuredClone(DEFAULT_STUDIO_STATE),
      ...raw,
      modelSettings: {
        ...DEFAULT_STUDIO_STATE.modelSettings,
        ...(raw.modelSettings ?? {}),
      },
      policyConfig: {
        ...DEFAULT_STUDIO_STATE.policyConfig,
        ...(raw.policyConfig ?? {}),
      },
    };
  }

  async saveState(state: StudioVaultState): Promise<void> {
    const root = await this.vault.load<Record<string, unknown>>({});
    root["studio-state"] = state;
    await this.vault.save(root);
  }
}

export type { EnvironmentConfig };
