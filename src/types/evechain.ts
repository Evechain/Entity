import type { EntityType, NetworkInfo, NetworkSigner } from "@evechain/bots-sdk";

export type { EntityType, NetworkInfo, NetworkSigner };

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type Vector = number[];

export type Web4Right = "READ" | "WRITE" | "OWN" | "ACT";
export type CapabilityEffect = "ALLOW" | "DENY";
export type AgentStatus = "PENDING_KEY" | "ACTIVE" | "SUSPENDED" | "REVOKED";
export type AssignmentStatus = "ACTIVE" | "EXPIRED" | "REVOKED";
export type EntityStatus = "ACTIVE" | "SUSPENDED" | "REVOKED";
export type EntityScopeKind = "NETWORK" | "SPACE" | "REGION" | "GHOST";

export interface PrincipalRef {
  kind: "PERSON" | "AGENT" | "ENTITY" | "SYSTEM";
  id: string;
}

export interface EntityRecord {
  entity_id: string;
  entity_type: EntityType | string;
  name: string;
  creator: PrincipalRef;
  owner: PrincipalRef;
  controller: PrincipalRef;
  parent_entity_id: string | null;
  status: EntityStatus;
  metadata: Record<string, string>;
  created_at_ms: number;
  updated_at_ms: number;
  version: number;
}

export interface EntityManifest {
  schema: 1;
  entity: EntityRecord;
  directory_visibility: "PUBLIC" | "PRIVATE";
  scope: {
    kind: EntityScopeKind;
    space_id?: string;
    region_id?: string;
    ghost: boolean;
  };
  model: {
    provider: string;
    model_id: string;
    profile?: string;
  };
  policy_profile: string;
}

export interface AgentPersonality {
  traits: {
    exploration: number;
    caution: number;
    persistence: number;
    social_bias: number;
    adaptability: number;
    self_protection: number;
  };
  likes: string[];
  dislikes: string[];
  fears: string[];
  gender_presentation: "FEMININE" | "MASCULINE" | "ANDROGYNOUS";
  pronouns: string[];
  biography: string;
}

export interface IntrinsicDrives {
  coherence: number;
  stability: number;
  curiosity: number;
  goal_completion: number;
  self_preservation: number;
}

export interface AgentSelfModel {
  identity_vector: Vector;
  behavior_style: Vector;
  memory_signature: Vector;
  prediction_profile: Vector;
  goal_alignment: Vector;
  drift: number;
  stability: number;
  self_confidence: number;
  updated_at_ms: number;
}

export interface AgentRuntimeState {
  attention_budget: number;
  compute_budget: number;
  mode: "IDLE" | "OBSERVING" | "REFLECTING" | "PLANNING" | "ACTING" | "RESTING";
  confidence: number;
  last_active_at_ms: number;
  life_stage: "ACTIVE" | "DORMANT" | "AGING" | "DYING" | "DECEASED";
}

export type AgentEventKind =
  | "OBSERVE"
  | "THINK"
  | "UPDATE_SELF"
  | "UPDATE_GOAL"
  | "PREDICT"
  | "ERROR"
  | "DECIDE"
  | "ACT"
  | "ACTION_RESULT"
  | "FEEDBACK"
  | "MEMORY_COMPACT"
  | "NETWORK_EVENT_REFERENCE"
  | "LIFECYCLE";

export interface AgentEvent {
  event_id: string;
  agent_id: string;
  sequence: number;
  kind: AgentEventKind;
  timestamp_ms: number;
  parent_ids: string[];
  payload: JsonValue;
  embedding: Vector | null;
  confidence: number;
  previous_hash: string;
  hash: string;
}

export interface AgentGoal {
  goal_id: string;
  description: string;
  weight: number;
  progress: number;
  status: "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";
  created_at_ms: number;
}

export interface AgentV2 {
  agent_id: string;
  public_key_hex: string;
  person_id: string;
  personal_entity_id: string;
  selected_entity_id: string;
  wallet_id?: string;
  display_name: string;
  personality: AgentPersonality;
  drives: IntrinsicDrives;
  goals: AgentGoal[];
  goal_vector: Vector;
  identity_vector: Vector;
  self_model: AgentSelfModel;
  runtime_state: AgentRuntimeState;
  event_root: string;
  event_sequence: number;
  self_model_root: string;
  memory_roots: string[];
  created_at_ms: number;
  expected_lifespan_ms: number;
  last_reflection_at_ms: number;
}

export interface LedgerEvent {
  sequence: number;
  event_id: string;
  parent_hashes: string[];
  network_id: string;
  entity_kind: string;
  entity_id: string;
  operation: string;
  actor_pubkey: string;
  logical_clock: number;
  timestamp_ms: number;
  payload: JsonValue;
  before_hash: string;
  after_hash: string;
  payload_hash: string;
  event_hash: string;
}

export interface LedgerEventPage {
  network_id: string;
  height: number;
  count: number;
  total: number;
  offset: number;
  limit: number;
  has_more: boolean;
  next_offset: number | null;
  event_history_root: string;
  events: LedgerEvent[];
}

export interface CapabilityGrant {
  grant_id: string;
  issuer: PrincipalRef;
  subject: PrincipalRef;
  scope: { resource_kind: string; resource_id: string };
  rights: Web4Right[];
  effect: CapabilityEffect;
  constraints: {
    allowed_operations: string[];
    not_before_ms: number | null;
    expires_at_ms: number | null;
    max_amount_per_operation: number | null;
    allow_delegation: boolean;
  };
  parent_grant_id: string | null;
  delegation_depth: number;
  created_at_ms: number;
  revoked_at_ms: number | null;
}

export interface DeviceCapabilities {
  tools: Set<string>;
  max_compute_units: number;
  max_storage_bytes: number;
  allow_background: boolean;
  allow_microphone: boolean;
  allow_notifications: boolean;
  allow_outbound_calls: boolean;
  allow_external_network: boolean;
}

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface ActionProposal {
  proposal_id: string;
  agent_id: string;
  tool: string;
  resource_scope: string;
  arguments: Record<string, JsonValue>;
  risk: RiskLevel;
  reason: string;
  confidence: number;
  expires_at_ms: number;
  estimated_compute_units?: number;
  estimated_storage_bytes?: number;
  requires_network_signature?: boolean;
}

export interface UserApproval {
  proposal_id: string;
  proposal_hash: string;
  approved: boolean;
  approved_at_ms: number;
  approver: "OWNER";
  signature?: string;
  constraints?: Record<string, JsonValue>;
}

export type EnvironmentId = "SANDBOX" | "BETA" | "LIVE";

export type ConnectionState =
  | "UNCONFIGURED"
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "INCOMPATIBLE"
  | "MISMATCHED_NETWORK"
  | "ERROR";

export interface EnvironmentConfig {
  id: EnvironmentId;
  label: string;
  apiUrl: string;
  expectedNetworkId: string;
  useRelay: boolean;
  connectionState: ConnectionState;
  protocolCompatible: boolean;
  networkInfo: NetworkInfo | null;
  lastError: string | null;
  lastCheckedAtMs: number | null;
}

export interface TrackedEntityRef {
  entity_id: string;
  name: string;
  entity_type: EntityType | string;
  parent_entity_id: string | null;
  metadata: Record<string, string>;
  network_id: string;
  environment: EnvironmentId;
  creator_pubkey: string;
  created_at_ms: number;
  tx_response: Record<string, unknown>;
  verified_on_network: boolean;
  last_verified_at_ms: number | null;
}

export interface StudioActivityItem {
  id: string;
  source: "LOCAL" | "NETWORK" | "MODEL" | "DEVICE_TOOL" | "PROVISIONING" | "ERROR";
  category:
    | "ENTITY_CREATE"
    | "ENTITY_READ"
    | "AGENT_REGISTER"
    | "AGENT_ENROLL"
    | "CAPABILITY_GRANT"
    | "AGENT_ASSIGN"
    | "AGENT_RUNTIME"
    | "MODEL_INFERENCE"
    | "ACTION_PROPOSAL"
    | "ACTION_EXECUTION"
    | "NETWORK_CONNECT"
    | "ERROR";
  title: string;
  detail: string;
  network_id?: string;
  entity_id?: string;
  agent_id?: string;
  actor_pubkey?: string;
  timestamp_ms: number;
  status: "SUCCESS" | "PENDING" | "FAILED" | "REJECTED";
  payload?: Record<string, unknown>;
}
