import { Lock, ShieldAlert, Unlock, X } from "lucide-react";
import { useState } from "react";
import { useStudio } from "../hooks/useStudioStore";

export function VaultGateDialog() {
  const {
    vaultExists,
    vaultUnlocked,
    vaultPromptOpen,
    setVaultPromptOpen,
    initializeVault,
    unlockVault,
  } = useStudio();

  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!vaultPromptOpen || vaultUnlocked) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (passphrase.length < 12) {
      setError("Passphrase must be at least 12 characters.");
      return;
    }
    if (!vaultExists && passphrase !== confirmPassphrase) {
      setError("Passphrases do not match.");
      return;
    }
    setBusy(true);
    try {
      if (vaultExists) {
        await unlockVault(passphrase);
      } else {
        await initializeVault(passphrase);
      }
      setPassphrase("");
      setConfirmPassphrase("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open encrypted vault.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-dialog-title"
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
              {vaultExists ? (
                <Lock className="h-5 w-5 text-zinc-900 dark:text-zinc-100" />
              ) : (
                <Unlock className="h-5 w-5 text-zinc-900 dark:text-zinc-100" />
              )}
            </div>
            <div>
              <h2 id="vault-dialog-title" className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                {vaultExists ? "Unlock Encrypted Vault" : "Initialize Encrypted Vault"}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                PBKDF2-SHA256 + AES-256-GCM in browser IndexedDB
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVaultPromptOpen(false)}
            aria-label="Close vault dialog"
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          {vaultExists
            ? "An encrypted vault already exists in this browser. Enter your passphrase to decrypt your Ed25519 signing keys, tracked Entities, and local Agent memory. Wrong passphrases never overwrite stored data."
            : "Create a passphrase (minimum 12 characters) to encrypt Ed25519 signing seeds and private Agent journals locally in IndexedDB. Private keys never leave your browser."}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="vault-pass" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Vault Passphrase
            </label>
            <input
              id="vault-pass"
              type="password"
              autoComplete={vaultExists ? "current-password" : "new-password"}
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="At least 12 characters"
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-200"
            />
          </div>

          {!vaultExists && (
            <div>
              <label htmlFor="vault-pass-confirm" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Confirm Passphrase
              </label>
              <input
                id="vault-pass-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                placeholder="Re-enter passphrase"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-200"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            Browser storage protects data at rest via AES-GCM, while an unlocked tab holds session keys in memory. It does not match hardware-backed iOS Keychain or Android Keystore isolation.
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setVaultPromptOpen(false)}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {busy ? "Decrypting..." : vaultExists ? "Unlock Vault" : "Create Vault"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
