import test from "node:test";
import assert from "node:assert/strict";
import * as ed25519 from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import {
  EvechainApiError,
  EvechainClient,
  SUPPORTED_PROTOCOL_VERSION,
  blake3Hex,
  buildEntityBotMetadata,
  canonicalJsonBytes,
  createEd25519Keypair,
  signerFromPrivateHex,
} from "@evechain/bots-sdk";
import { verifyLedgerEvent } from "../src/lib/bots/canonical.ts";
import { DeviceToolHost } from "../src/lib/bots/device-host.ts";
import {
  OpenAICompatibleProvider,
  buildAgentMessages,
  parseActionPlan,
} from "../src/lib/bots/models.ts";
import {
  DEFAULT_POLICY_CONFIG,
  ResidentAgentEngine,
  actionProposalHash,
  addGoal,
  agentStep,
  createAgent,
  evaluateProposal,
  validateAgentEvent,
} from "../src/lib/bots/runtime.ts";
import { EvechainStudioClient } from "../src/lib/evechain/client.ts";
import { EntityDirectory } from "../src/lib/evechain/directory.ts";
import { DurableNonceProvider, type NonceStoreBackend } from "../src/lib/evechain/nonce-store.ts";
import {
  EntityAgentProvisioningError,
  provisionEntityAgentForDevice,
} from "../src/lib/evechain/onboarding.ts";
import {
  containsSecretKeyMaterial,
  validateEvechainRelayTarget,
  validateModelRelayBaseUrl,
} from "../src/lib/security/relay-validation.ts";
import { MemoryJsonVault } from "../src/lib/storage/indexeddb-vault.ts";
import {
  DeviceAgentKeyRepository,
  DeviceAgentRepository,
  DeviceMemoryStore,
} from "../src/lib/storage/repositories.ts";
import type {
  ActionProposal,
  DeviceCapabilities,
  EntityRecord,
  LedgerEvent,
  LedgerEventPage,
} from "../src/types/evechain.ts";

ed25519.hashes.sha512Async = async (msg) => Uint8Array.from(sha512(msg));

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function makeSignedLedgerEvent(
  sequence: number,
  operation: string,
  entityKind: string,
  entityId: string,
  payload: Record<string, unknown>,
  networkId = "eve-sandbox-1",
  actorPubkey = "aa".repeat(32),
): LedgerEvent {
  const payloadHash = blake3Hex(canonicalJsonBytes(payload));
  const base = {
    after_hash: "11".repeat(32),
    actor_pubkey: actorPubkey,
    before_hash: "00".repeat(32),
    entity_id: entityId,
    entity_kind: entityKind,
    event_id: `${entityKind}::${entityId}::${operation}::1::${sequence}`,
    logical_clock: sequence,
    network_id: networkId,
    operation,
    parent_hashes: [],
    payload_hash: payloadHash,
    sequence,
    timestamp_ms: 1_700_000_000_000 + sequence,
  };
  const eventHash = blake3Hex(canonicalJsonBytes(base));
  return {
    ...base,
    payload: payload as LedgerEvent["payload"],
    event_hash: eventHash,
  };
}

test("SDK exports, protocol constant, and Ed25519 key restoration work", async () => {
  assert.equal(SUPPORTED_PROTOCOL_VERSION, "vector-network/2.0.0");
  const kp = await createEd25519Keypair();
  assert.match(kp.public_key_hex, /^[0-9a-f]{64}$/);
  assert.match(kp.private_key_hex, /^[0-9a-f]{64}$/);
  const restored = await signerFromPrivateHex(kp.private_key_hex);
  assert.equal(restored.public_key_hex, kp.public_key_hex);
});

test("Entity metadata helper defaults to PRIVATE and validates SPACE/REGION rules", () => {
  const meta = buildEntityBotMetadata({
    provider: "openai-compatible",
    modelId: "llama3.2",
  });
  assert.equal(meta["bots.directory_visibility"], "PRIVATE");
  assert.equal(meta["bots.scope.kind"], "NETWORK");
  assert.equal(meta["bots.schema"], "1");

  assert.throws(
    () =>
      buildEntityBotMetadata({
        provider: "openai-compatible",
        modelId: "llama3.2",
        scope: "SPACE",
      }),
    /SPACE scope requires spaceId/,
  );
  assert.throws(
    () =>
      buildEntityBotMetadata({
        provider: "openai-compatible",
        modelId: "llama3.2",
        scope: "REGION",
      }),
    /REGION scope requires regionId/,
  );
});

test("Network identity verification and protocol compatibility fail closed", async () => {
  const badVersionClient = new EvechainClient({
    baseUrl: "https://sandbox.evechain.test",
    fetcher: async () =>
      new Response(
        JSON.stringify({
          network_id: "eve-sandbox-1",
          protocol_version: "vector-network/1.0.0",
          web4_enabled: true,
        }),
        { status: 200 },
      ),
  });
  await assert.rejects(() => badVersionClient.connect(), /Unsupported Evechain protocol version/);

  const wrongNetClient = new EvechainClient({
    baseUrl: "https://sandbox.evechain.test",
    expectedNetworkId: "eve-beta-1",
    fetcher: async () =>
      new Response(
        JSON.stringify({
          network_id: "eve-sandbox-1",
          protocol_version: SUPPORTED_PROTOCOL_VERSION,
          web4_enabled: true,
        }),
        { status: 200 },
      ),
  });
  await assert.rejects(() => wrongNetClient.connect(), /Connected network ID differs/);
});

test("CreateEntity submits real Ed25519 signature verifiable over canonical signing bytes", async () => {
  const signer = await createEd25519Keypair();
  let capturedBody: Record<string, unknown> | null = null;

  const client = new EvechainClient({
    baseUrl: "https://sandbox.evechain.test",
    expectedNetworkId: "eve-sandbox-1",
    fetcher: async (url, init) => {
      const target = String(url);
      if (target.endsWith("/v1/network/info")) {
        return new Response(
          JSON.stringify({
            network_id: "eve-sandbox-1",
            protocol_version: SUPPORTED_PROTOCOL_VERSION,
            web4_enabled: true,
            height: 42,
          }),
          { status: 200 },
        );
      }
      if (target.endsWith("/v1/transactions")) {
        capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({ accepted: true, entity_id: "ent_test_org", sequence: 43 }),
          { status: 200 },
        );
      }
      return new Response("Not found", { status: 404 });
    },
  });

  const res = await client.createEntity({
    entityId: "ent_test_org",
    name: "Test Org",
    entityType: "ORGANIZATION",
    signer,
    metadata: buildEntityBotMetadata({
      provider: "openai-compatible",
      modelId: "llama3.2",
      directoryVisibility: "PRIVATE",
      scope: "NETWORK",
    }),
  });

  assert.equal(res.accepted, true);
  if (!capturedBody) {
    assert.fail("Expected transaction payload to be captured");
  }
  const txBody: Record<string, unknown> = capturedBody;

  const payloadHash = blake3Hex(canonicalJsonBytes(txBody.operation));
  const signingBytes = canonicalJsonBytes({
    actor_pubkey: txBody.actor_pubkey,
    network_id: txBody.network_id,
    nonce: txBody.nonce,
    payload_hash: payloadHash,
    request_id: txBody.request_id,
    timestamp_ms: txBody.timestamp_ms,
  });

  const valid = await ed25519.verifyAsync(
    hexToBytes(String(txBody.signature)),
    signingBytes,
    hexToBytes(signer.public_key_hex),
  );
  assert.equal(valid, true);
});

test("DurableNonceProvider serializes concurrent reservations and persists across instances", async () => {
  const backing = new Map<string, number>();
  const backend: NonceStoreBackend = {
    async getNextNonce(key) {
      return backing.get(key) ?? null;
    },
    async setNextNonce(key, val) {
      backing.set(key, val);
    },
  };

  const kp = await createEd25519Keypair();
  const provider1 = new DurableNonceProvider(backend);
  const nonces = await Promise.all([
    provider1.reserve("eve-sandbox-1", kp.public_key_hex),
    provider1.reserve("eve-sandbox-1", kp.public_key_hex),
    provider1.reserve("eve-sandbox-1", kp.public_key_hex),
  ]);
  assert.deepEqual(nonces, [1, 2, 3]);

  const provider2 = new DurableNonceProvider(backend);
  assert.equal(await provider2.reserve("eve-sandbox-1", kp.public_key_hex), 4);
});

test("Failed and duplicate submissions surface EvechainApiError without faking success", async () => {
  const kp = await createEd25519Keypair();
  let count = 0;
  const client = new EvechainClient({
    baseUrl: "https://sandbox.evechain.test",
    expectedNetworkId: "eve-sandbox-1",
    fetcher: async (url) => {
      if (String(url).endsWith("/v1/network/info")) {
        return new Response(
          JSON.stringify({
            network_id: "eve-sandbox-1",
            protocol_version: SUPPORTED_PROTOCOL_VERSION,
            web4_enabled: true,
          }),
          { status: 200 },
        );
      }
      count += 1;
      if (count === 1) {
        return new Response(JSON.stringify({ accepted: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ code: "DUPLICATE_NONCE", message: "Nonce already consumed" }),
        { status: 409 },
      );
    },
  });

  await client.createEntity({ name: "First", entityType: "PROJECT", signer: kp });
  await assert.rejects(
    () => client.createEntity({ name: "Duplicate", entityType: "PROJECT", signer: kp }),
    (err: unknown) => err instanceof EvechainApiError && err.status === 409 && err.code === "DUPLICATE_NONCE",
  );
});

test("EntityDirectory reconstructs paginated ledger events and rejects tampered hashes", async () => {
  const pubEntity: EntityRecord = {
    entity_id: "ent_public_1",
    entity_type: "ORGANIZATION",
    name: "Public Studio Org",
    creator: { kind: "PERSON", id: "per_1" },
    owner: { kind: "PERSON", id: "per_1" },
    controller: { kind: "PERSON", id: "per_1" },
    parent_entity_id: null,
    status: "ACTIVE",
    metadata: buildEntityBotMetadata({
      provider: "openai-compatible",
      modelId: "llama3.2",
      directoryVisibility: "PUBLIC",
      scope: "NETWORK",
    }),
    created_at_ms: 1_700_000_000_000,
    updated_at_ms: 1_700_000_000_000,
    version: 1,
  };
  const privEntity: EntityRecord = {
    ...pubEntity,
    entity_id: "ent_private_1",
    name: "Private Org",
    metadata: buildEntityBotMetadata({
      provider: "openai-compatible",
      modelId: "llama3.2",
      directoryVisibility: "PRIVATE",
      scope: "NETWORK",
    }),
  };

  const ev1 = makeSignedLedgerEvent(1, "WEB4_ENTITY_CREATE", "entity", "ent_public_1", { entity: pubEntity });
  const ev2 = makeSignedLedgerEvent(2, "WEB4_ENTITY_CREATE", "entity", "ent_private_1", { entity: privEntity });
  assert.equal(verifyLedgerEvent(ev1), true);

  const client = new EvechainStudioClient({
    baseUrl: "https://sandbox.evechain.test",
    expectedNetworkId: "eve-sandbox-1",
    fetcher: async (url) => {
      const u = String(url);
      if (u.endsWith("/v1/network/info")) {
        return new Response(
          JSON.stringify({
            network_id: "eve-sandbox-1",
            protocol_version: SUPPORTED_PROTOCOL_VERSION,
            web4_enabled: true,
          }),
          { status: 200 },
        );
      }
      if (u.includes("offset=0")) {
        const page: LedgerEventPage = {
          network_id: "eve-sandbox-1",
          height: 2,
          count: 1,
          total: 2,
          offset: 0,
          limit: 1000,
          has_more: true,
          next_offset: 1,
          event_history_root: "root1",
          events: [ev1],
        };
        return new Response(JSON.stringify(page), { status: 200 });
      }
      const page2: LedgerEventPage = {
        network_id: "eve-sandbox-1",
        height: 2,
        count: 1,
        total: 2,
        offset: 1,
        limit: 1000,
        has_more: false,
        next_offset: null,
        event_history_root: "root2",
        events: [ev2],
      };
      return new Response(JSON.stringify(page2), { status: 200 });
    },
  });

  const directory = new EntityDirectory(client);
  const { manifests } = await directory.listPublicEntities();
  assert.equal(manifests.length, 1);
  assert.equal(manifests[0]!.entity.entity_id, "ent_public_1");

  // Tampered event hash must be rejected
  const tamperedClient = new EvechainStudioClient({
    baseUrl: "https://sandbox.evechain.test",
    expectedNetworkId: "eve-sandbox-1",
    fetcher: async (url) => {
      if (String(url).endsWith("/v1/network/info")) {
        return new Response(
          JSON.stringify({
            network_id: "eve-sandbox-1",
            protocol_version: SUPPORTED_PROTOCOL_VERSION,
            web4_enabled: true,
          }),
          { status: 200 },
        );
      }
      const tampered = { ...ev1, event_hash: "ff".repeat(32) };
      return new Response(
        JSON.stringify({
          network_id: "eve-sandbox-1",
          height: 1,
          count: 1,
          total: 1,
          offset: 0,
          limit: 1000,
          has_more: false,
          next_offset: null,
          event_history_root: "root",
          events: [tampered],
        }),
        { status: 200 },
      );
    },
  });
  await assert.rejects(() => tamperedClient.allLedgerEvents(1000), /invalid event or payload hash/);
});

test("Agent creation, resumption, memory persistence, erasure, and network history rebuild", async () => {
  const vault = new MemoryJsonVault();
  const kp = await createEd25519Keypair();
  const agent = createAgent({
    agentId: "agt_studio_test",
    publicKeyHex: kp.public_key_hex,
    personId: "per_1",
    personalEntityId: "ent_personal_1",
    selectedEntityId: "ent_public_1",
    displayName: "Mira",
    expectedLifespanMs: 86_400_000,
    nowMs: 1_000,
  });
  addGoal(agent, "Verify Entity metadata", 0.8, 1_001);

  const memory = new DeviceMemoryStore(vault, agent.agent_id);
  const profiles = new DeviceAgentRepository(vault);
  const engine = await ResidentAgentEngine.create(agent, memory, profiles);
  const step = await engine.observe({ observation: { text: "Check Sandbox", urgency: 0.5 }, nowMs: 1_002 });
  assert.ok(step.events.every(validateAgentEvent));

  const resumed = await ResidentAgentEngine.resume(agent.agent_id, memory, profiles);
  assert.equal(resumed.agent.event_sequence, 5);

  await resumed.erasePrivateMemory();
  assert.equal((await memory.snapshot()).events.length, 0);

  const netEv = makeSignedLedgerEvent(
    5,
    "WEB4_AGENT_REGISTER",
    "agent",
    agent.agent_id,
    { agent: { agent_id: agent.agent_id } },
    "eve-sandbox-1",
    kp.public_key_hex,
  );
  const restoredCount = await resumed.rebuildCommittedHistory([netEv]);
  assert.equal(restoredCount, 1);
  assert.equal((await memory.snapshot()).events[0]?.kind, "NETWORK_EVENT_REFERENCE");
});

test("Remote inference consent, model provider failure, and malformed action plans fail closed", async () => {
  assert.throws(
    () =>
      new OpenAICompatibleProvider({
        providerId: "openai-compatible",
        modelId: "gpt-4o-mini",
        baseUrl: "https://api.openai.com/v1",
        allowRemoteInference: false,
      }),
    /Remote inference is disabled/,
  );

  const kp = await createEd25519Keypair();
  const agent = createAgent({
    agentId: "agt_consent_test",
    publicKeyHex: kp.public_key_hex,
    personId: "per_1",
    personalEntityId: "ent_p_1",
    selectedEntityId: "ent_s_1",
    displayName: "Sora",
    expectedLifespanMs: 10_000,
  });

  assert.throws(
    () =>
      buildAgentMessages(
        agent,
        {
          ownerRequest: "Hello",
          relevantMemory: ["private memory"],
          entityKnowledge: [],
          recentEvents: [],
          remoteInferenceConsent: false,
        },
        "REMOTE",
      ),
    /without explicit consent/,
  );

  const failingProvider = new OpenAICompatibleProvider({
    providerId: "openai-compatible",
    modelId: "llama3.2",
    baseUrl: "http://localhost:11434/v1",
    allowRemoteInference: false,
    fetcher: async () => new Response(JSON.stringify({ error: "Model unavailable" }), { status: 503 }),
  });
  await assert.rejects(
    () => failingProvider.complete({ model: "llama3.2", messages: [{ role: "user", content: "hi" }] }),
    /Provider HTTP 503/,
  );

  assert.throws(
    () => parseActionPlan("not json", agent.agent_id, ["notes.draft"]),
    SyntaxError,
  );
  assert.throws(
    () =>
      parseActionPlan(
        JSON.stringify({
          summary: "bad",
          proposals: [
            {
              tool: "shell.exec",
              resource_scope: "host",
              arguments: {},
              risk: "LOW",
              reason: "escape",
              confidence: 0.9,
            },
          ],
        }),
        agent.agent_id,
        ["notes.draft"],
      ),
    /not enabled by this device/,
  );
});

test("Proposal approval binds to exact hash, tampering invalidates, and unauthorized tools are denied", async () => {
  const now = Date.now();
  const capabilities: DeviceCapabilities = {
    tools: new Set(["notes.draft", "external.message.send"]),
    max_compute_units: 100,
    max_storage_bytes: 10_000,
    allow_background: false,
    allow_microphone: false,
    allow_notifications: false,
    allow_outbound_calls: true,
    allow_external_network: false,
  };

  const proposal: ActionProposal = {
    proposal_id: "prp_1",
    agent_id: "agt_1",
    tool: "external.message.send",
    resource_scope: "chat:1",
    arguments: { message: "Hello" },
    risk: "LOW", // Model-supplied label must be overridden to CRITICAL
    reason: "Send message",
    confidence: 0.9,
    expires_at_ms: now + 60_000,
  };

  const hash = actionProposalHash(proposal);
  const decisionUnapproved = evaluateProposal(proposal, capabilities, DEFAULT_POLICY_CONFIG, undefined, now);
  assert.equal(decisionUnapproved.allowed, false);
  assert.equal(decisionUnapproved.effectiveRisk, "CRITICAL");

  const validApproval = {
    proposal_id: "prp_1",
    proposal_hash: hash,
    approved: true,
    approved_at_ms: now,
    approver: "OWNER" as const,
  };
  assert.equal(
    evaluateProposal(proposal, capabilities, DEFAULT_POLICY_CONFIG, validApproval, now).allowed,
    true,
  );

  // Tamper with arguments after approval
  const tamperedProposal = { ...proposal, arguments: { message: "Send funds" } };
  assert.equal(
    evaluateProposal(tamperedProposal, capabilities, DEFAULT_POLICY_CONFIG, validApproval, now).allowed,
    false,
  );

  // Unauthorized / unregistered tool in DeviceToolHost
  const host = new DeviceToolHost(capabilities, DEFAULT_POLICY_CONFIG);
  host.register("notes.draft", () => ({ ok: true }));
  const unregResult = await host.execute(
    proposal,
    { agentId: "agt_1", ownerId: "owner_1" },
    validApproval,
    now,
  );
  assert.equal(unregResult.executed, false);
});

test("Entity provisioning preserves key and reports failedStage on partial failure", async () => {
  const vault = new MemoryJsonVault();
  const keyRepo = new DeviceAgentKeyRepository(vault);
  const controllerSigner = await createEd25519Keypair();
  const participantSigner = await createEd25519Keypair();

  let txCount = 0;
  const network = new EvechainStudioClient({
    baseUrl: "https://sandbox.evechain.test",
    expectedNetworkId: "eve-sandbox-1",
    fetcher: async (url) => {
      if (String(url).endsWith("/v1/network/info")) {
        return new Response(
          JSON.stringify({
            network_id: "eve-sandbox-1",
            protocol_version: SUPPORTED_PROTOCOL_VERSION,
            web4_enabled: true,
          }),
          { status: 200 },
        );
      }
      txCount += 1;
      // RegisterAgent succeeds (1), EnrollAgentKey fails (2)
      if (txCount === 1) {
        return new Response(JSON.stringify({ accepted: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: "Controller key mismatch" }), { status: 403 });
    },
  });

  const manifest = {
    schema: 1 as const,
    directory_visibility: "PUBLIC" as const,
    scope: { kind: "NETWORK" as const, ghost: false },
    model: { provider: "openai-compatible", model_id: "llama3.2" },
    policy_profile: "default-v1",
    entity: {
      entity_id: "ent_target",
      entity_type: "ORGANIZATION" as const,
      name: "Target Entity",
      creator: { kind: "PERSON" as const, id: "per_ctrl" },
      owner: { kind: "PERSON" as const, id: "per_ctrl" },
      controller: { kind: "PERSON" as const, id: "per_ctrl" },
      parent_entity_id: null,
      status: "ACTIVE" as const,
      metadata: {},
      created_at_ms: 1,
      updated_at_ms: 1,
      version: 1,
    },
  };

  let caught: unknown;
  try {
    await provisionEntityAgentForDevice({
      network,
      selectedEntity: manifest,
      participant: {
        personId: "per_part",
        personalEntityId: "ent_part",
        participantSigner,
      },
      entityControllerSigner: controllerSigner,
      deviceKeyStore: keyRepo,
      profile: {
        displayName: "Mira",
        genderPresentation: "FEMININE",
        pronouns: ["she", "her"],
        biography: "Test",
        expectedLifespanMs: 100_000,
        requestedRights: ["READ"],
      },
    });
  } catch (err) {
    caught = err;
  }

  assert.ok(caught instanceof EntityAgentProvisioningError);
  assert.equal(caught.failedStage, "ENROLL_AGENT_KEY");
  const persisted = await keyRepo.load(caught.agentId);
  assert.ok(persisted);
});

test("Relay validation blocks SSRF, unauthorized paths, and private key egress", () => {
  assert.equal(
    validateEvechainRelayTarget("http://169.254.169.254/latest/meta-data", "GET").valid,
    false,
  );
  assert.equal(
    validateEvechainRelayTarget("https://sandbox.evechain.test/v1/admin/secret", "GET").valid,
    false,
  );
  assert.equal(
    validateEvechainRelayTarget("https://sandbox.evechain.test/v1/network/info", "GET").valid,
    true,
  );
  assert.equal(
    validateModelRelayBaseUrl("https://api.openai.com/v1", false).valid,
    false,
  );
  assert.equal(
    validateModelRelayBaseUrl("http://localhost:11434/v1", false).valid,
    true,
  );
  assert.equal(containsSecretKeyMaterial({ nested: { private_key_hex: "00".repeat(32) } }), true);
  assert.equal(containsSecretKeyMaterial({ actor_pubkey: "aa".repeat(32) }), false);
});
