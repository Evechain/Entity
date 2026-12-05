import { blake3Hex, canonicalJsonBytes, createId } from "./canonical";
import type {
  ActionProposal,
  AgentEvent,
  AgentGoal,
  AgentPersonality,
  AgentSelfModel,
  AgentV2,
  DeviceCapabilities,
  IntrinsicDrives,
  JsonValue,
  LedgerEvent,
  RiskLevel,
  UserApproval,
  Vector,
} from "../../types/evechain";
import type { DeviceAgentRepository, DeviceMemoryStore } from "../storage/repositories";

export interface AttentionSignals {
  urgency: number;
  novelty: number;
  goalRelevance: number;
  predictionError: number;
  threatScore: number;
}

export interface AttentionDecision {
  score: number;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  shouldInterrupt: boolean;
  signals: AttentionSignals;
}

const clamp = (value: number, min = 0, max = 1): number => Math.max(min, Math.min(max, value));
const zeros = (size: number): number[] => Array.from({ length: size }, () => 0);

export function scoreAttention(signals: AttentionSignals): AttentionDecision {
  const normalized: AttentionSignals = {
    urgency: clamp(signals.urgency),
    novelty: clamp(signals.novelty),
    goalRelevance: clamp(signals.goalRelevance),
    predictionError: clamp(signals.predictionError),
    threatScore: clamp(signals.threatScore),
  };
  const score = clamp(
    normalized.urgency * 0.25 +
      normalized.novelty * 0.15 +
      normalized.goalRelevance * 0.25 +
      normalized.predictionError * 0.15 +
      normalized.threatScore * 0.2,
  );
  const priority =
    score >= 0.8 ? "URGENT" : score >= 0.6 ? "HIGH" : score >= 0.3 ? "NORMAL" : "LOW";
  return {
    score,
    priority,
    shouldInterrupt: priority === "URGENT" || (priority === "HIGH" && normalized.urgency >= 0.7),
    signals: normalized,
  };
}

export interface CreateAgentInput {
  agentId: string;
  publicKeyHex: string;
  personId: string;
  personalEntityId: string;
  selectedEntityId: string;
  displayName: string;
  genderPresentation?: AgentPersonality["gender_presentation"];
  pronouns?: string[];
  biography?: string;
  expectedLifespanMs: number;
  nowMs?: number;
  walletId?: string;
  computeBudget?: number;
}

export interface AgentStepInput {
  observation: JsonValue;
  nowMs?: number;
  predictionError?: number;
}

export type AgentAction =
  | "MOVE"
  | "QUERY"
  | "TRANSFER"
  | "PROJECT"
  | "ROTATE"
  | "MERGE"
  | "SPLIT"
  | "REFLECT"
  | "REST"
  | "NOTIFY";

export interface AgentDecision {
  action_type: AgentAction;
  target: string | null;
  parameters: Record<string, JsonValue>;
  confidence: number;
  reason: string;
}

export interface AgentStepResult {
  agent: AgentV2;
  events: AgentEvent[];
  prediction: Vector;
  predictionError: number;
  attention: AttentionDecision;
  decision: AgentDecision;
}

export function vectorize(value: string, dimensions = 32): Vector {
  if (!Number.isInteger(dimensions) || dimensions < 4 || dimensions > 512) {
    throw new RangeError("Vector dimensions must be between 4 and 512");
  }
  if (value.length > 32_768) throw new RangeError("Vector input exceeds 32 KB");
  const output = zeros(dimensions);
  const words = value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const word of words) {
    const blocks = Math.ceil(dimensions / 32);
    for (let block = 0; block < blocks; block += 1) {
      const digest = blake3Hex(block === 0 ? word : `${word}|vector-block:${block}`);
      const count = Math.min(32, dimensions - block * 32);
      for (let offset = 0; offset < count; offset += 1) {
        const slot = Number.parseInt(digest.slice(offset * 2, offset * 2 + 2), 16);
        const index = block * 32 + offset;
        output[index] = (output[index] ?? 0) + (slot / 127.5 - 1);
      }
    }
  }
  const norm = Math.sqrt(output.reduce((sum, item) => sum + item * item, 0)) || 1;
  return output.map((item) => item / norm);
}

function blend(a: Vector, b: Vector, rate: number): Vector {
  const length = Math.max(a.length, b.length);
  const result = zeros(length);
  for (let i = 0; i < length; i += 1) {
    result[i] = (a[i] ?? 0) * (1 - rate) + (b[i] ?? 0) * rate;
  }
  const norm = Math.sqrt(result.reduce((sum, item) => sum + item * item, 0)) || 1;
  return result.map((item) => item / norm);
}

function distance(a: Vector, b: Vector): number {
  const length = Math.max(a.length, b.length);
  if (length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < length; i += 1) sum += ((a[i] ?? 0) - (b[i] ?? 0)) ** 2;
  return clamp(Math.sqrt(sum / length) / Math.SQRT2);
}

function hashModel(model: AgentSelfModel): string {
  return blake3Hex(canonicalJsonBytes(model));
}

function pushEvent(
  agent: AgentV2,
  events: AgentEvent[],
  kind: AgentEvent["kind"],
  payload: JsonValue,
  confidence: number,
  timestamp: number,
): AgentEvent {
  const previousHash = agent.event_root;
  const sequence = agent.event_sequence + 1;
  const base = {
    event_id: createId("evt"),
    agent_id: agent.agent_id,
    sequence,
    kind,
    timestamp_ms: timestamp,
    parent_ids: previousHash ? [previousHash] : [],
    payload,
    embedding: null,
    confidence: clamp(confidence),
    previous_hash: previousHash,
  };
  const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
  events.push(event);
  agent.event_root = event.hash;
  agent.event_sequence = sequence;
  return event;
}

function defaultPersonality(input: CreateAgentInput): AgentPersonality {
  const seed = blake3Hex("evechain-agent-personality-v1:" + input.agentId);
  const trait = (offset: number): number => {
    const byte = Number.parseInt(seed.slice(offset * 2, offset * 2 + 2), 16);
    return Number((0.15 + (byte / 255) * 0.8).toFixed(3));
  };
  const genders: AgentPersonality["gender_presentation"][] = [
    "FEMININE",
    "MASCULINE",
    "ANDROGYNOUS",
  ];
  const defaultGender =
    genders[Number.parseInt(seed.slice(12, 14), 16) % genders.length] ?? "ANDROGYNOUS";
  const gender = input.genderPresentation ?? defaultGender;
  const pronouns =
    input.pronouns ??
    (gender === "FEMININE"
      ? ["she", "her"]
      : gender === "MASCULINE"
        ? ["he", "him"]
        : ["they", "them"]);
  return {
    traits: {
      exploration: trait(0),
      caution: trait(1),
      persistence: trait(2),
      social_bias: trait(3),
      adaptability: trait(4),
      self_protection: trait(5),
    },
    likes: [],
    dislikes: [],
    fears: [],
    gender_presentation: gender,
    pronouns,
    biography: input.biography ?? "A distinct Evechain resident Agent, learning through experience.",
  };
}

const defaultDrives: IntrinsicDrives = {
  coherence: 0.7,
  stability: 0.7,
  curiosity: 0.5,
  goal_completion: 0.7,
  self_preservation: 0.7,
};

export function createAgent(input: CreateAgentInput): AgentV2 {
  const now = input.nowMs ?? Date.now();
  if (!input.agentId.startsWith("agt_")) throw new Error("Agent ID must use the core agt_ prefix");
  if (!/^[0-9a-f]{64}$/i.test(input.publicKeyHex)) {
    throw new Error("Agent public key must be 32-byte Ed25519 hex");
  }
  if (!Number.isFinite(input.expectedLifespanMs) || input.expectedLifespanMs <= 0) {
    throw new RangeError("Agent lifespan must be positive");
  }
  const identity = vectorize(`${input.agentId}|${input.personId}|${input.displayName}`);
  const empty = zeros(identity.length);
  const selfModel: AgentSelfModel = {
    identity_vector: identity,
    behavior_style: vectorize(`${input.displayName}|${input.biography ?? "new agent"}`),
    memory_signature: empty,
    prediction_profile: empty,
    goal_alignment: empty,
    drift: 0,
    stability: 1,
    self_confidence: 0.25,
    updated_at_ms: now,
  };
  return {
    agent_id: input.agentId,
    public_key_hex: input.publicKeyHex.toLowerCase(),
    person_id: input.personId,
    personal_entity_id: input.personalEntityId,
    selected_entity_id: input.selectedEntityId,
    ...(input.walletId ? { wallet_id: input.walletId } : {}),
    display_name: input.displayName,
    personality: defaultPersonality(input),
    drives: { ...defaultDrives },
    goals: [],
    goal_vector: empty,
    identity_vector: identity,
    self_model: selfModel,
    runtime_state: {
      attention_budget: 1,
      compute_budget: input.computeBudget ?? 100,
      mode: "IDLE",
      confidence: 0.25,
      last_active_at_ms: now,
      life_stage: "ACTIVE",
    },
    event_root: "",
    event_sequence: 0,
    self_model_root: hashModel(selfModel),
    memory_roots: [],
    created_at_ms: now,
    expected_lifespan_ms: input.expectedLifespanMs,
    last_reflection_at_ms: now,
  };
}

export function addGoal(agent: AgentV2, description: string, weight = 0.5, now = Date.now()): AgentGoal {
  const goal: AgentGoal = {
    goal_id: createId("goal"),
    description,
    weight: clamp(weight),
    progress: 0,
    status: "ACTIVE",
    created_at_ms: now,
  };
  agent.goals.push(goal);
  agent.goal_vector = blend(agent.goal_vector, vectorize(description), 0.25);
  return goal;
}

function numericField(value: JsonValue, key: string): number {
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  const field = (value as Record<string, JsonValue>)[key];
  return typeof field === "number" ? clamp(field) : 0;
}

export function agentStep(agentInput: AgentV2, input: AgentStepInput): AgentStepResult {
  const agent = structuredClone(agentInput);
  const timestamp = input.nowMs ?? Date.now();
  const events: AgentEvent[] = [];
  const observationText = JSON.stringify(input.observation) ?? "null";
  if (observationText.length > 65_536) throw new RangeError("Agent observation exceeds 64 KB");
  if (!Number.isFinite(timestamp)) throw new RangeError("Agent observation timestamp must be finite");
  if (
    input.predictionError !== undefined &&
    (!Number.isFinite(input.predictionError) || input.predictionError < 0 || input.predictionError > 1)
  ) {
    throw new RangeError("Prediction error must be between 0 and 1");
  }
  const perception = vectorize(observationText, agent.identity_vector.length || 32);
  if (agent.runtime_state.life_stage === "DECEASED") {
    const attention = scoreAttention({
      urgency: 0,
      novelty: 0,
      goalRelevance: 0,
      predictionError: 1,
      threatScore: 1,
    });
    return {
      agent,
      events,
      prediction: agent.self_model.prediction_profile,
      predictionError: 1,
      attention,
      decision: {
        action_type: "REST",
        target: null,
        parameters: {},
        confidence: 1,
        reason: "Agent lifecycle is terminal; no actions are permitted.",
      },
    };
  }
  agent.runtime_state.mode = "OBSERVING";
  pushEvent(agent, events, "OBSERVE", input.observation, 1, timestamp);
  const previousSelf = agent.self_model;
  const newBehavior = blend(previousSelf.behavior_style, perception, 0.08);
  const prediction = blend(
    previousSelf.prediction_profile.length ? previousSelf.prediction_profile : perception,
    blend(newBehavior, agent.goal_vector, 0.2),
    0.15,
  );
  const predictionError = clamp(input.predictionError ?? distance(prediction, perception));
  const goalRelevance = agent.goals.some((goal) => goal.status === "ACTIVE")
    ? 1 - distance(perception, agent.goal_vector)
    : 0.5;
  const attention = scoreAttention({
    urgency: numericField(input.observation, "urgency"),
    novelty: distance(perception, previousSelf.memory_signature),
    goalRelevance,
    predictionError,
    threatScore: numericField(input.observation, "threat_score"),
  });
  const nextSelf: AgentSelfModel = {
    identity_vector: blend(previousSelf.identity_vector, agent.identity_vector, 0.02),
    behavior_style: newBehavior,
    memory_signature: blend(previousSelf.memory_signature, perception, 0.12),
    prediction_profile: prediction,
    goal_alignment: blend(previousSelf.goal_alignment, agent.goal_vector, 0.12),
    drift: clamp(previousSelf.drift * 0.85 + predictionError * 0.15),
    stability: clamp(previousSelf.stability * 0.9 + (1 - predictionError) * 0.1),
    self_confidence: clamp(previousSelf.self_confidence * 0.9 + (1 - predictionError * 0.5) * 0.1),
    updated_at_ms: timestamp,
  };
  agent.self_model = nextSelf;
  agent.self_model_root = hashModel(nextSelf);
  agent.runtime_state.last_active_at_ms = timestamp;
  agent.runtime_state.confidence = nextSelf.self_confidence;
  agent.runtime_state.compute_budget = Math.max(0, agent.runtime_state.compute_budget - 1);
  agent.runtime_state.attention_budget = clamp(
    agent.runtime_state.attention_budget - attention.score * 0.05 + 0.02,
  );
  pushEvent(
    agent,
    events,
    "THINK",
    {
      attention_priority: attention.priority,
      attention_score: attention.score,
      signals: {
        urgency: attention.signals.urgency,
        novelty: attention.signals.novelty,
        goalRelevance: attention.signals.goalRelevance,
        predictionError: attention.signals.predictionError,
        threatScore: attention.signals.threatScore,
      },
    },
    nextSelf.self_confidence,
    timestamp,
  );
  pushEvent(
    agent,
    events,
    "UPDATE_SELF",
    {
      previous_self_model_root: blake3Hex(canonicalJsonBytes(previousSelf)),
      self_model_root: agent.self_model_root,
      drift: nextSelf.drift,
      stability: nextSelf.stability,
    },
    nextSelf.self_confidence,
    timestamp,
  );
  pushEvent(
    agent,
    events,
    "PREDICT",
    {
      predicted_state: prediction,
      observed_state: perception,
      error: predictionError,
    },
    1 - predictionError,
    timestamp,
  );
  const bestGoal = agent.goals
    .filter((goal) => goal.status === "ACTIVE")
    .sort((a, b) => b.weight * (1 - b.progress) - a.weight * (1 - a.progress))[0];
  let decision: AgentDecision;
  if (agent.runtime_state.compute_budget <= 0 || agent.runtime_state.attention_budget < 0.08) {
    agent.runtime_state.mode = "RESTING";
    decision = {
      action_type: "REST",
      target: null,
      parameters: {},
      confidence: 1,
      reason: "Local compute or attention budget is exhausted.",
    };
  } else if (predictionError > 0.55 || nextSelf.drift > 0.7) {
    decision = {
      action_type: "REFLECT",
      target: null,
      parameters: {
        prediction_error: predictionError,
        drift: nextSelf.drift,
        attention_priority: attention.priority,
      },
      confidence: nextSelf.self_confidence,
      reason: "A large prediction error merits reflection before action.",
    };
  } else {
    agent.runtime_state.mode = "PLANNING";
    decision = {
      action_type: "QUERY",
      target: bestGoal?.goal_id ?? null,
      parameters: {
        observation: input.observation,
        goal: bestGoal?.description ?? "Understand the owner's current request",
      },
      confidence: nextSelf.self_confidence,
      reason: bestGoal ? "Select a useful next step toward the active goal." : "Interpret the current observation.",
    };
  }
  pushEvent(
    agent,
    events,
    "DECIDE",
    {
      action_type: decision.action_type,
      target: decision.target,
      confidence: decision.confidence,
      reason: decision.reason,
    },
    decision.confidence,
    timestamp,
  );
  agent.runtime_state.mode = decision.action_type === "QUERY" ? "PLANNING" : "IDLE";
  return { agent, events, prediction, predictionError, attention, decision };
}

export function validateAgentEvent(event: AgentEvent): boolean {
  const { hash, ...base } = event;
  return blake3Hex(canonicalJsonBytes(base)) === hash;
}

export type FeedbackPolarity = "LIKE" | "DISLIKE" | "FEAR" | "NEUTRAL";

function uniquePush(items: string[], value: string): string[] {
  const normalized = value.trim();
  return !normalized || items.includes(normalized) ? items : [...items, normalized];
}

export function learnFromFeedback(
  input: AgentV2,
  value: string,
  polarity: FeedbackPolarity,
  now = Date.now(),
): { agent: AgentV2; event: AgentEvent } {
  const agent = structuredClone(input);
  if (polarity === "LIKE") {
    agent.personality.likes = uniquePush(agent.personality.likes, value);
    agent.personality.dislikes = agent.personality.dislikes.filter((item) => item !== value);
    agent.drives.curiosity = Math.min(1, agent.drives.curiosity + 0.015);
  } else if (polarity === "DISLIKE") {
    agent.personality.dislikes = uniquePush(agent.personality.dislikes, value);
    agent.personality.likes = agent.personality.likes.filter((item) => item !== value);
    agent.personality.traits.caution = Math.min(1, agent.personality.traits.caution + 0.01);
  } else if (polarity === "FEAR") {
    agent.personality.fears = uniquePush(agent.personality.fears, value);
    agent.personality.traits.self_protection = Math.min(
      1,
      agent.personality.traits.self_protection + 0.02,
    );
  }
  const base = {
    event_id: createId("evt"),
    agent_id: agent.agent_id,
    sequence: agent.event_sequence + 1,
    kind: "FEEDBACK" as const,
    timestamp_ms: now,
    parent_ids: agent.event_root ? [agent.event_root] : [],
    payload: { value, polarity },
    embedding: vectorize(value),
    confidence: 1,
    previous_hash: agent.event_root,
  };
  const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
  agent.event_root = event.hash;
  agent.event_sequence = event.sequence;
  agent.self_model.memory_signature = vectorize(
    [...agent.personality.likes, ...agent.personality.dislikes, ...agent.personality.fears].join("|"),
  );
  agent.self_model_root = blake3Hex(canonicalJsonBytes(agent.self_model));
  return { agent, event };
}

export function reflectOnHistory(agentInput: AgentV2, events: AgentEvent[], now = Date.now()): AgentV2 {
  const agent = structuredClone(agentInput);
  if (events.length === 0) return agent;
  const recent = events.slice(-64);
  const averageConfidence = recent.reduce((sum, event) => sum + event.confidence, 0) / recent.length;
  const errorCount = recent.filter((event) => event.kind === "ERROR").length;
  agent.self_model.stability = Math.max(
    0,
    Math.min(1, agent.self_model.stability * 0.8 + averageConfidence * 0.2),
  );
  agent.self_model.self_confidence = Math.max(
    0,
    Math.min(1, agent.self_model.self_confidence * 0.85 + averageConfidence * 0.15),
  );
  if (errorCount > 0) {
    agent.personality.traits.caution = Math.min(
      1,
      agent.personality.traits.caution + Math.min(0.05, errorCount * 0.005),
    );
  }
  agent.last_reflection_at_ms = now;
  agent.self_model.updated_at_ms = now;
  agent.self_model_root = blake3Hex(canonicalJsonBytes(agent.self_model));
  return agent;
}

export interface LifecycleResult {
  agent: AgentV2;
  event?: AgentEvent;
  retired: boolean;
}

export function advanceLifecycle(agentInput: AgentV2, now = Date.now()): LifecycleResult {
  const agent = structuredClone(agentInput);
  const age = Math.max(0, now - agent.created_at_ms);
  const ratio = age / agent.expected_lifespan_ms;
  let stage: AgentV2["runtime_state"]["life_stage"];
  if (ratio >= 1) stage = "DECEASED";
  else if (ratio >= 0.9) stage = "DYING";
  else if (ratio >= 0.75) stage = "AGING";
  else if (now - agent.runtime_state.last_active_at_ms > 7 * 24 * 60 * 60 * 1000) stage = "DORMANT";
  else stage = "ACTIVE";

  if (stage === agent.runtime_state.life_stage) return { agent, retired: stage === "DECEASED" };
  agent.runtime_state.life_stage = stage;
  if (stage === "DECEASED") {
    agent.runtime_state.mode = "IDLE";
    agent.runtime_state.compute_budget = 0;
  }
  const base = {
    event_id: `${agent.agent_id}:life:${now}`,
    agent_id: agent.agent_id,
    sequence: agent.event_sequence + 1,
    kind: "LIFECYCLE" as const,
    timestamp_ms: now,
    parent_ids: agent.event_root ? [agent.event_root] : [],
    payload: { stage, age_ms: age, expected_lifespan_ms: agent.expected_lifespan_ms },
    embedding: null,
    confidence: 1,
    previous_hash: agent.event_root,
  };
  const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
  agent.event_root = event.hash;
  agent.event_sequence = event.sequence;
  return { agent, event, retired: stage === "DECEASED" };
}

export interface PolicyConfig {
  autoApproveLowRisk: boolean;
  autoApproveMediumRisk: boolean;
  approvalMaxAgeMs: number;
  disabledTools: string[];
}

export interface PolicyDecision {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
  effectiveRisk: RiskLevel;
}

export const DEFAULT_POLICY_CONFIG: PolicyConfig = {
  autoApproveLowRisk: false,
  autoApproveMediumRisk: false,
  approvalMaxAgeMs: 120_000,
  disabledTools: [],
};

const risks: readonly RiskLevel[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const protectedPrefixes = [
  "wallet.",
  "identity.",
  "permissions.",
  "keys.",
  "shell.",
  "phone.",
  "filesystem.delete",
  "device.erase",
  "network.sign",
  "external.call",
  "external.message",
  "private.export",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function deny(reason: string, effectiveRisk: RiskLevel = "CRITICAL"): PolicyDecision {
  return { allowed: false, requiresApproval: false, reason, effectiveRisk };
}

function isRisk(value: unknown): value is RiskLevel {
  return typeof value === "string" && risks.includes(value as RiskLevel);
}

export function actionProposalHash(proposal: ActionProposal): string {
  return blake3Hex(
    canonicalJsonBytes({
      proposal_id: proposal.proposal_id,
      agent_id: proposal.agent_id,
      tool: proposal.tool,
      resource_scope: proposal.resource_scope,
      arguments: proposal.arguments,
      risk: proposal.risk,
      reason: proposal.reason,
      confidence: proposal.confidence,
      expires_at_ms: proposal.expires_at_ms,
      ...(proposal.estimated_compute_units === undefined
        ? {}
        : { estimated_compute_units: proposal.estimated_compute_units }),
      ...(proposal.estimated_storage_bytes === undefined
        ? {}
        : { estimated_storage_bytes: proposal.estimated_storage_bytes }),
      ...(proposal.requires_network_signature === undefined
        ? {}
        : { requires_network_signature: proposal.requires_network_signature }),
    }),
  );
}

export function effectiveProposalRisk(proposal: ActionProposal): RiskLevel {
  if (protectedPrefixes.some((prefix) => proposal.tool.startsWith(prefix))) return "CRITICAL";
  if (proposal.tool.startsWith("filesystem.write") || proposal.tool.startsWith("browser.submit")) {
    return "HIGH";
  }
  return proposal.risk;
}

export function evaluateProposal(
  proposal: ActionProposal,
  capabilities: DeviceCapabilities,
  config: PolicyConfig,
  approval?: UserApproval,
  now = Date.now(),
): PolicyDecision {
  if (!isRecord(proposal)) return deny("Action proposal is malformed.");
  if (
    typeof proposal.proposal_id !== "string" ||
    !proposal.proposal_id.trim() ||
    typeof proposal.agent_id !== "string" ||
    !proposal.agent_id.trim() ||
    typeof proposal.tool !== "string" ||
    !/^[a-z][a-z0-9_.-]{1,127}$/.test(proposal.tool) ||
    typeof proposal.resource_scope !== "string" ||
    !proposal.resource_scope.trim() ||
    proposal.resource_scope.length > 512 ||
    typeof proposal.reason !== "string" ||
    !proposal.reason.trim() ||
    proposal.reason.length > 2000 ||
    !isRecord(proposal.arguments)
  ) {
    return deny("Action proposal is missing required fields or contains invalid values.");
  }
  if (!isRisk(proposal.risk)) return deny("Unknown action risk level; refusing to execute.");
  if (
    typeof config.autoApproveLowRisk !== "boolean" ||
    typeof config.autoApproveMediumRisk !== "boolean"
  ) {
    return deny("Device approval policy flags are invalid.");
  }

  let proposalHash: string;
  try {
    proposalHash = actionProposalHash(proposal);
  } catch {
    return deny("Action proposal cannot be safely canonicalized.");
  }

  const risk = effectiveProposalRisk(proposal);
  if (!Number.isFinite(now) || !Number.isFinite(proposal.expires_at_ms) || proposal.expires_at_ms <= now) {
    return deny("Proposal has expired or contains an invalid expiry.", risk);
  }
  if (!Number.isFinite(proposal.confidence) || proposal.confidence < 0 || proposal.confidence > 1) {
    return deny("Proposal confidence is invalid.", risk);
  }
  const compute = proposal.estimated_compute_units ?? 0;
  const storage = proposal.estimated_storage_bytes ?? 0;
  if (
    !Number.isSafeInteger(compute) ||
    compute < 0 ||
    !Number.isSafeInteger(storage) ||
    storage < 0
  ) {
    return deny("Proposal resource estimates are invalid.", risk);
  }
  if (
    !Number.isFinite(capabilities.max_compute_units) ||
    capabilities.max_compute_units < 0 ||
    !Number.isSafeInteger(capabilities.max_storage_bytes) ||
    capabilities.max_storage_bytes < 0
  ) {
    return deny("Device resource limits are invalid.", risk);
  }
  if (
    !Number.isFinite(config.approvalMaxAgeMs) ||
    config.approvalMaxAgeMs < 0 ||
    !Array.isArray(config.disabledTools)
  ) {
    return deny("Device policy configuration is invalid.", risk);
  }
  if (!capabilities.tools.has(proposal.tool)) {
    return deny("Tool is not installed or enabled on this device.", risk);
  }
  if (config.disabledTools.includes(proposal.tool)) {
    return deny("Tool is disabled by owner policy.", risk);
  }
  if (compute > capabilities.max_compute_units) {
    return deny("Task exceeds the device compute budget.", risk);
  }
  if (storage > capabilities.max_storage_bytes) {
    return deny("Task exceeds the device storage budget.", risk);
  }

  const needsApproval =
    risk === "HIGH" ||
    risk === "CRITICAL" ||
    (risk === "MEDIUM" && !config.autoApproveMediumRisk) ||
    (risk === "LOW" && !config.autoApproveLowRisk);

  if (!needsApproval) {
    return {
      allowed: true,
      requiresApproval: false,
      reason: "Explicit device policy permits this low-risk tool.",
      effectiveRisk: risk,
    };
  }

  const approved =
    approval?.approved === true &&
    approval.approver === "OWNER" &&
    approval.proposal_id === proposal.proposal_id &&
    approval.proposal_hash === proposalHash &&
    Number.isFinite(approval.approved_at_ms) &&
    approval.approved_at_ms <= now &&
    now - approval.approved_at_ms <= config.approvalMaxAgeMs;

  if (!approved) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: "Fresh owner approval bound to the exact proposal is required.",
      effectiveRisk: risk,
    };
  }

  return {
    allowed: true,
    requiresApproval: true,
    reason: "Fresh owner approval matches this exact proposal.",
    effectiveRisk: risk,
  };
}

export class ResidentAgentEngine {
  private queue: Promise<void> = Promise.resolve();

  private constructor(
    public agent: AgentV2,
    private readonly memory: DeviceMemoryStore,
    private readonly profiles: DeviceAgentRepository,
  ) {}

  static async create(
    agent: AgentV2,
    memory: DeviceMemoryStore,
    profiles: DeviceAgentRepository,
  ): Promise<ResidentAgentEngine> {
    const snapshot = await memory.snapshot();
    if (snapshot.next_sequence !== agent.event_sequence + 1 || snapshot.last_known_root !== agent.event_root) {
      throw new Error("Agent profile and encrypted event journal do not share the same history root");
    }
    await profiles.save(agent);
    return new ResidentAgentEngine(agent, memory, profiles);
  }

  static async resume(
    agentId: string,
    memory: DeviceMemoryStore,
    profiles: DeviceAgentRepository,
  ): Promise<ResidentAgentEngine> {
    const agent = await profiles.load(agentId);
    if (!agent) throw new Error(`No local Agent profile exists for ${agentId}`);
    return ResidentAgentEngine.create(agent, memory, profiles);
  }

  private async serial<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private async saveProfileFromJournal(): Promise<void> {
    const snapshot = await this.memory.snapshot();
    this.agent.event_root = snapshot.last_known_root;
    this.agent.event_sequence = snapshot.next_sequence - 1;
    this.agent.memory_roots = [
      snapshot.last_known_root,
      ...snapshot.semantic_summaries.map((summary) => summary.anchor_root),
    ].filter(Boolean);
    await this.profiles.save(this.agent);
  }

  async observe(input: AgentStepInput): Promise<AgentStepResult> {
    return this.serial(async () => {
      const result = agentStep(this.agent, input);
      await this.memory.appendBatch(result.events);
      this.agent = result.agent;
      await this.saveProfileFromJournal();
      return result;
    });
  }

  async addGoal(description: string, weight = 0.7, now = Date.now()): Promise<AgentGoal> {
    return this.serial(async () => {
      const updated = structuredClone(this.agent);
      const goal = addGoal(updated, description, weight, now);
      const base = {
        event_id: createId("evt"),
        agent_id: updated.agent_id,
        sequence: updated.event_sequence + 1,
        kind: "UPDATE_GOAL" as const,
        timestamp_ms: now,
        parent_ids: updated.event_root ? [updated.event_root] : [],
        payload: { goal_id: goal.goal_id, description: goal.description, weight: goal.weight },
        embedding: vectorize(description),
        confidence: 1,
        previous_hash: updated.event_root,
      };
      const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
      await this.memory.appendBatch([event]);
      this.agent = updated;
      await this.saveProfileFromJournal();
      return goal;
    });
  }

  async feedback(value: string, polarity: FeedbackPolarity, now = Date.now()): Promise<AgentEvent> {
    return this.serial(async () => {
      const result = learnFromFeedback(this.agent, value, polarity, now);
      await this.memory.appendBatch([result.event]);
      this.agent = result.agent;
      await this.saveProfileFromJournal();
      return result.event;
    });
  }

  async reflect(now = Date.now()): Promise<AgentV2> {
    return this.serial(async () => {
      const events = await this.memory.recent(64);
      const reflected = reflectOnHistory(this.agent, events, now);
      const base = {
        event_id: createId("evt"),
        agent_id: reflected.agent_id,
        sequence: reflected.event_sequence + 1,
        kind: "UPDATE_SELF" as const,
        timestamp_ms: now,
        parent_ids: reflected.event_root ? [reflected.event_root] : [],
        payload: {
          reflection_at_ms: now,
          stability: reflected.self_model.stability,
          self_confidence: reflected.self_model.self_confidence,
          caution: reflected.personality.traits.caution,
        },
        embedding: null,
        confidence: reflected.self_model.self_confidence,
        previous_hash: reflected.event_root,
      };
      const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
      await this.memory.appendBatch([event]);
      this.agent = reflected;
      await this.saveProfileFromJournal();
      return this.agent;
    });
  }

  async updateLifecycle(now = Date.now()): Promise<LifecycleResult> {
    return this.serial(async () => {
      const result = advanceLifecycle(this.agent, now);
      if (result.event) await this.memory.appendBatch([result.event]);
      this.agent = result.agent;
      await this.saveProfileFromJournal();
      return result;
    });
  }

  async recordOutcome(payload: JsonValue, confidence = 1, now = Date.now()): Promise<AgentEvent> {
    return this.serial(async () => {
      const base = {
        event_id: `${this.agent.agent_id}:outcome:${this.agent.event_sequence + 1}`,
        agent_id: this.agent.agent_id,
        sequence: this.agent.event_sequence + 1,
        kind: "ACTION_RESULT" as const,
        timestamp_ms: now,
        parent_ids: this.agent.event_root ? [this.agent.event_root] : [],
        payload,
        embedding: null,
        confidence: clamp(confidence),
        previous_hash: this.agent.event_root,
      };
      const event: AgentEvent = { ...base, hash: blake3Hex(canonicalJsonBytes(base)) };
      await this.memory.appendBatch([event]);
      await this.saveProfileFromJournal();
      return event;
    });
  }

  async compactMemory(keepRecent = 128): Promise<void> {
    await this.serial(async () => {
      await this.memory.compact({ keepRecent });
      await this.saveProfileFromJournal();
    });
  }

  async erasePrivateMemory(): Promise<void> {
    return this.serial(async () => {
      await this.memory.erasePrivateMemory({
        eventRoot: this.agent.event_root,
        eventSequence: this.agent.event_sequence,
      });
      this.agent.memory_roots = [];
      await this.profiles.save(this.agent);
    });
  }

  async rebuildCommittedHistory(events: LedgerEvent[]): Promise<number> {
    return this.serial(async () => {
      const count = await this.memory.restoreCommittedNetworkFacts(events, this.agent.public_key_hex);
      await this.saveProfileFromJournal();
      return count;
    });
  }
}
