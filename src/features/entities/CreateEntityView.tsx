import { buildEntityBotMetadata, type EntityType } from "@evechain/bots-sdk";
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, Lock, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { CopyButton } from "../../components/CopyButton";
import { useStudio } from "../../hooks/useStudioStore";
import type { EntityScopeKind } from "../../types/evechain";

const ENTITY_TYPES: EntityType[] = [
  "PERSONAL",
  "ORGANIZATION",
  "BUSINESS",
  "DAO",
  "PROJECT",
  "GROUP",
  "INSTITUTION",
  "OTHER",
];

const SCOPES: EntityScopeKind[] = ["NETWORK", "SPACE", "REGION", "GHOST"];

export function CreateEntityView() {
  const {
    activeEnvId,
    activeEnv,
    activeSigner,
    activeIdentity,
    vaultUnlocked,
    setVaultPromptOpen,
    modelSettings,
    createEntityOnNetwork,
    setActiveSection,
    verifyEntityRead,
  } = useStudio();

  const [name, setName] = useState("");
  const [entityType, setEntityType] = useState<EntityType>("ORGANIZATION");
  const [customEntityId, setCustomEntityId] = useState("");
  const [parentEntityId, setParentEntityId] = useState("");

  const [provider, setProvider] = useState(modelSettings.providerId || "openai-compatible");
  const [modelId, setModelId] = useState(modelSettings.modelId || "");
  const [policyProfile, setPolicyProfile] = useState("default-v1");

  const [directoryVisibility, setDirectoryVisibility] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [scope, setScope] = useState<EntityScopeKind>("NETWORK");
  const [spaceId, setSpaceId] = useState("");
  const [regionId, setRegionId] = useState("");
  const [ghost, setGhost] = useState(false);

  const [reviewing, setReviewing] = useState(false);
  const [liveConfirmText, setLiveConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    entityId: string;
    response: Record<string, unknown>;
    metadata: Record<string, string>;
    verifiedRead?: Record<string, unknown>;
    verifyError?: string;
  } | null>(null);

  const metadataPreview = useMemo(() => {
    try {
      return {
        metadata: buildEntityBotMetadata({
          provider: provider.trim() || "openai-compatible",
          modelId: modelId.trim() || "unconfigured-model",
          scope,
          directoryVisibility,
          spaceId: spaceId.trim() || undefined,
          regionId: regionId.trim() || undefined,
          ghost: ghost || scope === "GHOST",
          policyProfile: policyProfile.trim() || "default-v1",
        }),
        error: null as string | null,
      };
    } catch (err) {
      return {
        metadata: null,
        error: err instanceof Error ? err.message : "Invalid metadata",
      };
    }
  }, [provider, modelId, scope, directoryVisibility, spaceId, regionId, ghost, policyProfile]);

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!vaultUnlocked) {
      setVaultPromptOpen(true);
      return;
    }
    if (!activeSigner) {
      setFormError("No Ed25519 signing identity is active. Generate or import one in Settings.");
      return;
    }
    if (!activeEnv.apiUrl.trim()) {
      setFormError(`Configure an API endpoint for ${activeEnvId} in the Network view first.`);
      return;
    }
    if (!name.trim()) {
      setFormError("Entity name is required.");
      return;
    }
    if (!provider.trim() || !modelId.trim()) {
      setFormError("Model provider and existing model ID are required for Bots metadata.");
      return;
    }
    if (scope === "SPACE" && !spaceId.trim()) {
      setFormError("SPACE scope requires a Space ID.");
      return;
    }
    if (scope === "REGION" && !regionId.trim()) {
      setFormError("REGION scope requires a Region ID.");
      return;
    }
    if (metadataPreview.error) {
      setFormError(metadataPreview.error);
      return;
    }
    setLiveConfirmText("");
    setReviewing(true);
  };

  const handleSubmitConfirmed = async () => {
    if (submitting) return;
    if (activeEnvId === "LIVE" && liveConfirmText.trim() !== "CONFIRM LIVE WRITE") {
      setFormError('Type "CONFIRM LIVE WRITE" before submitting a transaction to LIVE.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await createEntityOnNetwork({
        name,
        entityType,
        entityId: customEntityId.trim() || undefined,
        parentEntityId: parentEntityId.trim() || null,
        provider,
        modelId,
        policyProfile,
        directoryVisibility,
        scope,
        spaceId: spaceId.trim() || undefined,
        regionId: regionId.trim() || undefined,
        ghost: ghost || scope === "GHOST",
      });
      setSubmittedResult(result);
      setReviewing(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Transaction submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleIndependentVerify = async () => {
    if (!submittedResult) return;
    try {
      const verified = await verifyEntityRead(submittedResult.entityId);
      setSubmittedResult((prev) =>
        prev ? { ...prev, verifiedRead: verified, verifyError: undefined } : prev,
      );
    } catch (err) {
      setSubmittedResult((prev) =>
        prev
          ? {
              ...prev,
              verifyError: err instanceof Error ? err.message : "Signed read verification failed",
            }
          : prev,
      );
    }
  };

  if (submittedResult) {
    return (
      <div className="space-y-6">
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              CreateEntity Accepted by {activeEnvId}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
              Core accepted the signed <code className="font-mono text-xs">CreateEntity</code> operation.
              Save or independently verify the Entity record below.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <code className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
                {submittedResult.entityId}
              </code>
              <CopyButton value={submittedResult.entityId} label="Copy Entity ID" />
              <button
                type="button"
                onClick={handleIndependentVerify}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Verify via Signed Read</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">Core Transaction Response</h2>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {JSON.stringify(submittedResult.response, null, 2)}
            </pre>
          </section>

          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Submitted Bots Metadata
            </h2>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {JSON.stringify(submittedResult.metadata, null, 2)}
            </pre>
          </section>
        </div>

        {submittedResult.verifiedRead && (
          <section className="rounded-xl border border-emerald-200 bg-white p-5 dark:border-emerald-900/50 dark:bg-zinc-900">
            <h2 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              Verified On-Network Record (POST /v1/web4/read/entities/...)
            </h2>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {JSON.stringify(submittedResult.verifiedRead, null, 2)}
            </pre>
          </section>
        )}

        {submittedResult.verifyError && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            Signed read verification returned: {submittedResult.verifyError}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setSubmittedResult(null);
              setName("");
              setCustomEntityId("");
            }}
            className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Create Another Entity
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("entities")}
            className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
          >
            Open Entities Directory
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Create On-Network Entity
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Construct and sign a real <code className="font-mono text-xs">CreateEntity</code> operation using{" "}
          <code className="font-mono text-xs">@evechain/bots-sdk</code>. Creating an Entity does not register an Agent or grant capabilities.
        </p>
      </div>

      {!vaultUnlocked && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" />
            <span>Unlock your encrypted browser vault to sign and submit transactions.</span>
          </div>
          <button
            type="button"
            onClick={() => setVaultPromptOpen(true)}
            className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-950 whitespace-nowrap"
          >
            Unlock Vault
          </button>
        </div>
      )}

      {reviewing ? (
        <div className="space-y-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
            <div>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                Review Signed Transaction Before Submission
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Verify the target network, signing public key, and complete Bots metadata.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReviewing(false)}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
          </div>

          <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Target Environment &amp; Network ID</dt>
              <dd className="mt-1 font-mono font-semibold text-zinc-950 dark:text-zinc-50">
                {activeEnvId} · {activeEnv.networkInfo?.network_id || activeEnv.expectedNetworkId || "(verified on connect)"}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Exact Operation</dt>
              <dd className="mt-1 font-mono font-semibold text-zinc-950 dark:text-zinc-50">
                POST /v1/transactions (CreateEntity)
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Signing Identity</dt>
              <dd className="mt-1 break-all font-mono text-zinc-900 dark:text-zinc-100">
                {activeIdentity?.label} ({activeSigner?.public_key_hex})
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Entity Name &amp; Type</dt>
              <dd className="mt-1 font-medium text-zinc-950 dark:text-zinc-50">
                {name} · {entityType}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Parent Entity</dt>
              <dd className="mt-1 font-mono text-zinc-900 dark:text-zinc-100">
                {parentEntityId.trim() || "None (root Entity)"}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Visibility &amp; Scope</dt>
              <dd className="mt-1 font-medium text-zinc-950 dark:text-zinc-50">
                {directoryVisibility} · {scope}
                {spaceId.trim() ? ` · space=${spaceId.trim()}` : ""}
                {regionId.trim() ? ` · region=${regionId.trim()}` : ""}
              </dd>
            </div>
          </dl>

          <div>
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Complete Bots Metadata (buildEntityBotMetadata)
            </div>
            <pre className="mt-2 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {JSON.stringify(metadataPreview.metadata, null, 2)}
            </pre>
          </div>

          {activeEnvId === "LIVE" && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-800 dark:text-red-300">
                <AlertTriangle className="h-4 w-4" />
                <span>LIVE Network Write Confirmation Required</span>
              </div>
              <p className="mt-1 text-xs text-red-700 dark:text-red-300">
                Type <code className="font-mono font-semibold">CONFIRM LIVE WRITE</code> below to authorize signing and submission to LIVE.
              </p>
              <input
                type="text"
                value={liveConfirmText}
                onChange={(e) => setLiveConfirmText(e.target.value)}
                placeholder="CONFIRM LIVE WRITE"
                className="mt-2 w-full max-w-xs rounded-lg border border-red-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-950 dark:border-red-800 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>
          )}

          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setReviewing(false)}
              disabled={submitting}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleSubmitConfirmed}
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? "Signing & Submitting..." : `Sign & Submit to ${activeEnvId}`}</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleProceedToReview} className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Identity Section */}
            <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">01. Identity</h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="ent-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Entity Name
                  </label>
                  <input
                    id="ent-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Example Research Collective"
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-200"
                  />
                </div>

                <div>
                  <label htmlFor="ent-type" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Entity Type
                  </label>
                  <select
                    id="ent-type"
                    value={entityType}
                    onChange={(e) => setEntityType(e.target.value as EntityType)}
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  >
                    {ENTITY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ent-parent" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Parent Entity ID (optional)
                  </label>
                  <input
                    id="ent-parent"
                    type="text"
                    value={parentEntityId}
                    onChange={(e) => setParentEntityId(e.target.value)}
                    placeholder="ent_..."
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="ent-id" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Custom Entity ID (optional; auto-generated CSPRNG ent_ ID if blank)
                  </label>
                  <input
                    id="ent-id"
                    type="text"
                    value={customEntityId}
                    onChange={(e) => setCustomEntityId(e.target.value)}
                    placeholder="Auto-generated ent_..."
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  />
                </div>
              </div>
            </section>

            {/* Bots Configuration */}
            <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                02. Bots Configuration
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Declares the existing model provider and agent policy profile in Entity metadata. Does not store credentials or provision a model.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="bots-provider" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Model Provider
                  </label>
                  <input
                    id="bots-provider"
                    type="text"
                    required
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    placeholder="openai-compatible"
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  />
                </div>

                <div>
                  <label htmlFor="bots-model" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Existing Model ID
                  </label>
                  <input
                    id="bots-model"
                    type="text"
                    required
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    placeholder="e.g. llama3.2:latest or gpt-4o-mini"
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Model Profile
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="entity-adaptation-v1"
                    className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
                  />
                </div>

                <div>
                  <label htmlFor="bots-policy" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Agent Policy Profile
                  </label>
                  <input
                    id="bots-policy"
                    type="text"
                    value={policyProfile}
                    onChange={(e) => setPolicyProfile(e.target.value)}
                    placeholder="default-v1"
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  />
                </div>
              </div>
            </section>

            {/* Visibility & Scope */}
            <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                03. Network Visibility &amp; Scope
              </h2>

              <div className="mt-4 space-y-4">
                <div>
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Directory Visibility (defaults to PRIVATE)
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(["PRIVATE", "PUBLIC"] as const).map((vis) => (
                      <button
                        key={vis}
                        type="button"
                        onClick={() => setDirectoryVisibility(vis)}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          directoryVisibility === vis
                            ? "border-zinc-950 bg-zinc-50 dark:border-zinc-200 dark:bg-zinc-800/60"
                            : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-950"
                        }`}
                      >
                        <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">{vis}</div>
                        <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                          {vis === "PRIVATE"
                            ? "Excluded from Bots public Entity discovery."
                            : "Opt-in: listed in public Bots discovery reconstructed from ledger events."}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Scope Hint
                  </label>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {SCOPES.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setScope(item);
                          if (item === "GHOST") setGhost(true);
                        }}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          scope === item
                            ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                            : "border-zinc-200 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Space and Region identifiers are metadata hints in the current Web4 Entity model. They do not create typed core relationships or grant authority.
                  </p>
                </div>

                {scope === "SPACE" && (
                  <div>
                    <label htmlFor="scope-space" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Space ID
                    </label>
                    <input
                      id="scope-space"
                      type="text"
                      required
                      value={spaceId}
                      onChange={(e) => setSpaceId(e.target.value)}
                      placeholder="spc_existing"
                      className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                    />
                  </div>
                )}

                {scope === "REGION" && (
                  <div>
                    <label htmlFor="scope-region" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Region ID
                    </label>
                    <input
                      id="scope-region"
                      type="text"
                      required
                      value={regionId}
                      onChange={(e) => setRegionId(e.target.value)}
                      placeholder="reg_existing"
                      className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={ghost || scope === "GHOST"}
                    disabled={scope === "GHOST"}
                    onChange={(e) => setGhost(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  <span>Set bots.ghost flag</span>
                </label>
              </div>
            </section>
          </div>

          {/* Live Preview & Submit */}
          <aside className="space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                Signing Context
              </h3>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">Environment</dt>
                  <dd className="mt-0.5 font-mono font-medium text-zinc-950 dark:text-zinc-50">
                    {activeEnvId}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">Signing Public Key</dt>
                  <dd className="mt-0.5 truncate font-mono text-zinc-800 dark:text-zinc-200">
                    {activeSigner ? activeSigner.public_key_hex : "Not unlocked / selected"}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Metadata Preview
                </div>
                {metadataPreview.metadata ? (
                  <pre className="mt-2 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                    {JSON.stringify(metadataPreview.metadata, null, 2)}
                  </pre>
                ) : (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400">{metadataPreview.error}</p>
                )}
              </div>

              {formError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                className="mt-5 w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                Review CreateEntity Transaction
              </button>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
}
