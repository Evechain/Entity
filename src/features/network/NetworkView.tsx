import { SUPPORTED_PROTOCOL_VERSION } from "@evechain/bots-sdk";
import { AlertTriangle, CheckCircle2, Globe, RefreshCw, Server } from "lucide-react";
import { useState } from "react";
import { validateEndpointUrl } from "../../lib/evechain/environments";
import { useStudio } from "../../hooks/useStudioStore";
import type { EnvironmentId } from "../../types/evechain";

export function NetworkView() {
  const {
    activeEnvId,
    setActiveEnvId,
    environments,
    updateEnvironmentConfig,
    connectEnvironment,
    web4Summary,
    refreshWeb4Summary,
  } = useStudio();

  const [busyEnv, setBusyEnv] = useState<EnvironmentId | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const handleConnect = async (envId: EnvironmentId) => {
    setBusyEnv(envId);
    try {
      await connectEnvironment(envId);
    } catch {
      // Error is stored on environment state and surfaced in diagnostics
    } finally {
      setBusyEnv(null);
    }
  };

  const handleLoadSummary = async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      await refreshWeb4Summary();
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "Failed to fetch /v1/web4/summary");
    } finally {
      setSummaryLoading(false);
    }
  };

  const activeEnv = environments[activeEnvId];

  return (
    <div className="space-y-8">
      <div className="border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Network &amp; Environment Configuration
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Configure Sandbox, Beta, and Live Evechain Core endpoints independently. Connections verify{" "}
          <code className="font-mono text-xs">GET /v1/network/info</code> against protocol{" "}
          <code className="font-mono text-xs">{SUPPORTED_PROTOCOL_VERSION}</code>.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {(["SANDBOX", "BETA", "LIVE"] as EnvironmentId[]).map((envId) => {
          const env = environments[envId];
          const isActive = activeEnvId === envId;
          const validation = env.apiUrl.trim() ? validateEndpointUrl(env.apiUrl, envId) : null;

          return (
            <section
              key={envId}
              className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                isActive
                  ? "border-zinc-950 bg-white dark:border-zinc-200 dark:bg-zinc-900"
                  : "border-zinc-200 bg-white/70 dark:border-zinc-800 dark:bg-zinc-900/50"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">{env.label}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void setActiveEnvId(envId)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      isActive
                        ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "border border-zinc-200 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {isActive ? "Selected" : "Select"}
                  </button>
                </div>

                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  State:{" "}
                  <span
                    className={`font-medium ${
                      env.connectionState === "CONNECTED"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : env.connectionState === "ERROR" ||
                            env.connectionState === "INCOMPATIBLE" ||
                            env.connectionState === "MISMATCHED_NETWORK"
                          ? "text-red-600 dark:text-red-400"
                          : "text-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    {env.connectionState}
                  </span>
                  {env.networkInfo?.height !== undefined && (
                    <>
                      {" · "}
                      <span className="font-mono tabular-nums">Height {env.networkInfo.height}</span>
                    </>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`api-url-${envId}`}
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    API Base URL
                  </label>
                  <input
                    id={`api-url-${envId}`}
                    type="url"
                    value={env.apiUrl}
                    onChange={(e) => void updateEnvironmentConfig(envId, { apiUrl: e.target.value })}
                    placeholder={
                      envId === "SANDBOX"
                        ? "https://sandbox-api.example or http://localhost:8080"
                        : "https://evechain-api.example"
                    }
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-200"
                  />
                  {validation && !validation.valid && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">{validation.error}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`net-id-${envId}`}
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Expected Network ID (recommended)
                  </label>
                  <input
                    id={`net-id-${envId}`}
                    type="text"
                    value={env.expectedNetworkId}
                    onChange={(e) =>
                      void updateEnvironmentConfig(envId, { expectedNetworkId: e.target.value })
                    }
                    placeholder="Fail closed if /v1/network/info differs"
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-200"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={env.useRelay}
                    onChange={(e) => void updateEnvironmentConfig(envId, { useRelay: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-700"
                  />
                  <span>Use Studio CORS relay (only forwards signed requests)</span>
                </label>

                {env.lastError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-words">{env.lastError}</span>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => void handleConnect(envId)}
                  disabled={busyEnv === envId || !env.apiUrl.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busyEnv === envId ? "animate-spin" : ""}`} />
                  <span>{busyEnv === envId ? "Checking..." : `Test & Connect ${envId}`}</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {/* Live Diagnostics Panel */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Connection Diagnostics · {activeEnvId}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleLoadSummary}
            disabled={summaryLoading || activeEnv.connectionState !== "CONNECTED"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${summaryLoading ? "animate-spin" : ""}`} />
            <span>Fetch /v1/web4/summary</span>
          </button>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-zinc-200 pt-5 text-xs dark:border-zinc-800 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Network Identity</dt>
            <dd className="mt-1 font-mono font-medium text-zinc-950 dark:text-zinc-50">
              {activeEnv.networkInfo?.network_id ?? "Not connected"}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Protocol Version</dt>
            <dd className="mt-1 flex items-center gap-1.5 font-mono font-medium text-zinc-950 dark:text-zinc-50">
              <span>{activeEnv.networkInfo?.protocol_version ?? "—"}</span>
              {activeEnv.protocolCompatible && (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              )}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Web4 Availability</dt>
            <dd className="mt-1 font-medium text-zinc-950 dark:text-zinc-50">
              {activeEnv.networkInfo
                ? activeEnv.networkInfo.web4_enabled === false
                  ? "Disabled"
                  : "Enabled"
                : "Unknown"}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Latest Height</dt>
            <dd className="mt-1 font-mono tabular-nums font-medium text-zinc-950 dark:text-zinc-50">
              {activeEnv.networkInfo?.height ?? "—"}
            </dd>
          </div>
        </dl>

        {summaryError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {summaryError}
          </div>
        )}

        {web4Summary && (
          <div className="mt-4">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              GET /v1/web4/summary Response
            </div>
            <pre className="mt-2 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {JSON.stringify(web4Summary, null, 2)}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
