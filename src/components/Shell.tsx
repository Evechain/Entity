import {
  Activity,
  Bot,
  Boxes,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  PlusSquare,
  Settings,
  Sun,
  Unlock,
  X,
} from "lucide-react";
import { useState } from "react";
import { useStudio, type NavSection } from "../hooks/useStudioStore";
import type { EnvironmentId } from "../types/evechain";

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "entities", label: "Entities", icon: Boxes },
  { id: "create-entity", label: "Create Entity", icon: PlusSquare },
  { id: "agents", label: "Agents", icon: Bot },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "network", label: "Network", icon: Globe },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const {
    activeSection,
    setActiveSection,
    activeEnvId,
    setActiveEnvId,
    activeEnv,
    vaultExists,
    vaultUnlocked,
    setVaultPromptOpen,
    lockVault,
    activeIdentity,
    theme,
    setTheme,
  } = useStudio();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0]!;

  const envStatusLabel =
    activeEnv.connectionState === "CONNECTED"
      ? `Connected · ${activeEnv.networkInfo?.network_id ?? activeEnvId}`
      : activeEnv.connectionState === "UNCONFIGURED"
        ? "Unconfigured"
        : activeEnv.connectionState === "ERROR" || activeEnv.connectionState === "INCOMPATIBLE" || activeEnv.connectionState === "MISMATCHED_NETWORK"
          ? "Connection issue"
          : "Disconnected";

  const envToneClass =
    activeEnv.connectionState === "CONNECTED"
      ? "text-emerald-700 dark:text-emerald-400"
      : activeEnv.connectionState === "ERROR" ||
          activeEnv.connectionState === "INCOMPATIBLE" ||
          activeEnv.connectionState === "MISMATCHED_NETWORK"
        ? "text-red-700 dark:text-red-400"
        : "text-zinc-500 dark:text-zinc-400";

  const cycleTheme = () => {
    const next = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    setTheme(next);
  };

  const renderNavContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="px-2 pb-5 pt-1">
          <button
            type="button"
            onClick={() => {
              setActiveSection("overview");
              onNavigate?.();
            }}
            className="text-left text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap"
          >
            Evechain Entity Studio
          </button>
        </div>

        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  onNavigate?.();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-50"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="px-2">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Environment</div>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
            {(["SANDBOX", "BETA", "LIVE"] as EnvironmentId[]).map((env) => (
              <button
                key={env}
                type="button"
                onClick={() => void setActiveEnvId(env)}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  activeEnvId === env
                    ? env === "LIVE"
                      ? "bg-red-600 text-white"
                      : "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                    : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {env}
              </button>
            ))}
          </div>
          <p className={`mt-1.5 truncate text-xs ${envToneClass}`}>{envStatusLabel}</p>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {vaultUnlocked ? (
                <Unlock className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-amber-600" />
              )}
              {vaultUnlocked ? "Vault Unlocked" : vaultExists ? "Vault Locked" : "No Vault"}
            </span>
            {vaultUnlocked ? (
              <button
                type="button"
                onClick={lockVault}
                className="text-xs font-medium text-zinc-600 underline-offset-2 hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                Lock
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setVaultPromptOpen(true)}
                className="text-xs font-medium text-zinc-950 underline-offset-2 hover:underline dark:text-zinc-100"
              >
                {vaultExists ? "Unlock" : "Setup"}
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-mono">
              {activeIdentity
                ? `${activeIdentity.label} · ${activeIdentity.public_key_hex.slice(0, 10)}…`
                : "No active Ed25519 key"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:block">
          <div className="sticky top-0 h-screen overflow-y-auto">{renderNavContent()}</div>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-zinc-950/50"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-50 w-72 max-w-[85vw] border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center justify-end p-2">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="h-[calc(100vh-3.25rem)] overflow-y-auto">
                {renderNavContent(() => setMobileNavOpen(false))}
              </div>
            </div>
          </div>
        )}

        {/* Main Content Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-zinc-200 bg-white/95 px-4 backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-950/95 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="truncate font-semibold text-zinc-950 dark:text-zinc-50">
                  {currentNav.label}
                </span>
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                  /
                </span>
                <span
                  className={`truncate font-mono text-xs ${
                    activeEnvId === "LIVE"
                      ? "font-semibold text-red-600 dark:text-red-400"
                      : "text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  {activeEnvId}
                  {activeEnv.networkInfo?.network_id ? ` (${activeEnv.networkInfo.network_id})` : ""}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={cycleTheme}
                title={`Theme: ${theme}`}
                aria-label={`Switch theme (current: ${theme})`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 whitespace-nowrap shrink-0"
              >
                {theme === "dark" ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Sun className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline capitalize">{theme}</span>
              </button>

              {activeSection !== "create-entity" ? (
                <button
                  type="button"
                  onClick={() => setActiveSection("create-entity")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 whitespace-nowrap shrink-0"
                >
                  <PlusSquare className="h-3.5 w-3.5" />
                  <span>Create Entity</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSection("network")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 whitespace-nowrap shrink-0"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Network</span>
                </button>
              )}
            </div>
          </header>

          {activeEnvId === "LIVE" && (
            <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 sm:px-6">
              LIVE network selected. Write operations submit real signed transactions and require explicit confirmation.
            </div>
          )}

          <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
