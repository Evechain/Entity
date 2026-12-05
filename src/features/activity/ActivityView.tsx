import { CheckCircle2, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useStudio, verifyLedgerEvent } from "../../hooks/useStudioStore";

export function ActivityView() {
  const {
    activities,
    ledgerEvents,
    ledgerLoading,
    ledgerError,
    refreshLedgerEvents,
    clearLocalActivity,
    activeEnvId,
    activeEnv,
  } = useStudio();

  const [sourceFilter, setSourceFilter] = useState<"ALL" | "COMMITTED_LEDGER" | "LOCAL_STUDIO">("ALL");

  const verifiedLedger = useMemo(
    () =>
      [...ledgerEvents]
        .sort((a, b) => b.sequence - a.sequence)
        .map((event) => ({
          event,
          verified: verifyLedgerEvent(event) && event.network_id === activeEnv.networkInfo?.network_id,
        })),
    [ledgerEvents, activeEnv.networkInfo?.network_id],
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Activity &amp; Verified Ledger History
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Strictly separates locally recorded runtime/application events from BLAKE3-verified events committed to Evechain Core.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "COMMITTED_LEDGER", label: `Committed (${verifiedLedger.length})` },
                { id: "LOCAL_STUDIO", label: `Local (${activities.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  sourceFilter === tab.id
                    ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                    : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void refreshLedgerEvents()}
            disabled={ledgerLoading || !activeEnv.apiUrl.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${ledgerLoading ? "animate-spin" : ""}`} />
            <span>Sync {activeEnvId} Ledger</span>
          </button>
        </div>
      </div>

      {ledgerError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {ledgerError}
        </div>
      )}

      {sourceFilter !== "LOCAL_STUDIO" && (
        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Committed Evechain Ledger Events
            </h2>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {activeEnv.networkInfo?.network_id ?? activeEnvId}
            </span>
          </div>

          {verifiedLedger.length === 0 ? (
            <p className="mt-4 border-t border-zinc-200 py-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              No ledger events synced yet. Click &ldquo;Sync {activeEnvId} Ledger&rdquo; when connected to a Core node.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {verifiedLedger.slice(0, 100).map(({ event, verified }) => (
                <details key={event.event_id} className="py-3">
                  <summary className="flex cursor-pointer flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2 text-xs">
                      {verified ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      )}
                      <span className="font-mono font-semibold text-zinc-950 dark:text-zinc-50">
                        #{event.sequence} {event.operation}
                      </span>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400">
                        {event.entity_kind}:{event.entity_id}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span>{verified ? "BLAKE3 Verified" : "Hash/Network Mismatch"}</span>
                      <span>{new Date(event.timestamp_ms).toLocaleString()}</span>
                    </div>
                  </summary>
                  <div className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                    <div>event_hash: {event.event_hash}</div>
                    <div>payload_hash: {event.payload_hash}</div>
                    <div>actor_pubkey: {event.actor_pubkey}</div>
                    <pre className="mt-2 overflow-x-auto text-zinc-700 dark:text-zinc-300">
                      {JSON.stringify(event.payload, null, 2)}
                    </pre>
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>
      )}

      {sourceFilter !== "COMMITTED_LEDGER" && (
        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Local Studio &amp; Runtime Log (Non-Authoritative)
            </h2>
            {activities.length > 0 && (
              <button
                type="button"
                onClick={() => void clearLocalActivity()}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear Local Log</span>
              </button>
            )}
          </div>

          {activities.length === 0 ? (
            <p className="mt-4 border-t border-zinc-200 py-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              No local Studio events recorded yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {activities.map((item) => (
                <div key={item.id} className="py-3">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-xs font-medium text-zinc-950 dark:text-zinc-50">
                      {item.title}
                    </div>
                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      <span
                        className={
                          item.status === "SUCCESS"
                            ? "font-medium text-emerald-600 dark:text-emerald-400"
                            : item.status === "FAILED" || item.status === "REJECTED"
                              ? "font-medium text-red-600 dark:text-red-400"
                              : "font-medium text-amber-600 dark:text-amber-400"
                        }
                      >
                        {item.status}
                      </span>
                      <span className="font-mono text-zinc-400">
                        {new Date(item.timestamp_ms).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{item.source}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="break-all">{item.detail}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
