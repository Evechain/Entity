import { Bot, CheckCircle2, Eye, Plus, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { CopyButton } from "../../components/CopyButton";
import { useStudio } from "../../hooks/useStudioStore";
import type { EntityManifest, EntityScopeKind, TrackedEntityRef } from "../../types/evechain";

export function EntitiesView() {
  const {
    activeEnvId,
    activeEnv,
    trackedEntities,
    publicEntities,
    publicEntitiesLoading,
    publicEntitiesError,
    discoverPublicEntities,
    verifyEntityRead,
    addManualTrackedEntity,
    selectedEntityDetail,
    setSelectedEntityDetail,
    ledgerEvents,
    setProvisioningTargetEntity,
    setActiveSection,
    activeSigner,
  } = useStudio();

  const [tab, setTab] = useState<"public" | "tracked">("public");
  const [scopeFilter, setScopeFilter] = useState<EntityScopeKind | "ALL">("ALL");
  const [spaceFilter, setSpaceFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [manualId, setManualId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const handleScanPublic = async () => {
    try {
      await discoverPublicEntities({
        scope: scopeFilter === "ALL" ? undefined : scopeFilter,
        spaceId: spaceFilter.trim() || undefined,
        regionId: regionFilter.trim() || undefined,
      });
    } catch {
      // Captured in publicEntitiesError
    }
  };

  const filteredPublic = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicEntities.filter((item) => {
      if (scopeFilter !== "ALL" && item.scope.kind !== scopeFilter) return false;
      if (spaceFilter.trim() && item.scope.space_id !== spaceFilter.trim()) return false;
      if (regionFilter.trim() && item.scope.region_id !== regionFilter.trim()) return false;
      if (!q) return true;
      return (
        item.entity.name.toLowerCase().includes(q) ||
        item.entity.entity_id.toLowerCase().includes(q) ||
        item.model.model_id.toLowerCase().includes(q)
      );
    });
  }, [publicEntities, scopeFilter, spaceFilter, regionFilter, searchQuery]);

  const filteredTracked = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trackedEntities.filter((item) => {
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.entity_id.toLowerCase().includes(q) ||
        item.entity_type.toLowerCase().includes(q)
      );
    });
  }, [trackedEntities, searchQuery]);

  const openPublicDetail = (manifest: EntityManifest) => {
    setVerifyError(null);
    const events = ledgerEvents.filter((ev) => ev.entity_id === manifest.entity.entity_id);
    setSelectedEntityDetail({ manifest, ledgerEvents: events });
  };

  const openTrackedDetail = (tracked: TrackedEntityRef) => {
    setVerifyError(null);
    const events = ledgerEvents.filter((ev) => ev.entity_id === tracked.entity_id);
    setSelectedEntityDetail({ tracked, ledgerEvents: events });
  };

  const handleVerifyDetail = async (entityId: string) => {
    setVerifyBusy(true);
    setVerifyError(null);
    try {
      const record = await verifyEntityRead(entityId);
      setSelectedEntityDetail(
        selectedEntityDetail
          ? { ...selectedEntityDetail, verifiedRead: record }
          : { verifiedRead: record, ledgerEvents: [] },
      );
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : "Signed Entity read failed");
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleAddTracked = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    try {
      await addManualTrackedEntity(manualId, manualName);
      setManualId("");
      setManualName("");
    } catch (err) {
      setManualError(err instanceof Error ? err.message : "Failed to track Entity");
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Entity Directory &amp; Management
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Public Entities are reconstructed strictly from verified paginated{" "}
            <code className="font-mono text-xs">/v1/ledger/events</code> records where{" "}
            <code className="font-mono text-xs">bots.directory_visibility</code> is{" "}
            <code className="font-mono text-xs">PUBLIC</code> and status is{" "}
            <code className="font-mono text-xs">ACTIVE</code>.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setTab("public")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === "public"
                ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            Public Directory ({publicEntities.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("tracked")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === "tracked"
                ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            My / Tracked ({trackedEntities.length})
          </button>
        </div>
      </div>

      {/* Filter & Scan Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by Entity name, ID, or model ID..."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-xs text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
            />
          </div>

          {tab === "public" && (
            <>
              <select
                aria-label="Filter by scope"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value as EntityScopeKind | "ALL")}
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
              >
                <option value="ALL">All Scopes</option>
                <option value="NETWORK">NETWORK</option>
                <option value="SPACE">SPACE</option>
                <option value="REGION">REGION</option>
                <option value="GHOST">GHOST</option>
              </select>

              <input
                type="text"
                value={spaceFilter}
                onChange={(e) => setSpaceFilter(e.target.value)}
                placeholder="Space ID"
                className="w-32 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
              />

              <input
                type="text"
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                placeholder="Region ID"
                className="w-32 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </>
          )}
        </div>

        {tab === "public" && (
          <button
            type="button"
            onClick={handleScanPublic}
            disabled={publicEntitiesLoading || !activeEnv.apiUrl.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${publicEntitiesLoading ? "animate-spin" : ""}`} />
            <span>{publicEntitiesLoading ? "Scanning Ledger..." : `Scan ${activeEnvId} Ledger`}</span>
          </button>
        )}
      </div>

      {publicEntitiesError && tab === "public" && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {publicEntitiesError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Directory / Tracked List */}
        <div className="space-y-4 lg:col-span-2">
          {tab === "public" ? (
            filteredPublic.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  No public Entities loaded yet
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Connect to an Evechain endpoint and run a verified ledger scan to reconstruct active public Entities.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {filteredPublic.map((manifest) => {
                  const isSelected =
                    selectedEntityDetail?.manifest?.entity.entity_id === manifest.entity.entity_id;
                  return (
                    <div
                      key={manifest.entity.entity_id}
                      className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        isSelected ? "bg-zinc-50 dark:bg-zinc-800/40" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openPublicDetail(manifest)}
                            className="truncate text-left text-sm font-semibold text-zinc-950 hover:underline dark:text-zinc-50"
                          >
                            {manifest.entity.name}
                          </button>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="font-mono">{manifest.entity.entity_id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{manifest.entity.entity_type}</span>
                          <span aria-hidden="true">·</span>
                          <span>{manifest.scope.kind}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {manifest.model.provider}/{manifest.model.model_id}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openPublicDetail(manifest)}
                          className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProvisioningTargetEntity(manifest);
                            setActiveSection("agents");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          <Bot className="h-3.5 w-3.5" />
                          <span>Enroll Agent</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleAddTracked}
                className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  placeholder="Entity ID (ent_...)"
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                />
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Optional label"
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 sm:w-44"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Track ID</span>
                </button>
              </form>
              {manualError && <p className="text-xs text-red-600 dark:text-red-400">{manualError}</p>}

              {filteredTracked.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  No tracked Entities yet. Create an Entity or track an existing Entity ID above.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                  {filteredTracked.map((item) => (
                    <div
                      key={item.entity_id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openTrackedDetail(item)}
                            className="truncate text-left text-sm font-semibold text-zinc-950 hover:underline dark:text-zinc-50"
                          >
                            {item.name}
                          </button>
                          {item.verified_on_network && (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                              aria-label="Verified on network"
                            />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="font-mono">{item.entity_id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.entity_type}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.metadata["bots.directory_visibility"] ?? "PRIVATE"}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.network_id}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openTrackedDetail(item)}
                        className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        Details
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Entity Detail Panel */}
        <aside className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          {!selectedEntityDetail ? (
            <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Select an Entity from the list to inspect its metadata, verify it with a signed read, or review its ledger history.
            </div>
          ) : (
            (() => {
              const m = selectedEntityDetail.manifest;
              const t = selectedEntityDetail.tracked;
              const entityId = m?.entity.entity_id ?? t?.entity_id ?? "";
              const entityName = m?.entity.name ?? t?.name ?? entityId;
              const metadata = m?.entity.metadata ?? t?.metadata ?? {};

              return (
                <div className="space-y-4">
                  <div className="border-b border-zinc-200 pb-4 dark:border-zinc-800">
                    <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {entityName}
                    </h2>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <code className="break-all text-xs text-zinc-600 dark:text-zinc-400">
                        {entityId}
                      </code>
                      <CopyButton value={entityId} label="Copy ID" />
                    </div>
                  </div>

                  <dl className="space-y-2.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-500 dark:text-zinc-400">Type</dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {m?.entity.entity_type ?? t?.entity_type}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-500 dark:text-zinc-400">Directory Visibility</dt>
                      <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                        {metadata["bots.directory_visibility"] ?? "PRIVATE"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-500 dark:text-zinc-400">Model</dt>
                      <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                        {metadata["bots.model.provider"] ?? "—"} / {metadata["bots.model.id"] ?? "—"}
                      </dd>
                    </div>
                    {m?.entity.controller && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Controller</dt>
                        <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                          {m.entity.controller.kind}:{m.entity.controller.id}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                    <button
                      type="button"
                      disabled={verifyBusy || !activeSigner}
                      onClick={() => void handleVerifyDetail(entityId)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        {verifyBusy
                          ? "Signing Read..."
                          : activeSigner
                            ? "Signed Core Read (POST /v1/web4/read)"
                            : "Unlock Vault Signer to Verify"}
                      </span>
                    </button>
                    {verifyError && (
                      <p className="mt-2 text-xs text-red-600 dark:text-red-400">{verifyError}</p>
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Metadata
                    </div>
                    <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                      {JSON.stringify(metadata, null, 2)}
                    </pre>
                  </div>

                  {selectedEntityDetail.verifiedRead && (
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <Eye className="h-3.5 w-3.5" />
                        <span>Core Signed Read Payload</span>
                      </div>
                      <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg border border-emerald-200 bg-zinc-50 p-2.5 font-mono text-[11px] text-zinc-800 dark:border-emerald-900/50 dark:bg-zinc-950 dark:text-zinc-200">
                        {JSON.stringify(selectedEntityDetail.verifiedRead, null, 2)}
                      </pre>
                    </div>
                  )}

                  {selectedEntityDetail.ledgerEvents.length > 0 && (
                    <div>
                      <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        Verified Ledger History ({selectedEntityDetail.ledgerEvents.length})
                      </div>
                      <div className="mt-1.5 space-y-1.5">
                        {selectedEntityDetail.ledgerEvents.map((ev) => (
                          <div
                            key={ev.event_id}
                            className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 text-[11px] dark:border-zinc-800 dark:bg-zinc-950"
                          >
                            <div className="flex justify-between font-mono">
                              <span>#{ev.sequence} {ev.operation}</span>
                              <span className="text-zinc-400">{ev.event_hash.slice(0, 10)}…</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </aside>
      </div>
    </div>
  );
}
