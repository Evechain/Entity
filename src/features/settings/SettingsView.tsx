import { Download, Eye, EyeOff, KeyRound, Lock, Plus, Shield, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "../../components/CopyButton";
import { BROWSER_TOOL_CATALOG } from "../../lib/bots/device-host";
import type { EncryptedVaultEnvelope } from "../../lib/storage/indexeddb-vault";
import { useStudio } from "../../hooks/useStudioStore";

export function SettingsView() {
  const {
    vaultExists,
    vaultUnlocked,
    setVaultPromptOpen,
    lockVault,
    exportVaultBackup,
    importVaultBackup,
    eraseVaultCompletely,
    identities,
    activeIdentity,
    generateIdentity,
    importIdentityFromSeed,
    selectIdentity,
    removeIdentity,
    modelSettings,
    updateModelSettings,
    testModelConnection,
    hasServerModelKey,
    policyConfig,
    updatePolicyConfig,
    browserPermissions,
    setBrowserPermissions,
  } = useStudio();

  const [keyLabel, setKeyLabel] = useState("");
  const [importSeed, setImportSeed] = useState("");
  const [importLabel, setImportLabel] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [revealedSeedId, setRevealedSeedId] = useState<string | null>(null);

  const [restoreJson, setRestoreJson] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [vaultStatus, setVaultStatus] = useState<string | null>(null);

  const [modelTestResult, setModelTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingModel, setTestingModel] = useState(false);

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    try {
      await generateIdentity(keyLabel);
      setKeyLabel("");
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : "Failed to generate key");
    }
  };

  const handleImportSeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    try {
      await importIdentityFromSeed(importLabel, importSeed);
      setImportSeed("");
      setImportLabel("");
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : "Invalid Ed25519 seed");
    }
  };

  const handleDownloadBackup = async () => {
    setVaultStatus(null);
    try {
      const envelope = await exportVaultBackup();
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `evechain-studio-vault-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setVaultStatus("Encrypted vault backup exported.");
    } catch (err) {
      setVaultStatus(err instanceof Error ? err.message : "Failed to export vault");
    }
  };

  const handleImportBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultStatus(null);
    try {
      const parsed = JSON.parse(restoreJson) as EncryptedVaultEnvelope;
      await importVaultBackup(parsed, restorePassphrase);
      setRestoreJson("");
      setRestorePassphrase("");
      setVaultStatus("Encrypted vault backup verified and restored.");
    } catch (err) {
      setVaultStatus(err instanceof Error ? err.message : "Failed to restore backup");
    }
  };

  const handleTestModel = async () => {
    setTestingModel(true);
    const res = await testModelConnection();
    setModelTestResult(res);
    setTestingModel(false);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Security, Keys, Model &amp; Policy Settings
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Manage encrypted browser storage, Ed25519 signing identities, OpenAI-compatible inference boundaries, and DeviceToolHost approval policies.
        </p>
      </div>

      {/* Vault Controls */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Encrypted IndexedDB Vault
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                PBKDF2-SHA256 (310,000 iterations) + AES-256-GCM. Private keys are never stored in localStorage.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {!vaultUnlocked ? (
              <button
                type="button"
                onClick={() => setVaultPromptOpen(true)}
                className="rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
              >
                {vaultExists ? "Unlock Vault" : "Initialize Vault"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={lockVault}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
                >
                  Lock Session
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadBackup()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Encrypted Backup</span>
                </button>
              </>
            )}
            {vaultExists && (
              <button
                type="button"
                onClick={() => void eraseVaultCompletely()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Erase Vault</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleImportBackup} className="mt-5 grid grid-cols-1 gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800 sm:grid-cols-3">
          <input
            type="text"
            value={restoreJson}
            onChange={(e) => setRestoreJson(e.target.value)}
            placeholder="Paste exported encrypted vault JSON..."
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
          />
          <input
            type="password"
            value={restorePassphrase}
            onChange={(e) => setRestorePassphrase(e.target.value)}
            placeholder="Backup passphrase"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Restore Encrypted Backup</span>
          </button>
        </form>
        {vaultStatus && <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{vaultStatus}</p>}
      </section>

      {/* Ed25519 Signing Identities */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Ed25519 Signing Identities (Browser Custody)
          </h2>
        </div>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Evechain uses 32-byte Ed25519 public keys, not EVM wallet addresses. Never use a Live production key for automated testing or expose seeds to model providers.
        </p>

        {!vaultUnlocked ? (
          <p className="mt-4 text-xs text-amber-700 dark:text-amber-400">
            Unlock your encrypted vault to view, generate, or restore Ed25519 signing keys.
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {identities.map((idn) => {
                const isActive = activeIdentity?.id === idn.id;
                const revealed = revealedSeedId === idn.id;
                return (
                  <div key={idn.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                        <span>{idn.label}</span>
                        {isActive && <span className="text-emerald-600 dark:text-emerald-400">· Active</span>}
                      </div>
                      <div className="mt-1 break-all font-mono text-xs text-zinc-600 dark:text-zinc-400">
                        {idn.public_key_hex}
                      </div>
                      {revealed && (
                        <div className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 font-mono text-[11px] text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                          Private Seed (treat as root credential): {idn.private_key_hex}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <CopyButton value={idn.public_key_hex} label="Copy Pubkey" />
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => void selectIdentity(idn.id)}
                          className="rounded-md bg-zinc-950 px-2.5 py-1 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
                        >
                          Use Key
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setRevealedSeedId(revealed ? null : idn.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
                      >
                        {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{revealed ? "Hide Seed" : "Backup Seed"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeIdentity(idn.id)}
                        className="rounded-md border border-red-200 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
              {identities.length === 0 && (
                <div className="p-4 text-xs text-zinc-500 dark:text-zinc-400">
                  No Ed25519 keys stored yet. Generate a fresh keypair below.
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <form onSubmit={handleGenerateKey} className="flex gap-2">
                <input
                  type="text"
                  value={keyLabel}
                  onChange={(e) => setKeyLabel(e.target.value)}
                  placeholder="New key label (e.g. Sandbox Controller)"
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-950 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Generate Ed25519 Keypair</span>
                </button>
              </form>

              <form onSubmit={handleImportSeed} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={importLabel}
                  onChange={(e) => setImportLabel(e.target.value)}
                  placeholder="Label"
                  className="w-28 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
                <input
                  type="password"
                  value={importSeed}
                  onChange={(e) => setImportSeed(e.target.value)}
                  placeholder="Restore 64-hex-char Ed25519 seed"
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200"
                >
                  Restore
                </button>
              </form>
            </div>
            {keyError && <p className="text-xs text-red-600 dark:text-red-400">{keyError}</p>}
          </div>
        )}
      </section>

      {/* Model Provider & Policy */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            OpenAI-Compatible Model Provider
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Supports local endpoints (e.g. Ollama <code className="font-mono">http://localhost:11434/v1</code>) or opt-in remote providers.
          </p>

          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Provider ID
                </label>
                <input
                  type="text"
                  value={modelSettings.providerId}
                  onChange={(e) => void updateModelSettings({ providerId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Existing Model ID
                </label>
                <input
                  type="text"
                  value={modelSettings.modelId}
                  onChange={(e) => void updateModelSettings({ modelId: e.target.value })}
                  placeholder="llama3.2:latest"
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                API Base URL
              </label>
              <input
                type="url"
                value={modelSettings.baseUrl}
                onChange={(e) => void updateModelSettings({ baseUrl: e.target.value })}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                API Key (stored encrypted in vault; {hasServerModelKey ? "server fallback key configured" : "optional for local Ollama"})
              </label>
              <input
                type="password"
                value={modelSettings.apiKey}
                onChange={(e) => void updateModelSettings({ apiKey: e.target.value })}
                placeholder={hasServerModelKey ? "Using server BOT_MODEL_API_KEY unless overridden" : "Bearer token"}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={modelSettings.allowRemoteInference}
                onChange={(e) => void updateModelSettings({ allowRemoteInference: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Opt-in to remote inference (allows sending permitted Agent context to non-local URLs)</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={modelSettings.useServerRelay}
                onChange={(e) => void updateModelSettings({ useServerRelay: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Route inference via /api/model/chat relay</span>
            </label>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleTestModel}
                disabled={testingModel}
                className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
              >
                {testingModel ? "Testing..." : "Test Model Connectivity"}
              </button>
              {modelTestResult && (
                <p
                  className={`mt-2 text-xs ${
                    modelTestResult.ok
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {modelTestResult.message}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Device Tool Policy &amp; Capabilities
            </h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Default policy requires explicit owner approval for every action. HIGH and CRITICAL actions always require approval.
          </p>

          <div className="mt-4 space-y-3 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={policyConfig.autoApproveLowRisk}
                onChange={(e) => void updatePolicyConfig({ autoApproveLowRisk: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Auto-approve LOW risk browser tools (explicit opt-in)</span>
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={policyConfig.autoApproveMediumRisk}
                onChange={(e) => void updatePolicyConfig({ autoApproveMediumRisk: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Auto-approve MEDIUM risk browser tools (explicit opt-in)</span>
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={browserPermissions.allowNotifications}
                onChange={(e) => setBrowserPermissions({ allowNotifications: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Allow browser Web Notifications tool</span>
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={browserPermissions.allowExternalNetwork}
                onChange={(e) => setBrowserPermissions({ allowExternalNetwork: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              <span>Allow external URL staging tool</span>
            </label>

            <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <div className="font-medium text-zinc-700 dark:text-zinc-300">Enabled Browser Tools</div>
              <div className="mt-2 space-y-1.5">
                {BROWSER_TOOL_CATALOG.map((tool) => {
                  const disabled = policyConfig.disabledTools.includes(tool.name);
                  return (
                    <label key={tool.name} className="flex items-center justify-between gap-2">
                      <span className="font-mono text-zinc-700 dark:text-zinc-300">{tool.name}</span>
                      <input
                        type="checkbox"
                        checked={!disabled}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? policyConfig.disabledTools.filter((t) => t !== tool.name)
                            : [...policyConfig.disabledTools, tool.name];
                          void updatePolicyConfig({ disabledTools: next });
                        }}
                        className="h-4 w-4 rounded"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
