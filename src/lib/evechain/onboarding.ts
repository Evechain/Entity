import { createEd25519Keypair, type Ed25519Keypair } from "@evechain/bots-sdk";
import { createId } from "../bots/canonical";
import type {
  AgentPersonality,
  CapabilityGrant,
  EntityManifest,
  NetworkSigner,
  PrincipalRef,
  Web4Right,
} from "../../types/evechain";
import { agentEnrollmentBytes, EvechainStudioClient } from "./client";

export interface DeviceAgentKeyStore {
  persist(agentId: string, record: { public_key_hex: string; private_key_hex: string }): Promise<void>;
}

export interface EntityAgentProfile {
  displayName: string;
  genderPresentation: AgentPersonality["gender_presentation"];
  pronouns: string[];
  biography: string;
  expectedLifespanMs: number;
  requestedRights: Web4Right[];
  allowedEntityActions?: string[];
  walletId?: string;
}

export interface ParticipantBinding {
  personId: string;
  personalEntityId: string;
  participantSigner: NetworkSigner;
}

export interface ProvisionedDeviceAgent {
  agentId: string;
  publicKeyHex: string;
  assignmentId: string;
  grantIds: string[];
  selectedEntityId: string;
  personalEntityId: string;
  walletId?: string;
  keyCustody: "DEVICE_ONLY";
}

export type ProvisioningStage =
  | "PERSIST_DEVICE_KEY"
  | "REGISTER_AGENT"
  | "ENROLL_AGENT_KEY"
  | "GRANT_CAPABILITY"
  | "ASSIGN_AGENT";

export class EntityAgentProvisioningError extends Error {
  constructor(
    readonly agentId: string,
    readonly failedStage: ProvisioningStage,
    readonly originalError: unknown,
    readonly completedStages: ProvisioningStage[] = [],
  ) {
    super(
      `Provisioning failed at ${failedStage} for ${agentId}: ${
        originalError instanceof Error ? originalError.message : String(originalError)
      }`,
    );
    this.name = "EntityAgentProvisioningError";
  }
}

export async function provisionEntityAgentForDevice(input: {
  network: EvechainStudioClient;
  selectedEntity: EntityManifest;
  participant: ParticipantBinding;
  entityControllerSigner: NetworkSigner;
  profile: EntityAgentProfile;
  deviceKeyStore: DeviceAgentKeyStore;
  deviceKey?: Ed25519Keypair;
  onStageChange?: (stage: ProvisioningStage, status: "START" | "DONE") => void;
}): Promise<ProvisionedDeviceAgent> {
  const { network, selectedEntity, participant, profile } = input;
  if (selectedEntity.entity.status !== "ACTIVE") {
    throw new Error("Cannot join a suspended or revoked Entity");
  }
  if (!profile.displayName.trim()) {
    throw new Error("Agent display name is required");
  }
  if (!Number.isFinite(profile.expectedLifespanMs) || profile.expectedLifespanMs <= 0) {
    throw new RangeError("Agent lifespan must be positive");
  }
  const rights = [...new Set(profile.requestedRights)];
  if (rights.length === 0) {
    throw new Error("Participant must explicitly select at least one capability");
  }

  const deviceKey = input.deviceKey ?? (await createEd25519Keypair());
  const agentId = createId("agt");
  const createdAt = Date.now();
  let stage: ProvisioningStage = "PERSIST_DEVICE_KEY";
  const completedStages: ProvisioningStage[] = [];

  try {
    input.onStageChange?.(stage, "START");
    await input.deviceKeyStore.persist(agentId, {
      public_key_hex: deviceKey.public_key_hex,
      private_key_hex: deviceKey.private_key_hex,
    });
    completedStages.push(stage);
    input.onStageChange?.(stage, "DONE");

    const controller: PrincipalRef = { kind: "ENTITY", id: selectedEntity.entity.entity_id };
    stage = "REGISTER_AGENT";
    input.onStageChange?.(stage, "START");
    await network.registerAgent(
      agentId,
      controller,
      {
        "bots.runtime": "agent-v2",
        "bots.identity.display_name": profile.displayName,
        "bots.identity.gender_presentation": profile.genderPresentation,
        "bots.identity.pronouns": profile.pronouns.join(","),
        "bots.identity.profile": "device-local",
        "bots.model.provider": selectedEntity.model.provider,
        "bots.model.id": selectedEntity.model.model_id,
        "bots.lifespan_ms": String(profile.expectedLifespanMs),
        "bots.device_resident": "true",
      },
      input.entityControllerSigner,
    );
    completedStages.push(stage);
    input.onStageChange?.(stage, "DONE");

    stage = "ENROLL_AGENT_KEY";
    input.onStageChange?.(stage, "START");
    const networkId = (await network.networkInfo()).network_id;
    const popNonce = createId("pop");
    const popBytes = agentEnrollmentBytes(networkId, agentId, deviceKey.public_key_hex, 1, popNonce);
    const popSignature = await deviceKey.sign(popBytes);
    await network.enrollAgentKey(
      agentId,
      deviceKey.public_key_hex,
      popNonce,
      popSignature,
      input.entityControllerSigner,
    );
    completedStages.push(stage);
    input.onStageChange?.(stage, "DONE");

    stage = "GRANT_CAPABILITY";
    input.onStageChange?.(stage, "START");
    const grantId = createId("grt");
    const grant: CapabilityGrant = {
      grant_id: grantId,
      issuer: { kind: "PERSON", id: participant.personId },
      subject: { kind: "AGENT", id: agentId },
      scope: { resource_kind: "ENTITY", resource_id: participant.personalEntityId },
      rights,
      effect: "ALLOW",
      constraints: {
        allowed_operations: [...new Set(profile.allowedEntityActions ?? [])].sort(),
        not_before_ms: createdAt,
        expires_at_ms: null,
        max_amount_per_operation: null,
        allow_delegation: false,
      },
      parent_grant_id: null,
      delegation_depth: 0,
      created_at_ms: createdAt,
      revoked_at_ms: null,
    };
    await network.grantCapability(grant, participant.participantSigner);
    completedStages.push(stage);
    input.onStageChange?.(stage, "DONE");

    stage = "ASSIGN_AGENT";
    input.onStageChange?.(stage, "START");
    const assignmentId = createId("asn");
    await network.assignAgent(
      assignmentId,
      participant.personalEntityId,
      agentId,
      [grantId],
      participant.participantSigner,
    );
    completedStages.push(stage);
    input.onStageChange?.(stage, "DONE");

    return {
      agentId,
      publicKeyHex: deviceKey.public_key_hex,
      assignmentId,
      grantIds: [grantId],
      selectedEntityId: selectedEntity.entity.entity_id,
      personalEntityId: participant.personalEntityId,
      ...(profile.walletId ? { walletId: profile.walletId } : {}),
      keyCustody: "DEVICE_ONLY",
    };
  } catch (error) {
    throw new EntityAgentProvisioningError(agentId, stage, error, completedStages);
  }
}
