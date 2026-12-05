import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  buildEntityBotMetadata,
  createEd25519Keypair,
  signerFromPrivateHex,
  type Ed25519Keypair,
  type EntityType,
} from "@evechain/bots-sdk";
import { createId, verifyLedgerEvent } from "../lib/bots/canonical";
import { createBrowserToolHost, BROWSER_TOOL_CATALOG } from "../lib/bots/device-host";
import {
  OpenAICompatibleProvider,
  buildAgentMessages,
  hasPrivateLocalContext,
  planWithModel,
  type AdaptationContext,
  type ParsedActionPlan,
} from "../lib/bots/models";
import {
  ResidentAgentEngine,
  actionProposalHash,
  createAgent,
  evaluateProposal,
  type FeedbackPolarity,
  type PolicyConfig,
} from "../lib/bots/runtime";
import { EvechainStudioClient, createRelayFetcher } from "../lib/evechain/client";
import { EntityDirectory } from "../lib/evechain/directory";
import { DEFAULT_ENVIRONMENTS, validateEndpointUrl } from "../lib/evechain/environments";
import { DurableNonceProvider, IndexedDbNonceBackend } from "../lib/evechain/nonce-store";
import {
  EntityAgentProvisioningError,
  provisionEntityAgentForDevice,
  type ProvisionedDeviceAgent,
  type ProvisioningStage,
} from "../lib/evechain/onboarding";
import {
  EncryptedIndexedDbVault,
  type EncryptedVaultEnvelope,
} from "../lib/storage/indexeddb-vault";
import {
  DEFAULT_STUDIO_STATE,
  DeviceAgentKeyRepository,
  DeviceAgentRepository,
  DeviceMemoryStore,
  StudioVaultRepository,
  type AgentMemorySnapshot,
  type StoredIdentityRecord,
  type StoredModelSettings,
  type StudioVaultState,
} from "../lib/storage/repositories";
import type {
  ActionProposal,
  AgentV2,
  EntityManifest,
  EntityScopeKind,
  EnvironmentConfig,
  EnvironmentId,
  JsonValue,
  LedgerEvent,
  NetworkSigner,
  StudioActivityItem,
  TrackedEntityRef,
  UserApproval,
  Web4Right,
} from "../types/evechain";

export type NavSection =
  | "overview"
  | "entities"
  | "create-entity"
  | "agents"
  | "activity"
  | "network"
  | "settings";

export type ThemePreference = "system" | "light" | "dark";

interface ServerConfigResponse {
  environments: Record<EnvironmentId, { apiUrl: string; expectedNetworkId: string }>;
  modelDefaults: {
    providerId: string;
    modelId: string;
    baseUrl: string;
    allowRemoteInference: boolean;
    hasServerModelKey: boolean;
  };
}

export interface AgentChatMessage {
  id: string;
  role: "owner" | "agent" | "system";
  content: string;
  timestampMs: number;
  boundary?: "LOCAL" | "REMOTE";
  modelUsed?: string;
}

export interface StagedActionProposal {
  proposal: ActionProposal;
  proposalHash: string;
  approval?: UserApproval;
  executionResult?: {
    executed: boolean;
    reason: string;
    output?: JsonValue;
    error?: string;
    executedAtMs: number;
  };
}

export interface StudioContextValue {
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;

  // Vault & Signing Identity
  vaultExists: boolean;
  vaultUnlocked: boolean;
  vaultPromptOpen: boolean;
  setVaultPromptOpen: (open: boolean) => void;
  initializeVault: (passphrase: string) => Promise<void>;
  unlockVault: (passphrase: string) => Promise<void>;
  lockVault: () => void;
  exportVaultBackup: () => Promise<EncryptedVaultEnvelope>;
  importVaultBackup: (envelope: EncryptedVaultEnvelope, passphrase: string) => Promise<void>;
  eraseVaultCompletely: () => Promise<void>;

  identities: StoredIdentityRecord[];
  activeIdentity: StoredIdentityRecord | null;
  activeSigner: Ed25519Keypair | null;
  generateIdentity: (label: string) => Promise<StoredIdentityRecord>;
  importIdentityFromSeed: (label: string, seedHex: string) => Promise<StoredIdentityRecord>;
  selectIdentity: (id: string) => Promise<void>;
  removeIdentity: (id: string) => Promise<void>;

  // Network & Environments
  activeEnvId: EnvironmentId;
  setActiveEnvId: (envId: EnvironmentId) => Promise<void>;
  environments: Record<EnvironmentId, EnvironmentConfig>;
  activeEnv: EnvironmentConfig;
  hasServerModelKey: boolean;
  updateEnvironmentConfig: (
    envId: EnvironmentId,
    patch: { apiUrl?: string; expectedNetworkId?: string; useRelay?: boolean },
  ) => Promise<void>;
  connectEnvironment: (envId?: EnvironmentId) => Promise<void>;
  web4Summary: Record<string, unknown> | null;
  refreshWeb4Summary: () => Promise<void>;

  // Entities
  trackedEntities: TrackedEntityRef[];
  publicEntities: EntityManifest[];
  publicEntitiesLoading: boolean;
  publicEntitiesError: string | null;
  selectedEntityDetail: {
    manifest?: EntityManifest;
    tracked?: TrackedEntityRef;
    verifiedRead?: Record<string, unknown>;
    ledgerEvents: LedgerEvent[];
  } | null;
  setSelectedEntityDetail: (detail: StudioContextValue["selectedEntityDetail"]) => void;
  createEntityOnNetwork: (input: {
    name: string;
    entityType: EntityType;
    entityId?: string;
    parentEntityId?: string | null;
    provider: string;
    modelId: string;
    policyProfile: string;
    directoryVisibility: "PUBLIC" | "PRIVATE";
    scope: EntityScopeKind;
    spaceId?: string;
    regionId?: string;
    ghost?: boolean;
  }) => Promise<{ entityId: string; response: Record<string, unknown>; metadata: Record<string, string> }>;
  discoverPublicEntities: (filters?: {
    scope?: EntityScopeKind;
    spaceId?: string;
    regionId?: string;
  }) => Promise<void>;
  verifyEntityRead: (entityId: string) => Promise<Record<string, unknown>>;
  addManualTrackedEntity: (entityId: string, name?: string) => Promise<void>;

  // Agents & Runtime
  localAgents: AgentV2[];
  activeAgent: AgentV2 | null;
  activeAgentSnapshot: AgentMemorySnapshot | null;
  activeAgentChat: AgentChatMessage[];
  stagedProposals: StagedActionProposal[];
  enrolledAgents: StudioVaultState["enrolledAgentIds"];
  createLocalAgentProfile: (input: {
    displayName: string;
    personId: string;
    personalEntityId: string;
    selectedEntityId: string;
    genderPresentation: AgentV2["personality"]["gender_presentation"];
    pronouns: string[];
    biography: string;
    expectedLifespanDays: number;
    initialGoal?: string;
  }) => Promise<AgentV2>;
  resumeLocalAgent: (agentId: string) => Promise<void>;
  addAgentGoal: (description: string, weight?: number) => Promise<void>;
  sendAgentMessage: (text: string, useModel: boolean, remoteConsentOverride?: boolean) => Promise<void>;
  recordAgentFeedback: (value: string, polarity: FeedbackPolarity) => Promise<void>;
  reflectAgentHistory: () => Promise<void>;
  advanceAgentLifecycle: () => Promise<void>;
  compactAgentMemory: () => Promise<void>;
  eraseAgentPrivateMemory: () => Promise<void>;
  rebuildAgentNetworkHistory: () => Promise<number>;
  removeLocalAgentProfile: (agentId: string) => Promise<void>;

  // Action Planner & Device Tools
  planAgentActions: (objective: string, remoteConsentOverride?: boolean) => Promise<ParsedActionPlan>;
  stageCustomProposal: (tool: string, resourceScope: string, args: Record<string, JsonValue>, reason: string) => void;
  approveStagedProposal: (proposalId: string) => void;
  rejectStagedProposal: (proposalId: string) => void;
  executeStagedProposal: (proposalId: string) => Promise<void>;

  // On-chain Provisioning
  provisioningTargetEntity: EntityManifest | null;
  setProvisioningTargetEntity: (entity: EntityManifest | null) => void;
  provisionAgentOnNetwork: (input: {
    selectedEntity: EntityManifest;
    personId: string;
    personalEntityId: string;
    participantSigner: NetworkSigner;
    entityControllerSigner: NetworkSigner;
    displayName: string;
    genderPresentation: AgentV2["personality"]["gender_presentation"];
    pronouns: string[];
    biography: string;
    expectedLifespanDays: number;
    requestedRights: Web4Right[];
    allowedEntityActions: string[];
    onStageChange?: (stage: ProvisioningStage, status: "START" | "DONE") => void;
  }) => Promise<ProvisionedDeviceAgent>;

  // Settings & Activity
  modelSettings: StoredModelSettings;
  updateModelSettings: (patch: Partial<StoredModelSettings>) => Promise<void>;
  testModelConnection: () => Promise<{ ok: boolean; message: string; model?: string }>;
  policyConfig: PolicyConfig;
  updatePolicyConfig: (patch: Partial<PolicyConfig>) => Promise<void>;
  browserPermissions: { allowNotifications: boolean; allowExternalNetwork: boolean };
  setBrowserPermissions: (patch: { allowNotifications?: boolean; allowExternalNetwork?: boolean }) => void;

  activities: StudioActivityItem[];
  ledgerEvents: LedgerEvent[];
  ledgerLoading: boolean;
  ledgerError: string | null;
  refreshLedgerEvents: () => Promise<void>;
  clearLocalActivity: () => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside StudioProvider");
  return ctx;
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const vaultRef = useRef(new EncryptedIndexedDbVault());
  const nonceProviderRef = useRef(new DurableNonceProvider(new IndexedDbNonceBackend()));
  const engineRef = useRef<ResidentAgentEngine | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>("overview");
  const [theme, setThemeState] = useState<ThemePreference>("system");
  const [vaultExists, setVaultExists] = useState(false);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [vaultPromptOpen, setVaultPromptOpen] = useState(false);

  const [studioState, setStudioState] = useState<StudioVaultState>(() =>
    structuredClone(DEFAULT_STUDIO_STATE),
  );
  const [activeSigner, setActiveSigner] = useState<Ed25519Keypair | null>(null);

  const [environments, setEnvironments] = useState<Record<EnvironmentId, EnvironmentConfig>>(() =>
    structuredClone(DEFAULT_ENVIRONMENTS),
  );
  const [activeEnvId, setActiveEnvIdState] = useState<EnvironmentId>("SANDBOX");
  const [hasServerModelKey, setHasServerModelKey] = useState(false);
  const [web4Summary, setWeb4Summary] = useState<Record<string, unknown> | null>(null);

  const [publicEntities, setPublicEntities] = useState<EntityManifest[]>([]);
  const [publicEntitiesLoading, setPublicEntitiesLoading] = useState(false);
  const [publicEntitiesError, setPublicEntitiesError] = useState<string | null>(null);
  const [selectedEntityDetail, setSelectedEntityDetail] =
    useState<StudioContextValue["selectedEntityDetail"]>(null);

  const [localAgents, setLocalAgents] = useState<AgentV2[]>([]);
  const [activeAgent, setActiveAgent] = useState<AgentV2 | null>(null);
  const [activeAgentSnapshot, setActiveAgentSnapshot] = useState<AgentMemorySnapshot | null>(null);
  const [agentChats, setAgentChats] = useState<Record<string, AgentChatMessage[]>>({});
  const [stagedProposals, setStagedProposals] = useState<StagedActionProposal[]>([]);
  const [provisioningTargetEntity, setProvisioningTargetEntity] = useState<EntityManifest | null>(null);

  const [browserPermissions, setBrowserPermissionsState] = useState({
    allowNotifications: true,
    allowExternalNetwork: true,
  });

  const [ledgerEvents, setLedgerEvents] = useState<LedgerEvent[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  // Theme management
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark = theme === "dark" || (theme === "system" && prefersDark);
      root.classList.toggle("dark", isDark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
  }, []);

  // Load vault existence + non-secret server config on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const exists = await vaultRef.current.exists();
        if (!cancelled) setVaultExists(exists);
      } catch {
        // IndexedDB might be unavailable in restricted mode
      }
      try {
        const res = await fetch("/api/config");
        if (!res.ok) return;
        const cfg = (await res.json()) as ServerConfigResponse;
        if (cancelled) return;
        setHasServerModelKey(cfg.modelDefaults.hasServerModelKey);
        setEnvironments((prev) => {
          const next = structuredClone(prev);
          (["SANDBOX", "BETA", "LIVE"] as EnvironmentId[]).forEach((envId) => {
            const envCfg = cfg.environments[envId];
            if (envCfg?.apiUrl && !next[envId].apiUrl) {
              next[envId].apiUrl = envCfg.apiUrl;
              next[envId].expectedNetworkId = envCfg.expectedNetworkId || "";
              next[envId].connectionState = "DISCONNECTED";
            }
          });
          return next;
        });
        setStudioState((prev) => ({
          ...prev,
          modelSettings: {
            ...prev.modelSettings,
            providerId: cfg.modelDefaults.providerId || prev.modelSettings.providerId,
            modelId: prev.modelSettings.modelId || cfg.modelDefaults.modelId || "",
            baseUrl:
              cfg.modelDefaults.baseUrl ||
              prev.modelSettings.baseUrl ||
              "http://localhost:11434/v1",
            allowRemoteInference:
              prev.modelSettings.allowRemoteInference || cfg.modelDefaults.allowRemoteInference,
          },
        }));
      } catch {
        // Non-fatal if /api/config isn't reachable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistStudioState = useCallback(async (nextState: StudioVaultState) => {
    setStudioState(nextState);
    if (vaultRef.current.isUnlocked) {
      const repo = new StudioVaultRepository(vaultRef.current);
      await repo.saveState(nextState);
    }
  }, []);

  const appendActivity = useCallback(
    async (
      item: Omit<StudioActivityItem, "id" | "timestamp_ms">,
      currentState?: StudioVaultState,
    ) => {
      const entry: StudioActivityItem = {
        ...item,
        id: createId("act"),
        timestamp_ms: Date.now(),
      };
      setStudioState((prev) => {
        const base = currentState ?? prev;
        const next: StudioVaultState = {
          ...base,
          activities: [entry, ...base.activities].slice(0, 250),
        };
        if (vaultRef.current.isUnlocked) {
          void new StudioVaultRepository(vaultRef.current).saveState(next);
        }
        return next;
      });
    },
    [],
  );

  const syncUnlockedState = useCallback(async () => {
    const repo = new StudioVaultRepository(vaultRef.current);
    const loaded = await repo.loadState();
    setStudioState((prev) => ({
      ...loaded,
      modelSettings: {
        ...prev.modelSettings,
        ...loaded.modelSettings,
        baseUrl: loaded.modelSettings.baseUrl || prev.modelSettings.baseUrl,
        modelId: loaded.modelSettings.modelId || prev.modelSettings.modelId,
      },
    }));
    setActiveEnvIdState(loaded.activeEnvironment);
    setEnvironments((prev) => {
      const next = structuredClone(prev);
      (["SANDBOX", "BETA", "LIVE"] as EnvironmentId[]).forEach((envId) => {
        const saved = loaded.environments[envId];
        if (saved?.apiUrl) {
          next[envId].apiUrl = saved.apiUrl;
          next[envId].expectedNetworkId = saved.expectedNetworkId;
          next[envId].useRelay = saved.useRelay;
          if (next[envId].connectionState === "UNCONFIGURED") {
            next[envId].connectionState = "DISCONNECTED";
          }
        }
      });
      return next;
    });

    // Restore active signer in memory if one is selected
    const activeId = loaded.activeIdentityId ?? loaded.identities[0]?.id ?? null;
    const identity = loaded.identities.find((item) => item.id === activeId) ?? null;
    if (identity) {
      const signer = await signerFromPrivateHex(identity.private_key_hex);
      setActiveSigner(signer);
    } else {
      setActiveSigner(null);
    }

    // Load local Agent profiles
    const agentRepo = new DeviceAgentRepository(vaultRef.current);
    const agents = await agentRepo.list();
    setLocalAgents(agents);
    if (agents.length > 0) {
      const first = agents[0]!;
      const mem = new DeviceMemoryStore(vaultRef.current, first.agent_id);
      engineRef.current = await ResidentAgentEngine.resume(first.agent_id, mem, agentRepo);
      setActiveAgent(engineRef.current.agent);
      setActiveAgentSnapshot(await mem.snapshot());
    } else {
      engineRef.current = null;
      setActiveAgent(null);
      setActiveAgentSnapshot(null);
    }
  }, []);

  const initializeVault = useCallback(
    async (passphrase: string) => {
      await vaultRef.current.initialize(passphrase);
      setVaultExists(true);
      setVaultUnlocked(true);
      setVaultPromptOpen(false);
      await syncUnlockedState();
    },
    [syncUnlockedState],
  );

  const unlockVault = useCallback(
    async (passphrase: string) => {
      await vaultRef.current.unlock(passphrase);
      setVaultExists(true);
      setVaultUnlocked(true);
      setVaultPromptOpen(false);
      await syncUnlockedState();
    },
    [syncUnlockedState],
  );

  const lockVault = useCallback(() => {
    vaultRef.current.lock();
    setVaultUnlocked(false);
    setActiveSigner(null);
    engineRef.current = null;
    setActiveAgent(null);
    setActiveAgentSnapshot(null);
    setLocalAgents([]);
    setStudioState((prev) => ({
      ...structuredClone(DEFAULT_STUDIO_STATE),
      activeEnvironment: prev.activeEnvironment,
      environments: prev.environments,
      modelSettings: {
        ...DEFAULT_STUDIO_STATE.modelSettings,
        baseUrl: prev.modelSettings.baseUrl,
        modelId: prev.modelSettings.modelId,
      },
    }));
  }, []);

  const exportVaultBackup = useCallback(async () => {
    return vaultRef.current.exportEncryptedEnvelope();
  }, []);

  const importVaultBackup = useCallback(
    async (envelope: EncryptedVaultEnvelope, passphrase: string) => {
      await vaultRef.current.importEncryptedEnvelope(envelope, passphrase);
      setVaultExists(true);
      setVaultUnlocked(true);
      await syncUnlockedState();
    },
    [syncUnlockedState],
  );

  const eraseVaultCompletely = useCallback(async () => {
    await vaultRef.current.eraseVaultCompletely();
    setVaultExists(false);
    setVaultUnlocked(false);
    setActiveSigner(null);
    engineRef.current = null;
    setActiveAgent(null);
    setActiveAgentSnapshot(null);
    setLocalAgents([]);
    setStudioState(structuredClone(DEFAULT_STUDIO_STATE));
  }, []);

  const requireUnlockedVault = useCallback(() => {
    if (!vaultRef.current.isUnlocked) {
      setVaultPromptOpen(true);
      throw new Error("Unlock or initialize the encrypted browser vault first.");
    }
  }, []);

  const generateIdentity = useCallback(
    async (label: string) => {
      requireUnlockedVault();
      const keypair = await createEd25519Keypair();
      const record: StoredIdentityRecord = {
        id: createId("idn"),
        label: label.trim() || `Signing Key ${studioState.identities.length + 1}`,
        public_key_hex: keypair.public_key_hex,
        private_key_hex: keypair.private_key_hex,
        created_at_ms: Date.now(),
      };
      const next: StudioVaultState = {
        ...studioState,
        activeIdentityId: record.id,
        identities: [...studioState.identities, record],
      };
      await persistStudioState(next);
      setActiveSigner(keypair);
      await appendActivity(
        {
          source: "LOCAL",
          category: "NETWORK_CONNECT",
          title: "Generated Ed25519 signing identity",
          detail: `${record.label} · ${record.public_key_hex.slice(0, 16)}…`,
          actor_pubkey: record.public_key_hex,
          status: "SUCCESS",
        },
        next,
      );
      return record;
    },
    [appendActivity, persistStudioState, requireUnlockedVault, studioState],
  );

  const importIdentityFromSeed = useCallback(
    async (label: string, seedHex: string) => {
      requireUnlockedVault();
      const keypair = await signerFromPrivateHex(seedHex.trim());
      const existing = studioState.identities.find(
        (item) => item.public_key_hex === keypair.public_key_hex,
      );
      if (existing) {
        await persistStudioState({ ...studioState, activeIdentityId: existing.id });
        setActiveSigner(keypair);
        return existing;
      }
      const record: StoredIdentityRecord = {
        id: createId("idn"),
        label: label.trim() || `Restored Key ${studioState.identities.length + 1}`,
        public_key_hex: keypair.public_key_hex,
        private_key_hex: keypair.private_key_hex,
        created_at_ms: Date.now(),
      };
      const next: StudioVaultState = {
        ...studioState,
        activeIdentityId: record.id,
        identities: [...studioState.identities, record],
      };
      await persistStudioState(next);
      setActiveSigner(keypair);
      return record;
    },
    [persistStudioState, requireUnlockedVault, studioState],
  );

  const selectIdentity = useCallback(
    async (id: string) => {
      requireUnlockedVault();
      const found = studioState.identities.find((item) => item.id === id);
      if (!found) throw new Error("Signing identity not found");
      const signer = await signerFromPrivateHex(found.private_key_hex);
      await persistStudioState({ ...studioState, activeIdentityId: id });
      setActiveSigner(signer);
    },
    [persistStudioState, requireUnlockedVault, studioState],
  );

  const removeIdentity = useCallback(
    async (id: string) => {
      requireUnlockedVault();
      const remaining = studioState.identities.filter((item) => item.id !== id);
      const nextActive =
        studioState.activeIdentityId === id ? (remaining[0]?.id ?? null) : studioState.activeIdentityId;
      await persistStudioState({
        ...studioState,
        activeIdentityId: nextActive,
        identities: remaining,
      });
      if (nextActive) {
        const nextRec = remaining.find((r) => r.id === nextActive);
        setActiveSigner(nextRec ? await signerFromPrivateHex(nextRec.private_key_hex) : null);
      } else {
        setActiveSigner(null);
      }
    },
    [persistStudioState, requireUnlockedVault, studioState],
  );

  const activeIdentity = useMemo(
    () => studioState.identities.find((item) => item.id === studioState.activeIdentityId) ?? null,
    [studioState.activeIdentityId, studioState.identities],
  );

  const activeEnv = environments[activeEnvId];

  const makeClientForEnv = useCallback(
    (env: EnvironmentConfig) => {
      const check = validateEndpointUrl(env.apiUrl, env.id);
      if (!check.valid) throw new Error(check.error ?? "Invalid Evechain API URL");
      return new EvechainStudioClient({
        baseUrl: check.normalized,
        expectedNetworkId: env.expectedNetworkId.trim() || undefined,
        fetcher: env.useRelay ? createRelayFetcher() : fetch,
        nonceProvider: nonceProviderRef.current,
      });
    },
    [],
  );

  const setActiveEnvId = useCallback(
    async (envId: EnvironmentId) => {
      setActiveEnvIdState(envId);
      setWeb4Summary(null);
      setPublicEntities([]);
      setLedgerEvents([]);
      if (vaultRef.current.isUnlocked) {
        await persistStudioState({ ...studioState, activeEnvironment: envId });
      }
    },
    [persistStudioState, studioState],
  );

  const updateEnvironmentConfig = useCallback(
    async (
      envId: EnvironmentId,
      patch: { apiUrl?: string; expectedNetworkId?: string; useRelay?: boolean },
    ) => {
      setEnvironments((prev) => {
        const current = prev[envId];
        const updatedApi = patch.apiUrl !== undefined ? patch.apiUrl : current.apiUrl;
        const updatedExpected =
          patch.expectedNetworkId !== undefined ? patch.expectedNetworkId : current.expectedNetworkId;
        const updatedRelay = patch.useRelay !== undefined ? patch.useRelay : current.useRelay;
        return {
          ...prev,
          [envId]: {
            ...current,
            apiUrl: updatedApi,
            expectedNetworkId: updatedExpected,
            useRelay: updatedRelay,
            connectionState: updatedApi.trim() ? "DISCONNECTED" : "UNCONFIGURED",
            protocolCompatible: false,
            networkInfo: null,
            lastError: null,
          },
        };
      });

      if (vaultRef.current.isUnlocked) {
        const curEnv = environments[envId];
        const nextEnvs = {
          ...studioState.environments,
          [envId]: {
            apiUrl: patch.apiUrl ?? curEnv.apiUrl,
            expectedNetworkId: patch.expectedNetworkId ?? curEnv.expectedNetworkId,
            useRelay: patch.useRelay ?? curEnv.useRelay,
          },
        };
        await persistStudioState({ ...studioState, environments: nextEnvs });
      }
    },
    [environments, persistStudioState, studioState],
  );

  const connectEnvironment = useCallback(
    async (envId?: EnvironmentId) => {
      const targetId = envId ?? activeEnvId;
      const env = environments[targetId];
      const check = validateEndpointUrl(env.apiUrl, targetId);
      if (!check.valid) {
        setEnvironments((prev) => ({
          ...prev,
          [targetId]: {
            ...prev[targetId],
            connectionState: env.apiUrl.trim() ? "ERROR" : "UNCONFIGURED",
            protocolCompatible: false,
            lastError: check.error ?? "Configure a valid API URL first",
            lastCheckedAtMs: Date.now(),
          },
        }));
        throw new Error(check.error ?? "Invalid Evechain API URL");
      }

      setEnvironments((prev) => ({
        ...prev,
        [targetId]: { ...prev[targetId], connectionState: "CONNECTING", lastError: null },
      }));

      try {
        const client = makeClientForEnv(env);
        const info = await client.connect();
        setEnvironments((prev) => ({
          ...prev,
          [targetId]: {
            ...prev[targetId],
            connectionState: "CONNECTED",
            protocolCompatible: true,
            networkInfo: info,
            lastError: null,
            lastCheckedAtMs: Date.now(),
          },
        }));
        await appendActivity({
          source: "NETWORK",
          category: "NETWORK_CONNECT",
          title: `Connected to ${targetId}`,
          detail: `Network ${info.network_id} · protocol ${info.protocol_version}${
            info.height !== undefined ? ` · height ${info.height}` : ""
          }`,
          network_id: info.network_id,
          status: "SUCCESS",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Network connection failed";
        const state = message.includes("protocol version")
          ? "INCOMPATIBLE"
          : message.includes("network ID differs")
            ? "MISMATCHED_NETWORK"
            : "ERROR";
        setEnvironments((prev) => ({
          ...prev,
          [targetId]: {
            ...prev[targetId],
            connectionState: state,
            protocolCompatible: false,
            networkInfo: null,
            lastError: message,
            lastCheckedAtMs: Date.now(),
          },
        }));
        await appendActivity({
          source: "ERROR",
          category: "NETWORK_CONNECT",
          title: `Connection failed for ${targetId}`,
          detail: message,
          status: "FAILED",
        });
        throw error;
      }
    },
    [activeEnvId, appendActivity, environments, makeClientForEnv],
  );

  const refreshWeb4Summary = useCallback(async () => {
    const client = makeClientForEnv(activeEnv);
    const summary = await client.web4Summary();
    setWeb4Summary(summary);
  }, [activeEnv, makeClientForEnv]);

  const createEntityOnNetwork = useCallback(
    async (input: {
      name: string;
      entityType: EntityType;
      entityId?: string;
      parentEntityId?: string | null;
      provider: string;
      modelId: string;
      policyProfile: string;
      directoryVisibility: "PUBLIC" | "PRIVATE";
      scope: EntityScopeKind;
      spaceId?: string;
      regionId?: string;
      ghost?: boolean;
    }) => {
      requireUnlockedVault();
      if (!activeSigner) {
        throw new Error("Select or generate an Ed25519 signing identity before submitting transactions.");
      }
      const client = makeClientForEnv(activeEnv);
      const info = await client.connect();
      const entityId = input.entityId?.trim() || createId("ent");
      const metadata = buildEntityBotMetadata({
        provider: input.provider.trim(),
        modelId: input.modelId.trim(),
        scope: input.scope,
        directoryVisibility: input.directoryVisibility,
        spaceId: input.spaceId?.trim() || undefined,
        regionId: input.regionId?.trim() || undefined,
        ghost: input.ghost,
        policyProfile: input.policyProfile.trim() || "default-v1",
      });

      try {
        const response = await client.createEntity({
          entityId,
          entityType: input.entityType,
          name: input.name.trim(),
          parentEntityId: input.parentEntityId?.trim() || null,
          metadata,
          signer: activeSigner,
        });

        const trackedRef: TrackedEntityRef = {
          entity_id:
            typeof response.entity_id === "string" && response.entity_id
              ? response.entity_id
              : entityId,
          name: input.name.trim(),
          entity_type: input.entityType,
          parent_entity_id: input.parentEntityId?.trim() || null,
          metadata,
          network_id: info.network_id,
          environment: activeEnvId,
          creator_pubkey: activeSigner.public_key_hex,
          created_at_ms: Date.now(),
          tx_response: response,
          verified_on_network: false,
          last_verified_at_ms: null,
        };

        // Attempt immediate read verification so we don't mark verified without confirmation
        try {
          await client.readEntity(trackedRef.entity_id, activeSigner);
          trackedRef.verified_on_network = true;
          trackedRef.last_verified_at_ms = Date.now();
        } catch {
          // Read may require specific read rules or indexing delay; keep verified_on_network false until confirmed
        }

        const nextState: StudioVaultState = {
          ...studioState,
          trackedEntities: [trackedRef, ...studioState.trackedEntities],
        };
        await persistStudioState(nextState);
        await appendActivity(
          {
            source: "NETWORK",
            category: "ENTITY_CREATE",
            title: `Created Entity ${trackedRef.name}`,
            detail: `${trackedRef.entity_id} (${input.entityType}, ${input.directoryVisibility})`,
            network_id: info.network_id,
            entity_id: trackedRef.entity_id,
            actor_pubkey: activeSigner.public_key_hex,
            status: "SUCCESS",
            payload: response,
          },
          nextState,
        );
        return { entityId: trackedRef.entity_id, response, metadata };
      } catch (error) {
        const message = error instanceof Error ? error.message : "CreateEntity transaction failed";
        await appendActivity({
          source: "ERROR",
          category: "ENTITY_CREATE",
          title: `CreateEntity failed for ${input.name}`,
          detail: message,
          network_id: info.network_id,
          entity_id: entityId,
          actor_pubkey: activeSigner.public_key_hex,
          status: "FAILED",
        });
        throw error;
      }
    },
    [
      activeEnv,
      activeEnvId,
      activeSigner,
      appendActivity,
      makeClientForEnv,
      persistStudioState,
      requireUnlockedVault,
      studioState,
    ],
  );

  const discoverPublicEntities = useCallback(
    async (filters?: { scope?: EntityScopeKind; spaceId?: string; regionId?: string }) => {
      setPublicEntitiesLoading(true);
      setPublicEntitiesError(null);
      try {
        const client = makeClientForEnv(activeEnv);
        await client.connect();
        const directory = new EntityDirectory(client);
        const { manifests, events } = await directory.listPublicEntities(filters);
        setPublicEntities(manifests);
        setLedgerEvents(events);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Failed to scan public Entity directory";
        setPublicEntitiesError(msg);
        throw error;
      } finally {
        setPublicEntitiesLoading(false);
      }
    },
    [activeEnv, makeClientForEnv],
  );

  const verifyEntityRead = useCallback(
    async (entityId: string) => {
      if (!activeSigner) {
        throw new Error("Unlock your vault and select an Ed25519 signer to sign a Web4 Entity read.");
      }
      const client = makeClientForEnv(activeEnv);
      const record = await client.readEntity(entityId, activeSigner);
      if (vaultRef.current.isUnlocked) {
        const updated = studioState.trackedEntities.map((item) =>
          item.entity_id === entityId
            ? { ...item, verified_on_network: true, last_verified_at_ms: Date.now() }
            : item,
        );
        await persistStudioState({ ...studioState, trackedEntities: updated });
      }
      await appendActivity({
        source: "NETWORK",
        category: "ENTITY_READ",
        title: `Signed read verified for ${entityId}`,
        detail: `Verified via POST /v1/web4/read/entities/${entityId}`,
        network_id: activeEnv.networkInfo?.network_id,
        entity_id: entityId,
        actor_pubkey: activeSigner.public_key_hex,
        status: "SUCCESS",
        payload: record,
      });
      return record;
    },
    [activeEnv, activeSigner, appendActivity, makeClientForEnv, persistStudioState, studioState],
  );

  const addManualTrackedEntity = useCallback(
    async (entityId: string, name?: string) => {
      requireUnlockedVault();
      const trimmed = entityId.trim();
      if (!trimmed) throw new Error("Entity ID is required");
      if (studioState.trackedEntities.some((item) => item.entity_id === trimmed)) return;
      const ref: TrackedEntityRef = {
        entity_id: trimmed,
        name: name?.trim() || trimmed,
        entity_type: "OTHER",
        parent_entity_id: null,
        metadata: {},
        network_id: activeEnv.networkInfo?.network_id || activeEnv.expectedNetworkId || "unknown",
        environment: activeEnvId,
        creator_pubkey: activeSigner?.public_key_hex || "",
        created_at_ms: Date.now(),
        tx_response: {},
        verified_on_network: false,
        last_verified_at_ms: null,
      };
      await persistStudioState({
        ...studioState,
        trackedEntities: [ref, ...studioState.trackedEntities],
      });
    },
    [activeEnv, activeEnvId, activeSigner, persistStudioState, requireUnlockedVault, studioState],
  );

  const refreshActiveAgentState = useCallback(async () => {
    const agentRepo = new DeviceAgentRepository(vaultRef.current);
    setLocalAgents(await agentRepo.list());
    if (engineRef.current) {
      setActiveAgent(structuredClone(engineRef.current.agent));
      const mem = new DeviceMemoryStore(vaultRef.current, engineRef.current.agent.agent_id);
      setActiveAgentSnapshot(await mem.snapshot());
    }
  }, []);

  const createLocalAgentProfile = useCallback(
    async (input: {
      displayName: string;
      personId: string;
      personalEntityId: string;
      selectedEntityId: string;
      genderPresentation: AgentV2["personality"]["gender_presentation"];
      pronouns: string[];
      biography: string;
      expectedLifespanDays: number;
      initialGoal?: string;
    }) => {
      requireUnlockedVault();
      const keypair = await createEd25519Keypair();
      const agentId = createId("agt");
      const keyRepo = new DeviceAgentKeyRepository(vaultRef.current);
      await keyRepo.persist(agentId, {
        public_key_hex: keypair.public_key_hex,
        private_key_hex: keypair.private_key_hex,
      });

      const agent = createAgent({
        agentId,
        publicKeyHex: keypair.public_key_hex,
        personId: input.personId.trim() || createId("per"),
        personalEntityId: input.personalEntityId.trim() || createId("ent"),
        selectedEntityId: input.selectedEntityId.trim(),
        displayName: input.displayName.trim(),
        genderPresentation: input.genderPresentation,
        pronouns: input.pronouns,
        biography: input.biography.trim() || undefined,
        expectedLifespanMs: Math.max(1, input.expectedLifespanDays) * 24 * 60 * 60 * 1000,
      });

      const mem = new DeviceMemoryStore(vaultRef.current, agentId);
      const profiles = new DeviceAgentRepository(vaultRef.current);
      const engine = await ResidentAgentEngine.create(agent, mem, profiles);
      if (input.initialGoal?.trim()) {
        await engine.addGoal(input.initialGoal.trim(), 0.8);
      }
      engineRef.current = engine;
      await refreshActiveAgentState();
      await appendActivity({
        source: "LOCAL",
        category: "AGENT_RUNTIME",
        title: `Created local Agent profile ${agent.display_name}`,
        detail: `${agent.agent_id} · local-only until provisioned on-network`,
        agent_id: agent.agent_id,
        entity_id: agent.selected_entity_id,
        actor_pubkey: agent.public_key_hex,
        status: "SUCCESS",
      });
      return engine.agent;
    },
    [appendActivity, refreshActiveAgentState, requireUnlockedVault],
  );

  const resumeLocalAgent = useCallback(
    async (agentId: string) => {
      requireUnlockedVault();
      const mem = new DeviceMemoryStore(vaultRef.current, agentId);
      const profiles = new DeviceAgentRepository(vaultRef.current);
      engineRef.current = await ResidentAgentEngine.resume(agentId, mem, profiles);
      await refreshActiveAgentState();
    },
    [refreshActiveAgentState, requireUnlockedVault],
  );

  const addAgentGoal = useCallback(
    async (description: string, weight = 0.7) => {
      if (!engineRef.current) throw new Error("Select or create a local Agent first");
      await engineRef.current.addGoal(description.trim(), weight);
      await refreshActiveAgentState();
    },
    [refreshActiveAgentState],
  );

  const pushChatMessage = useCallback((agentId: string, msg: AgentChatMessage) => {
    setAgentChats((prev) => ({
      ...prev,
      [agentId]: [...(prev[agentId] ?? []), msg],
    }));
  }, []);

  const buildModelProvider = useCallback(
    (remoteConsentOverride?: boolean): OpenAICompatibleProvider => {
      const cfg = studioState.modelSettings;
      return new OpenAICompatibleProvider({
        providerId: cfg.providerId || "openai-compatible",
        modelId: cfg.modelId,
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey || undefined,
        allowRemoteInference: remoteConsentOverride ?? cfg.allowRemoteInference,
        useServerRelay: cfg.useServerRelay,
      });
    },
    [studioState.modelSettings],
  );

  const sendAgentMessage = useCallback(
    async (text: string, useModel: boolean, remoteConsentOverride?: boolean) => {
      if (!engineRef.current) throw new Error("Select or create a local Agent first");
      const engine = engineRef.current;
      const trimmed = text.trim();
      if (!trimmed) return;

      pushChatMessage(engine.agent.agent_id, {
        id: createId("msg"),
        role: "owner",
        content: trimmed,
        timestampMs: Date.now(),
      });

      const step = await engine.observe({
        observation: { type: "OWNER_REQUEST", text: trimmed, urgency: 0.6 },
      });
      await refreshActiveAgentState();

      if (!useModel) {
        pushChatMessage(engine.agent.agent_id, {
          id: createId("msg"),
          role: "agent",
          content: `[Runtime ${step.decision.action_type}] ${step.decision.reason} (attention: ${step.attention.priority}, confidence: ${step.decision.confidence.toFixed(2)})`,
          timestampMs: Date.now(),
          boundary: "LOCAL",
        });
        return;
      }

      const provider = buildModelProvider(remoteConsentOverride);
      const snapshot = await new DeviceMemoryStore(vaultRef.current, engine.agent.agent_id).snapshot();
      const recentEvents = snapshot.events.slice(-10);
      const relevantMemory = snapshot.semantic_summaries.flatMap((s) => s.topics.slice(0, 6));
      const trackedEntity = studioState.trackedEntities.find(
        (e) => e.entity_id === engine.agent.selected_entity_id,
      );
      const ctx: AdaptationContext = {
        ownerRequest: trimmed,
        relevantMemory,
        entityKnowledge: trackedEntity
          ? [
              {
                id: trackedEntity.entity_id,
                text: `Entity ${trackedEntity.name} (${trackedEntity.entity_type}), scope=${trackedEntity.metadata["bots.scope.kind"] ?? "NETWORK"}`,
                source: "ENTITY",
                confidence: 1,
              },
            ]
          : [],
        recentEvents,
        remoteInferenceConsent: remoteConsentOverride ?? studioState.modelSettings.allowRemoteInference,
      };

      const messages = buildAgentMessages(engine.agent, ctx, provider.dataBoundary);
      try {
        const completion = await provider.complete({ model: provider.modelId, messages });
        pushChatMessage(engine.agent.agent_id, {
          id: createId("msg"),
          role: "agent",
          content: completion.content,
          timestampMs: Date.now(),
          boundary: provider.dataBoundary,
          modelUsed: completion.model,
        });
        await engine.recordOutcome(
          { type: "MODEL_RESPONSE", model: completion.model, boundary: provider.dataBoundary },
          0.9,
        );
        await refreshActiveAgentState();
        await appendActivity({
          source: "MODEL",
          category: "MODEL_INFERENCE",
          title: `Model completion (${provider.dataBoundary})`,
          detail: `${engine.agent.display_name} via ${completion.model}`,
          agent_id: engine.agent.agent_id,
          status: "SUCCESS",
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Model inference failed";
        await appendActivity({
          source: "ERROR",
          category: "MODEL_INFERENCE",
          title: "Model inference failed",
          detail: msg,
          agent_id: engine.agent.agent_id,
          status: "FAILED",
        });
        throw error;
      }
    },
    [
      appendActivity,
      buildModelProvider,
      pushChatMessage,
      refreshActiveAgentState,
      studioState.modelSettings.allowRemoteInference,
      studioState.trackedEntities,
    ],
  );

  const recordAgentFeedback = useCallback(
    async (value: string, polarity: FeedbackPolarity) => {
      if (!engineRef.current) throw new Error("Select a local Agent first");
      await engineRef.current.feedback(value, polarity);
      await refreshActiveAgentState();
      await appendActivity({
        source: "LOCAL",
        category: "AGENT_RUNTIME",
        title: `Recorded ${polarity} feedback`,
        detail: value,
        agent_id: engineRef.current.agent.agent_id,
        status: "SUCCESS",
      });
    },
    [appendActivity, refreshActiveAgentState],
  );

  const reflectAgentHistory = useCallback(async () => {
    if (!engineRef.current) throw new Error("Select a local Agent first");
    await engineRef.current.reflect();
    await refreshActiveAgentState();
  }, [refreshActiveAgentState]);

  const advanceAgentLifecycle = useCallback(async () => {
    if (!engineRef.current) throw new Error("Select a local Agent first");
    await engineRef.current.updateLifecycle();
    await refreshActiveAgentState();
  }, [refreshActiveAgentState]);

  const compactAgentMemory = useCallback(async () => {
    if (!engineRef.current) throw new Error("Select a local Agent first");
    await engineRef.current.compactMemory(24);
    await refreshActiveAgentState();
  }, [refreshActiveAgentState]);

  const eraseAgentPrivateMemory = useCallback(async () => {
    if (!engineRef.current) throw new Error("Select a local Agent first");
    await engineRef.current.erasePrivateMemory();
    await refreshActiveAgentState();
    await appendActivity({
      source: "LOCAL",
      category: "AGENT_RUNTIME",
      title: "Erased private Agent memory",
      detail: `Cleared local journal & summaries for ${engineRef.current.agent.display_name}`,
      agent_id: engineRef.current.agent.agent_id,
      status: "SUCCESS",
    });
  }, [appendActivity, refreshActiveAgentState]);

  const rebuildAgentNetworkHistory = useCallback(async () => {
    if (!engineRef.current) throw new Error("Select a local Agent first");
    const client = makeClientForEnv(activeEnv);
    const events = await client.allLedgerEvents(1000);
    setLedgerEvents(events);
    const count = await engineRef.current.rebuildCommittedHistory(events);
    await refreshActiveAgentState();
    return count;
  }, [activeEnv, makeClientForEnv, refreshActiveAgentState]);

  const removeLocalAgentProfile = useCallback(
    async (agentId: string) => {
      requireUnlockedVault();
      const mem = new DeviceMemoryStore(vaultRef.current, agentId);
      const profiles = new DeviceAgentRepository(vaultRef.current);
      const keys = new DeviceAgentKeyRepository(vaultRef.current);
      await mem.removeLocalJournal();
      await profiles.removeLocalProfile(agentId);
      await keys.remove(agentId);
      if (engineRef.current?.agent.agent_id === agentId) {
        engineRef.current = null;
        setActiveAgent(null);
        setActiveAgentSnapshot(null);
      }
      setLocalAgents(await profiles.list());
    },
    [requireUnlockedVault],
  );

  const planAgentActions = useCallback(
    async (objective: string, remoteConsentOverride?: boolean) => {
      if (!engineRef.current) throw new Error("Select or create a local Agent first");
      const engine = engineRef.current;
      const provider = buildModelProvider(remoteConsentOverride);
      const snapshot = await new DeviceMemoryStore(vaultRef.current, engine.agent.agent_id).snapshot();
      const enabledTools = BROWSER_TOOL_CATALOG.map((item) => item.name).filter(
        (name) => !studioState.policyConfig.disabledTools.includes(name),
      );

      const ctx: AdaptationContext = {
        ownerRequest: objective,
        relevantMemory: snapshot.semantic_summaries.flatMap((s) => s.topics.slice(0, 6)),
        entityKnowledge: [],
        recentEvents: snapshot.events.slice(-8),
        remoteInferenceConsent: remoteConsentOverride ?? studioState.modelSettings.allowRemoteInference,
      };

      const plan = await planWithModel(provider, engine.agent, ctx, enabledTools);
      const newlyStaged: StagedActionProposal[] = plan.proposals.map((proposal) => ({
        proposal,
        proposalHash: actionProposalHash(proposal),
      }));
      setStagedProposals((prev) => [...newlyStaged, ...prev]);
      await appendActivity({
        source: "MODEL",
        category: "ACTION_PROPOSAL",
        title: `Planned ${plan.proposals.length} action proposal(s)`,
        detail: plan.summary || objective,
        agent_id: engine.agent.agent_id,
        status: "PENDING",
      });
      return plan;
    },
    [
      appendActivity,
      buildModelProvider,
      studioState.modelSettings.allowRemoteInference,
      studioState.policyConfig.disabledTools,
    ],
  );

  const stageCustomProposal = useCallback(
    (tool: string, resourceScope: string, args: Record<string, JsonValue>, reason: string) => {
      if (!engineRef.current) throw new Error("Select or create a local Agent first");
      const catalogEntry = BROWSER_TOOL_CATALOG.find((item) => item.name === tool);
      const proposal: ActionProposal = {
        proposal_id: createId("prp"),
        agent_id: engineRef.current.agent.agent_id,
        tool,
        resource_scope: resourceScope.trim() || "browser:studio",
        arguments: args,
        risk: catalogEntry?.defaultRisk ?? "MEDIUM",
        reason: reason.trim() || "Operator-staged action proposal",
        confidence: 1,
        expires_at_ms: Date.now() + 120_000,
        estimated_compute_units: 1,
        estimated_storage_bytes: 256,
      };
      setStagedProposals((prev) => [
        { proposal, proposalHash: actionProposalHash(proposal) },
        ...prev,
      ]);
    },
    [],
  );

  const approveStagedProposal = useCallback((proposalId: string) => {
    setStagedProposals((prev) =>
      prev.map((item) => {
        if (item.proposal.proposal_id !== proposalId) return item;
        const hash = actionProposalHash(item.proposal);
        return {
          ...item,
          proposalHash: hash,
          approval: {
            proposal_id: item.proposal.proposal_id,
            proposal_hash: hash,
            approved: true,
            approved_at_ms: Date.now(),
            approver: "OWNER",
          },
        };
      }),
    );
  }, []);

  const rejectStagedProposal = useCallback(
    (proposalId: string) => {
      setStagedProposals((prev) =>
        prev.map((item) => {
          if (item.proposal.proposal_id !== proposalId) return item;
          return {
            ...item,
            approval: {
              proposal_id: item.proposal.proposal_id,
              proposal_hash: item.proposalHash,
              approved: false,
              approved_at_ms: Date.now(),
              approver: "OWNER",
            },
            executionResult: {
              executed: false,
              reason: "Rejected by owner.",
              executedAtMs: Date.now(),
            },
          };
        }),
      );
      void appendActivity({
        source: "DEVICE_TOOL",
        category: "ACTION_EXECUTION",
        title: `Rejected proposal ${proposalId}`,
        detail: "Owner explicitly declined action execution.",
        status: "REJECTED",
      });
    },
    [appendActivity],
  );

  const executeStagedProposal = useCallback(
    async (proposalId: string) => {
      if (!engineRef.current) throw new Error("Select or create a local Agent first");
      const engine = engineRef.current;
      const target = stagedProposals.find((item) => item.proposal.proposal_id === proposalId);
      if (!target) throw new Error("Proposal not found");

      const host = createBrowserToolHost({
        policy: studioState.policyConfig,
        allowNotifications: browserPermissions.allowNotifications,
        allowExternalNetwork: browserPermissions.allowExternalNetwork,
        onDraftNote: async (note) => {
          await engine.recordOutcome({ type: "NOTE_DRAFT", ...note }, 1);
        },
        onReadSummary: async () => {
          const client = makeClientForEnv(activeEnv);
          return (await client.web4Summary()) as JsonValue;
        },
      });

      const ownerId = activeSigner?.public_key_hex ?? engine.agent.person_id;
      const result = await host.execute(
        target.proposal,
        { agentId: engine.agent.agent_id, ownerId },
        target.approval,
      );

      setStagedProposals((prev) =>
        prev.map((item) =>
          item.proposal.proposal_id === proposalId
            ? {
                ...item,
                executionResult: {
                  executed: result.executed,
                  reason: result.decision.reason,
                  output: result.output,
                  error: result.error,
                  executedAtMs: Date.now(),
                },
              }
            : item,
        ),
      );

      await engine.recordOutcome(
        {
          type: "DEVICE_TOOL_OUTCOME",
          proposal_id: target.proposal.proposal_id,
          tool: target.proposal.tool,
          executed: result.executed,
          reason: result.decision.reason,
          ...(result.output !== undefined ? { output: result.output } : {}),
          ...(result.error ? { error: result.error } : {}),
        },
        result.executed ? 1 : 0.4,
      );
      await refreshActiveAgentState();

      await appendActivity({
        source: "DEVICE_TOOL",
        category: "ACTION_EXECUTION",
        title: result.executed
          ? `Executed ${target.proposal.tool}`
          : `Blocked ${target.proposal.tool}`,
        detail: result.error || result.decision.reason,
        agent_id: engine.agent.agent_id,
        status: result.executed ? "SUCCESS" : "FAILED",
        payload: {
          proposal_id: target.proposal.proposal_id,
          effective_risk: result.decision.effectiveRisk,
          output: result.output ?? null,
        },
      });
    },
    [
      activeEnv,
      activeSigner,
      appendActivity,
      browserPermissions,
      makeClientForEnv,
      refreshActiveAgentState,
      stagedProposals,
      studioState.policyConfig,
    ],
  );

  const provisionAgentOnNetwork = useCallback(
    async (input: {
      selectedEntity: EntityManifest;
      personId: string;
      personalEntityId: string;
      participantSigner: NetworkSigner;
      entityControllerSigner: NetworkSigner;
      displayName: string;
      genderPresentation: AgentV2["personality"]["gender_presentation"];
      pronouns: string[];
      biography: string;
      expectedLifespanDays: number;
      requestedRights: Web4Right[];
      allowedEntityActions: string[];
      onStageChange?: (stage: ProvisioningStage, status: "START" | "DONE") => void;
    }) => {
      requireUnlockedVault();
      const client = makeClientForEnv(activeEnv);
      await client.connect();
      const keyRepo = new DeviceAgentKeyRepository(vaultRef.current);

      try {
        const provisioned = await provisionEntityAgentForDevice({
          network: client,
          selectedEntity: input.selectedEntity,
          participant: {
            personId: input.personId.trim(),
            personalEntityId: input.personalEntityId.trim(),
            participantSigner: input.participantSigner,
          },
          entityControllerSigner: input.entityControllerSigner,
          deviceKeyStore: keyRepo,
          profile: {
            displayName: input.displayName.trim(),
            genderPresentation: input.genderPresentation,
            pronouns: input.pronouns,
            biography: input.biography.trim() || "Resident Evechain Agent.",
            expectedLifespanMs: Math.max(1, input.expectedLifespanDays) * 24 * 60 * 60 * 1000,
            requestedRights: input.requestedRights,
            allowedEntityActions: input.allowedEntityActions,
          },
          onStageChange: input.onStageChange,
        });

        const agent = createAgent({
          agentId: provisioned.agentId,
          publicKeyHex: provisioned.publicKeyHex,
          personId: input.personId.trim(),
          personalEntityId: input.personalEntityId.trim(),
          selectedEntityId: provisioned.selectedEntityId,
          displayName: input.displayName.trim(),
          genderPresentation: input.genderPresentation,
          pronouns: input.pronouns,
          biography: input.biography.trim() || undefined,
          expectedLifespanMs: Math.max(1, input.expectedLifespanDays) * 24 * 60 * 60 * 1000,
        });

        const mem = new DeviceMemoryStore(vaultRef.current, provisioned.agentId);
        const profiles = new DeviceAgentRepository(vaultRef.current);
        engineRef.current = await ResidentAgentEngine.create(agent, mem, profiles);

        const nextState: StudioVaultState = {
          ...studioState,
          enrolledAgentIds: {
            ...studioState.enrolledAgentIds,
            [provisioned.agentId]: {
              agentId: provisioned.agentId,
              selectedEntityId: provisioned.selectedEntityId,
              personalEntityId: provisioned.personalEntityId,
              personId: input.personId.trim(),
              assignmentId: provisioned.assignmentId,
              grantIds: provisioned.grantIds,
              publicKeyHex: provisioned.publicKeyHex,
              enrolledAtMs: Date.now(),
            },
          },
        };
        await persistStudioState(nextState);
        await refreshActiveAgentState();
        await appendActivity(
          {
            source: "PROVISIONING",
            category: "AGENT_ASSIGN",
            title: `Enrolled Agent ${input.displayName} on-network`,
            detail: `${provisioned.agentId} · assignment ${provisioned.assignmentId}`,
            entity_id: provisioned.selectedEntityId,
            agent_id: provisioned.agentId,
            actor_pubkey: provisioned.publicKeyHex,
            status: "SUCCESS",
          },
          nextState,
        );
        return provisioned;
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Agent provisioning failed";
        await appendActivity({
          source: "ERROR",
          category: "AGENT_REGISTER",
          title: "Agent provisioning interrupted",
          detail: msg,
          entity_id: input.selectedEntity.entity.entity_id,
          agent_id:
            error instanceof EntityAgentProvisioningError ? error.agentId : undefined,
          status: "FAILED",
        });
        throw error;
      }
    },
    [
      activeEnv,
      appendActivity,
      makeClientForEnv,
      persistStudioState,
      refreshActiveAgentState,
      requireUnlockedVault,
      studioState,
    ],
  );

  const updateModelSettings = useCallback(
    async (patch: Partial<StoredModelSettings>) => {
      const next: StudioVaultState = {
        ...studioState,
        modelSettings: { ...studioState.modelSettings, ...patch },
      };
      await persistStudioState(next);
    },
    [persistStudioState, studioState],
  );

  const testModelConnection = useCallback(async () => {
    try {
      const provider = buildModelProvider();
      const res = await provider.complete({
        model: provider.modelId,
        messages: [
          { role: "system", content: "Reply briefly with OK." },
          { role: "user", content: "Confirm inference connectivity." },
        ],
        max_tokens: 32,
        temperature: 0,
      });
      return { ok: true, message: `Connected (${provider.dataBoundary}): ${res.content.slice(0, 80)}`, model: res.model };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Model connection failed" };
    }
  }, [buildModelProvider]);

  const updatePolicyConfig = useCallback(
    async (patch: Partial<PolicyConfig>) => {
      const next: StudioVaultState = {
        ...studioState,
        policyConfig: { ...studioState.policyConfig, ...patch },
      };
      await persistStudioState(next);
    },
    [persistStudioState, studioState],
  );

  const setBrowserPermissions = useCallback(
    (patch: { allowNotifications?: boolean; allowExternalNetwork?: boolean }) => {
      setBrowserPermissionsState((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const refreshLedgerEvents = useCallback(async () => {
    setLedgerLoading(true);
    setLedgerError(null);
    try {
      const client = makeClientForEnv(activeEnv);
      await client.connect();
      const events = await client.allLedgerEvents(1000);
      setLedgerEvents(events);
    } catch (error) {
      setLedgerError(error instanceof Error ? error.message : "Failed to fetch ledger events");
    } finally {
      setLedgerLoading(false);
    }
  }, [activeEnv, makeClientForEnv]);

  const clearLocalActivity = useCallback(async () => {
    await persistStudioState({ ...studioState, activities: [] });
  }, [persistStudioState, studioState]);

  const value: StudioContextValue = {
    activeSection,
    setActiveSection,
    theme,
    setTheme,

    vaultExists,
    vaultUnlocked,
    vaultPromptOpen,
    setVaultPromptOpen,
    initializeVault,
    unlockVault,
    lockVault,
    exportVaultBackup,
    importVaultBackup,
    eraseVaultCompletely,

    identities: studioState.identities,
    activeIdentity,
    activeSigner,
    generateIdentity,
    importIdentityFromSeed,
    selectIdentity,
    removeIdentity,

    activeEnvId,
    setActiveEnvId,
    environments,
    activeEnv,
    hasServerModelKey,
    updateEnvironmentConfig,
    connectEnvironment,
    web4Summary,
    refreshWeb4Summary,

    trackedEntities: studioState.trackedEntities,
    publicEntities,
    publicEntitiesLoading,
    publicEntitiesError,
    selectedEntityDetail,
    setSelectedEntityDetail,
    createEntityOnNetwork,
    discoverPublicEntities,
    verifyEntityRead,
    addManualTrackedEntity,

    localAgents,
    activeAgent,
    activeAgentSnapshot,
    activeAgentChat: activeAgent ? (agentChats[activeAgent.agent_id] ?? []) : [],
    stagedProposals,
    enrolledAgents: studioState.enrolledAgentIds,
    createLocalAgentProfile,
    resumeLocalAgent,
    addAgentGoal,
    sendAgentMessage,
    recordAgentFeedback,
    reflectAgentHistory,
    advanceAgentLifecycle,
    compactAgentMemory,
    eraseAgentPrivateMemory,
    rebuildAgentNetworkHistory,
    removeLocalAgentProfile,

    planAgentActions,
    stageCustomProposal,
    approveStagedProposal,
    rejectStagedProposal,
    executeStagedProposal,

    provisioningTargetEntity,
    setProvisioningTargetEntity,
    provisionAgentOnNetwork,

    modelSettings: studioState.modelSettings,
    updateModelSettings,
    testModelConnection,
    policyConfig: studioState.policyConfig,
    updatePolicyConfig,
    browserPermissions,
    setBrowserPermissions,

    activities: studioState.activities,
    ledgerEvents,
    ledgerLoading,
    ledgerError,
    refreshLedgerEvents,
    clearLocalActivity,
  };

  return createElement(StudioContext.Provider, { value }, children);
}

export { actionProposalHash, evaluateProposal, hasPrivateLocalContext, verifyLedgerEvent };
