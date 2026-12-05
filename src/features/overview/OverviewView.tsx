import { ArrowRight, Bot, Boxes, Globe, KeyRound, Lock, PlusSquare, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "../../components/CopyButton";
import { useStudio } from "../../hooks/useStudioStore";

export function OverviewView() {
  const {
    activeEnvId,
    activeEnv,
    connectEnvironment,
    vaultExists,
    vaultUnlocked,
    setVaultPromptOpen,
    activeIdentity,
    generateIdentity,
    trackedEntities,
    publicEntities,
    localAgents,
    enrolledAgents,
    activities,
    setActiveSection,
  } = useStudio();

  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const handleQuickConnect = async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      await connectEnvironment();
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : "Failed to connect");
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Network &amp; Entity Operations
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Manage Evechain network connections, Ed25519 signing identities, Web4 Entities, and resident Agents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleQuickConnect}
            disabled={connecting}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{connecting ? "Connecting..." : `Connect ${activeEnvId}`}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("create-entity")}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 whitespace-nowrap"
          >
            <PlusSquare className="h-3.5 w-3.5" />
            <span>New Entity</span>
          </button>
        </div>
      </div>

      {connectError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {connectError}{" "}
          <button
            type="button"
            onClick={() => setActiveSection("network")}
            className="ml-1 font-semibold underline"
          >
            Configure endpoint
          </button>
        </div>
      )}

      {/* Summary Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Active Environment</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">{activeEnvId}</span>
            <span
              className={`text-xs font-medium ${
                activeEnv.connectionState === "CONNECTED"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              {activeEnv.connectionState}
            </span>
          </div>
          <div className="mt-2 truncate font-mono text-xs text-zinc-500 dark:text-zinc-400">
            {activeEnv.networkInfo?.network_id || activeEnv.apiUrl || "Endpoint not configured"}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Protocol &amp; Height</div>
          <div className="mt-2 text-lg font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-50">
            {activeEnv.networkInfo?.height !== undefined ? `#${activeEnv.networkInfo.height}` : "—"}
          </div>
          <div className="mt-2 truncate font-mono text-xs text-zinc-500 dark:text-zinc-400">
            {activeEnv.networkInfo?.protocol_version || "Expects vector-network/2.0.0"}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Tracked &amp; Public Entities</div>
          <div className="mt-2 text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {trackedEntities.length} tracked · {publicEntities.length} public
          </div>
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Reconstructed from verified ledger events
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Resident Agents</div>
          <div className="mt-2 text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {localAgents.length} local · {Object.keys(enrolledAgents).length} enrolled
          </div>
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Encrypted journal + policy host
          </div>
        </div>
      </div>

      {/* Vault & Signing Identity + Next Steps */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Browser Signing Identity &amp; Vault
              </h2>
            </div>
            {!vaultUnlocked ? (
              <button
                type="button"
                onClick={() => setVaultPromptOpen(true)}
                className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
              >
                {vaultExists ? "Unlock Vault" : "Initialize Vault"}
              </button>
            ) : !activeIdentity ? (
              <button
                type="button"
                onClick={() => void generateIdentity("Primary Operator Key")}
                className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
              >
                Generate Ed25519 Key
              </button>
            ) : null}
          </div>

          {!vaultUnlocked ? (
            <div className="mt-4 flex items-start gap-3 border-t border-zinc-200 pt-4 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                {vaultExists
                  ? "Your encrypted IndexedDB vault is locked. Unlock it to load your Ed25519 signing keys, tracked Entities, and Agent memory."
                  : "Initialize an encrypted browser vault to generate Ed25519 keys, persist nonces, and run resident Agents securely."}
              </p>
            </div>
          ) : activeIdentity ? (
            <div className="mt-4 space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span>Active Signer: {activeIdentity.label}</span>
                <span className="text-emerald-600 dark:text-emerald-400">Ed25519 · Browser-only custody</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                <code className="break-all text-xs text-zinc-900 dark:text-zinc-100">
                  {activeIdentity.public_key_hex}
                </code>
                <CopyButton value={activeIdentity.public_key_hex} label="Copy Pubkey" />
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Private signing seeds stay inside your browser vault and are never sent to Evechain Core, the relay, or model providers.
              </p>
            </div>
          ) : (
            <div className="mt-4 border-t border-zinc-200 pt-4 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              Vault unlocked. Generate a new Ed25519 keypair or restore one in Settings to sign operations.
            </div>
          )}
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Operator Workflows
            </h2>
          </div>

          <div className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveSection("network")}
              className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              <span>1. Configure &amp; verify Sandbox, Beta, or Live endpoint</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("create-entity")}
              className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              <span>2. Create a signed Web4 Entity with Bots metadata</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("entities")}
              className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              <span>3. Discover public Entities from verified ledger events</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("agents")}
              className="flex w-full items-center justify-between py-3 text-left text-sm hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              <span>4. Operate a resident Agent, plan actions &amp; enroll on-network</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
            </button>
          </div>
        </section>
      </div>

      {/* Recent Activity */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">Recent Studio Activity</h2>
          <button
            type="button"
            onClick={() => setActiveSection("activity")}
            className="text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            View all activity
          </button>
        </div>

        {activities.length === 0 ? (
          <div className="mt-4 border-t border-zinc-200 py-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            No operations recorded yet. Connect to a network or create an Entity to see live activity.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {activities.slice(0, 6).map((item) => (
              <div key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    <span className="truncate">{item.title}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{item.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{item.detail}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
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
                    {new Date(item.timestamp_ms).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
