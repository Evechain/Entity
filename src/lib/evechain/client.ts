import {
  EvechainApiError,
  EvechainClient as SdkEvechainClient,
  SUPPORTED_PROTOCOL_VERSION,
  buildEntityBotMetadata,
  createEd25519Keypair,
  signerFromPrivateHex,
  type CreateEntityInput,
  type Ed25519Keypair,
  type JsonObject,
  type NetworkInfo,
  type NetworkSigner,
  type NonceProvider,
} from "@evechain/bots-sdk";
import { canonicalJsonBytes, verifyLedgerEvent } from "../bots/canonical";
import type { CapabilityGrant, LedgerEvent, LedgerEventPage, PrincipalRef } from "../../types/evechain";

export {
  EvechainApiError,
  SUPPORTED_PROTOCOL_VERSION,
  buildEntityBotMetadata,
  createEd25519Keypair,
  signerFromPrivateHex,
  type Ed25519Keypair,
};

export function createRelayFetcher(relayEndpoint = "/api/evechain/relay"): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const targetUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let payload: unknown = undefined;
    if (typeof init?.body === "string" && init.body.length > 0) {
      payload = JSON.parse(init.body);
    }

    const relayRes = await fetch(relayEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetUrl, method, body: payload }),
      signal: init?.signal,
    });
    return relayRes;
  };
}

export function agentEnrollmentBytes(
  networkId: string,
  agentId: string,
  publicKeyHex: string,
  keyVersion: number,
  nonce: string,
): Uint8Array {
  return canonicalJsonBytes({
    agent_id: agentId,
    domain: "vnetwork/agent-key-enrollment/v1",
    key_version: keyVersion,
    network_id: networkId,
    pop_nonce: nonce,
    public_key_hex: publicKeyHex,
  });
}

/**
 * Full Web4 Evechain network client backed by @evechain/bots-sdk.
 * Delegates Ed25519 transaction signing, network compatibility checks, and
 * CreateEntity to the published SDK while exposing the Evechain/bots workspace
 * ledger, signed read, and Agent lifecycle operations.
 */
export class EvechainStudioClient {
  readonly sdk: SdkEvechainClient;
  readonly baseUrl: string;
  readonly expectedNetworkId?: string;
  private readonly fetcher: typeof fetch;

  constructor(options: {
    baseUrl: string;
    expectedNetworkId?: string;
    fetcher?: typeof fetch;
    nonceProvider?: NonceProvider;
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.expectedNetworkId = options.expectedNetworkId;
    this.fetcher = options.fetcher ?? fetch;
    this.sdk = new SdkEvechainClient({
      baseUrl: this.baseUrl,
      expectedNetworkId: options.expectedNetworkId,
      fetcher: this.fetcher,
      nonceProvider: options.nonceProvider,
    });
  }

  private async request<T>(route: string, init?: RequestInit): Promise<T> {
    const response = await this.fetcher(this.baseUrl + route, {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    });
    const raw = await response.text();
    let body: unknown = null;
    if (raw) {
      try {
        body = JSON.parse(raw) as unknown;
      } catch {
        body = { message: raw };
      }
    }
    if (!response.ok) {
      const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
      throw new EvechainApiError(
        typeof record.message === "string" ? record.message : "Evechain API request failed",
        response.status,
        typeof record.code === "string" ? record.code : undefined,
        body,
      );
    }
    return body as T;
  }

  connect(): Promise<NetworkInfo> {
    return this.sdk.connect();
  }

  networkInfo(): Promise<NetworkInfo> {
    return this.sdk.networkInfo();
  }

  web4Summary(): Promise<JsonObject> {
    return this.sdk.web4Summary();
  }

  submitOperation(operation: { op: string; payload: JsonObject }, signer: NetworkSigner): Promise<JsonObject> {
    return this.sdk.submitOperation(operation, signer);
  }

  createEntity(input: CreateEntityInput): Promise<JsonObject> {
    return this.sdk.createEntity(input);
  }

  registerAgent(
    agentId: string,
    controller: PrincipalRef,
    metadata: Record<string, string>,
    signer: NetworkSigner,
  ): Promise<JsonObject> {
    return this.sdk.submitOperation(
      { op: "RegisterAgent", payload: { agent_id: agentId, controller, metadata } },
      signer,
    );
  }

  enrollAgentKey(
    agentId: string,
    publicKeyHex: string,
    popNonce: string,
    popSignature: string,
    signer: NetworkSigner,
  ): Promise<JsonObject> {
    return this.sdk.submitOperation(
      {
        op: "EnrollAgentKey",
        payload: {
          agent_id: agentId,
          public_key_hex: publicKeyHex,
          pop_nonce: popNonce,
          pop_signature: popSignature,
        },
      },
      signer,
    );
  }

  grantCapability(grant: CapabilityGrant, signer: NetworkSigner): Promise<JsonObject> {
    const order: Record<CapabilityGrant["rights"][number], number> = {
      READ: 0,
      WRITE: 1,
      OWN: 2,
      ACT: 3,
    };
    const normalized: CapabilityGrant = {
      ...grant,
      rights: [...new Set(grant.rights)].sort((a, b) => order[a] - order[b]),
      constraints: {
        ...grant.constraints,
        allowed_operations: [...new Set(grant.constraints.allowed_operations)].sort(),
      },
    };
    return this.sdk.submitOperation({ op: "GrantCapability", payload: { grant: normalized } }, signer);
  }

  assignAgent(
    assignmentId: string,
    entityId: string,
    agentId: string,
    grantIds: string[],
    signer: NetworkSigner,
    expiresAtMs: number | null = null,
  ): Promise<JsonObject> {
    return this.sdk.submitOperation(
      {
        op: "AssignAgent",
        payload: {
          assignment_id: assignmentId,
          entity_id: entityId,
          agent_id: agentId,
          capability_grant_ids: [...new Set(grantIds)].sort(),
          expires_at_ms: expiresAtMs,
        },
      },
      signer,
    );
  }

  async ledgerEventsPage(limit = 500, offset = 0): Promise<LedgerEventPage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      throw new RangeError("Ledger page size must be between 1 and 1000");
    }
    if (!Number.isInteger(offset) || offset < 0) {
      throw new RangeError("Ledger offset must be non-negative");
    }
    return this.request<LedgerEventPage>(`/v1/ledger/events?limit=${limit}&offset=${offset}`);
  }

  async allLedgerEvents(pageSize = 1000, maxEvents = 100_000): Promise<LedgerEvent[]> {
    if (!Number.isSafeInteger(maxEvents) || maxEvents < 0) {
      throw new RangeError("maxEvents must be a non-negative safe integer");
    }
    const info = await this.networkInfo();
    const events: LedgerEvent[] = [];
    let offset = 0;
    for (;;) {
      const page = await this.ledgerEventsPage(pageSize, offset);
      if (page.network_id !== info.network_id) {
        throw new Error("Core returned a ledger page for a different network");
      }
      if (
        !Array.isArray(page.events) ||
        !Number.isSafeInteger(page.offset) ||
        page.offset !== offset ||
        page.limit !== pageSize ||
        !Number.isSafeInteger(page.total) ||
        page.total < 0 ||
        !Number.isSafeInteger(page.count) ||
        page.count !== page.events.length ||
        page.events.length > pageSize
      ) {
        throw new Error("Core returned inconsistent ledger pagination metadata");
      }
      if (page.events.some((event) => event.network_id !== info.network_id)) {
        throw new Error("Core returned an event belonging to a different network");
      }
      if (events.length + page.events.length > maxEvents) {
        throw new Error("Ledger scan exceeded configured maxEvents safety limit");
      }
      events.push(...page.events);
      if (page.has_more !== (page.next_offset !== null)) {
        throw new Error("Core returned inconsistent ledger continuation metadata");
      }
      if (!page.has_more) break;
      if (
        !Number.isSafeInteger(page.next_offset) ||
        page.next_offset === null ||
        page.next_offset <= offset ||
        page.next_offset !== offset + page.count
      ) {
        throw new Error("Core returned a non-advancing or inconsistent pagination cursor");
      }
      offset = page.next_offset;
    }
    events.sort((a, b) => a.sequence - b.sequence);
    for (const event of events) {
      if (!verifyLedgerEvent(event)) {
        throw new Error("Core returned a ledger event with an invalid event or payload hash");
      }
    }
    return events;
  }

  private async signedWeb4Read(
    resourceEntityId: string,
    signer: NetworkSigner,
  ): Promise<{
    network_id: string;
    actor_pubkey: string;
    timestamp_ms: number;
    signature: string;
  }> {
    const info = await this.networkInfo();
    const timestamp = Date.now();
    const actor = signer.public_key_hex.trim().toLowerCase();
    const scope = { resource_kind: "ENTITY", resource_id: resourceEntityId };
    const signingBytes = canonicalJsonBytes({
      actor_pubkey: actor,
      domain: "vnetwork/web4/read/v1",
      network_id: info.network_id,
      resource_scope: scope,
      timestamp_ms: timestamp,
    });
    return {
      network_id: info.network_id,
      actor_pubkey: actor,
      timestamp_ms: timestamp,
      signature: await signer.sign(signingBytes),
    };
  }

  async readEntity(entityId: string, signer: NetworkSigner): Promise<Record<string, unknown>> {
    const authorization = await this.signedWeb4Read(entityId, signer);
    return this.request<Record<string, unknown>>(
      `/v1/web4/read/entities/${encodeURIComponent(entityId)}`,
      {
        method: "POST",
        body: JSON.stringify(authorization),
      },
    );
  }

  async readPerson(
    personId: string,
    personalEntityId: string,
    signer: NetworkSigner,
  ): Promise<Record<string, unknown>> {
    const authorization = await this.signedWeb4Read(personalEntityId, signer);
    return this.request<Record<string, unknown>>(
      `/v1/web4/read/persons/${encodeURIComponent(personId)}`,
      {
        method: "POST",
        body: JSON.stringify(authorization),
      },
    );
  }
}
