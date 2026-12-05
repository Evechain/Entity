import { signerFromPrivateHex } from "@evechain/bots-sdk";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { CopyButton } from "../../components/CopyButton";
import { BROWSER_TOOL_CATALOG } from "../../lib/bots/device-host";
import { isLocalHost } from "../../lib/bots/models";
import type { FeedbackPolarity } from "../../lib/bots/runtime";
import {
  EntityAgentProvisioningError,
  type ProvisioningStage,
} from "../../lib/evechain/onboarding";
import { evaluateProposal, useStudio } from "../../hooks/useStudioStore";
import type { AgentV2, Web4Right } from "../../types/evechain";

const PROVISIONING_STAGES: ProvisioningStage[] = [
  "PERSIST_DEVICE_KEY",
  "REGISTER_AGENT",
  "ENROLL_AGENT_KEY",
  "GRANT_CAPABILITY",
  "ASSIGN_AGENT",
];

export function AgentsView() {
  const {
    vaultUnlocked,
    setVaultPromptOpen,
    localAgents,
    activeAgent,
    activeAgentSnapshot,
    activeAgentChat,
    stagedProposals,
    enrolledAgents,
    createLocalAgentProfile,
    resumeLocalAgent,
    addAgentGoal,
    sendAgentMessage,
    recordAgentFeedback,
    reflectAgentHistory,
    advanceAgentLifecycle,
    compactAgentMemory,
    eraseAgentPrivateMemory,
    rebuildAgentNetworkHistory,
    removeLocalAgentProfile,
    planAgentActions,
    stageCustomProposal,
    approveStagedProposal,
    rejectStagedProposal,
    executeStagedProposal,
    modelSettings,
    policyConfig,
    browserPermissions,
    publicEntities,
    provisioningTargetEntity,
    setProvisioningTargetEntity,
    provisionAgentOnNetwork,
    activeSigner,
    activeEnv,
  } = useStudio();

  const [tab, setTab] = useState<"runtime" | "planner" | "enroll">("runtime");

  // Local Agent Creation form
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSelectedEntity, setNewSelectedEntity] = useState("");
  const [newPersonId, setNewPersonId] = useState("");
  const [newPersonalEntityId, setNewPersonalEntityId] = useState("");
  const [newGender, setNewGender] = useState<AgentV2["personality"]["gender_presentation"]>("ANDROGYNOUS");
  const [newBio, setNewBio] = useState("Careful, transparent Evechain resident Agent.");
  const [newGoal, setNewGoal] = useState("");
  const [newLifespanDays, setNewLifespanDays] = useState(365);

  // Chat & Runtime state
  const [chatInput, setChatInput] = useState("");
  const [useModelInference, setUseModelInference] = useState(false);
  const [oneTimeRemoteConsent, setOneTimeRemoteConsent] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [goalInput, setGoalInput] = useState("");
  const [feedbackInput, setFeedbackInput] = useState("");
  const [feedbackPolarity, setFeedbackPolarity] = useState<FeedbackPolarity>("LIKE");
  const [runtimeStatus, setRuntimeStatus] = useState<string | null>(null);

  // Action Planner state
  const [planObjective, setPlanObjective] = useState("");
  const [planningBusy, setPlanningBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [manualTool, setManualTool] = useState(BROWSER_TOOL_CATALOG[0]!.name);
  const [manualScope, setManualScope] = useState("browser:studio");
  const [manualArgsJson, setManualArgsJson] = useState(
    JSON.stringify(BROWSER_TOOL_CATALOG[0]!.exampleArgs, null, 2),
  );
  const [manualReason, setManualReason] = useState("Verify local tool approval flow.");

  // On-chain Provisioning state
  const [enrollPersonId, setEnrollPersonId] = useState("");
  const [enrollPersonalEntityId, setEnrollPersonalEntityId] = useState("");
  const [enrollDisplayName, setEnrollDisplayName] = useState("");
  const [enrollGender, setEnrollGender] =
    useState<AgentV2["personality"]["gender_presentation"]>("ANDROGYNOUS");
  const [enrollBio, setEnrollBio] = useState("Careful, useful resident Agent.");
  const [enrollRights, setEnrollRights] = useState<Web4Right[]>(["READ", "ACT"]);
  const [enrollUseActiveAsParticipant, setEnrollUseActiveAsParticipant] = useState(true);
  const [enrollParticipantSeed, setEnrollParticipantSeed] = useState("");
  const [enrollControllerSeed, setEnrollControllerSeed] = useState("");
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollStages, setEnrollStages] = useState<Record<ProvisioningStage, "PENDING" | "RUNNING" | "DONE" | "FAILED">>({
    PERSIST_DEVICE_KEY: "PENDING",
    REGISTER_AGENT: "PENDING",
    ENROLL_AGENT_KEY: "PENDING",
    GRANT_CAPABILITY: "PENDING",
    ASSIGN_AGENT: "PENDING",
  });
  const [enrollError, setEnrollError] = useState<{
    message: string;
    agentId?: string;
    failedStage?: string;
  } | null>(null);
  const [enrollSuccess, setEnrollSuccess] = useState<string | null>(null);

  const isRemoteEndpoint = (() => {
    try {
      const url = new URL(modelSettings.baseUrl);
      return !isLocalHost(url.hostname);
    } catch {
      return true;
    }
  })();

  const handleCreateLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatError(null);
    if (!newName.trim() || !newSelectedEntity.trim()) {
      setChatError("Display name and Selected Entity ID are required.");
      return;
    }
    const pronouns =
      newGender === "FEMININE"
        ? ["she", "her"]
        : newGender === "MASCULINE"
          ? ["he", "him"]
          : ["they", "them"];
    await createLocalAgentProfile({
      displayName: newName,
      personId: newPersonId,
      personalEntityId: newPersonalEntityId,
      selectedEntityId: newSelectedEntity,
      genderPresentation: newGender,
      pronouns,
      biography: newBio,
      expectedLifespanDays: newLifespanDays,
      initialGoal: newGoal,
    });
    setCreating(false);
    setNewName("");
    setNewGoal("");
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatBusy) return;
    setChatBusy(true);
    setChatError(null);
    try {
      const text = chatInput;
      setChatInput("");
      await sendAgentMessage(
        text,
        useModelInference,
        oneTimeRemoteConsent || modelSettings.allowRemoteInference,
      );
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Agent interaction failed");
    } finally {
      setChatBusy(false);
    }
  };

  const handlePlanActions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planObjective.trim() || planningBusy) return;
    setPlanningBusy(true);
    setPlanError(null);
    try {
      await planAgentActions(
        planObjective,
        oneTimeRemoteConsent || modelSettings.allowRemoteInference,
      );
      setPlanObjective("");
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : "Action planning failed");
    } finally {
      setPlanningBusy(false);
    }
  };

  const handleStageManual = (e: React.FormEvent) => {
    e.preventDefault();
    setPlanError(null);
    try {
      const parsed = JSON.parse(manualArgsJson) as Record<string, never>;
      stageCustomProposal(manualTool, manualScope, parsed, manualReason);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : "Invalid JSON arguments");
    }
  };

  const handleProvisionOnChain = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnrollError(null);
    setEnrollSuccess(null);
    if (!provisioningTargetEntity) {
      setEnrollError({ message: "Select a Public Active Entity first." });
      return;
    }
    if (!enrollPersonId.trim() || !enrollPersonalEntityId.trim() || !enrollDisplayName.trim()) {
      setEnrollError({
        message: "Person ID, Personal Entity ID, and Agent Display Name are required.",
      });
      return;
    }

    setEnrollStages({
      PERSIST_DEVICE_KEY: "PENDING",
      REGISTER_AGENT: "PENDING",
      ENROLL_AGENT_KEY: "PENDING",
      GRANT_CAPABILITY: "PENDING",
      ASSIGN_AGENT: "PENDING",
    });

    setEnrollBusy(true);
    try {
      const participantSigner = enrollUseActiveAsParticipant
        ? activeSigner
        : await signerFromPrivateHex(enrollParticipantSeed.trim());
      if (!participantSigner) {
        throw new Error("Provide or unlock a valid Participant Personal Entity signer.");
      }
      if (!enrollControllerSeed.trim()) {
        throw new Error("Selected Entity Controller signer seed is required for RegisterAgent and EnrollAgentKey.");
      }
      const entityControllerSigner = await signerFromPrivateHex(enrollControllerSeed.trim());
      const pronouns =
        enrollGender === "FEMININE"
          ? ["she", "her"]
          : enrollGender === "MASCULINE"
            ? ["he", "him"]
            : ["they", "them"];

      const res = await provisionAgentOnNetwork({
        selectedEntity: provisioningTargetEntity,
        personId: enrollPersonId,
        personalEntityId: enrollPersonalEntityId,
        participantSigner,
        entityControllerSigner,
        displayName: enrollDisplayName,
        genderPresentation: enrollGender,
        pronouns,
        biography: enrollBio,
        expectedLifespanDays: 365,
        requestedRights: enrollRights,
        allowedEntityActions: [],
        onStageChange: (stage, status) => {
          setEnrollStages((prev) => ({
            ...prev,
            [stage]: status === "START" ? "RUNNING" : "DONE",
          }));
        },
      });
      setEnrollControllerSeed("");
      setEnrollParticipantSeed("");
      setEnrollSuccess(
        `Provisioned ${res.agentId} on-network (assignment ${res.assignmentId}, custody=${res.keyCustody}).`,
      );
    } catch (err) {
      if (err instanceof EntityAgentProvisioningError) {
        setEnrollStages((prev) => ({ ...prev, [err.failedStage]: "FAILED" }));
        setEnrollError({
          message: err.message,
          agentId: err.agentId,
          failedStage: err.failedStage,
        });
      } else {
        setEnrollError({
          message: err instanceof Error ? err.message : "Agent provisioning failed",
        });
      }
    } finally {
      setEnrollBusy(false);
    }
  };

  if (!vaultUnlocked) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <Lock className="mx-auto h-6 w-6 text-amber-600" />
        <h1 className="mt-3 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
          Encrypted Vault Required for Resident Agents
        </h1>
        <p className="mx-auto mt-1 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
          Resident Agent profiles, Ed25519 device keys, and hash-linked memory journals are stored exclusively in your encrypted IndexedDB vault.
        </p>
        <button
          type="button"
          onClick={() => setVaultPromptOpen(true)}
          className="mt-4 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
        >
          Unlock or Create Vault
        </button>
      </div>
    );
  }

  const isEnrolled = activeAgent ? Boolean(enrolledAgents[activeAgent.agent_id]) : false;
  const activeEnrollment = activeAgent ? enrolledAgents[activeAgent.agent_id] : undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Resident Agents &amp; Tool Approvals
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Operate the Evechain Bots runtime, condition base inference models with local Agent identity, review action proposals, and execute multi-signer on-network enrollment.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
          {(
            [
              { id: "runtime", label: "Runtime & Chat" },
              { id: "planner", label: `Action Planner (${stagedProposals.length})` },
              { id: "enroll", label: "On-Chain Enrollment" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.id
                  ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Agent Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Local Profiles:</span>
          {localAgents.map((agent) => {
            const selected = activeAgent?.agent_id === agent.agent_id;
            const enrolled = Boolean(enrolledAgents[agent.agent_id]);
            return (
              <button
                key={agent.agent_id}
                type="button"
                onClick={() => void resumeLocalAgent(agent.agent_id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  selected
                    ? "border-zinc-950 bg-zinc-950 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                    : "border-zinc-200 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                {agent.display_name} · {enrolled ? "Enrolled" : "Local-only"}
              </button>
            );
          })}
          {localAgents.length === 0 && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400">None yet</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{creating ? "Cancel" : "New Local Agent"}</span>
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreateLocal}
          className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Create Local Resident Agent Profile
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Generates a device-local Ed25519 Agent keypair and initializes an encrypted hash-linked journal. This creates a local-only profile (not yet enrolled on Evechain Core).
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Display Name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Mira"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Selected Entity ID
              </label>
              <input
                type="text"
                required
                value={newSelectedEntity}
                onChange={(e) => setNewSelectedEntity(e.target.value)}
                placeholder="ent_..."
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Gender Presentation
              </label>
              <select
                value={newGender}
                onChange={(e) =>
                  setNewGender(e.target.value as AgentV2["personality"]["gender_presentation"])
                }
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="ANDROGYNOUS">ANDROGYNOUS</option>
                <option value="FEMININE">FEMININE</option>
                <option value="MASCULINE">MASCULINE</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Person ID (optional)
              </label>
              <input
                type="text"
                value={newPersonId}
                onChange={(e) => setNewPersonId(e.target.value)}
                placeholder="per_... (auto if blank)"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Personal Entity ID (optional)
              </label>
              <input
                type="text"
                value={newPersonalEntityId}
                onChange={(e) => setNewPersonalEntityId(e.target.value)}
                placeholder="ent_... (auto if blank)"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Expected Lifespan (days)
              </label>
              <input
                type="number"
                min={1}
                value={newLifespanDays}
                onChange={(e) => setNewLifespanDays(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Biography
              </label>
              <input
                type="text"
                value={newBio}
                onChange={(e) => setNewBio(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Initial Goal (optional)
              </label>
              <input
                type="text"
                value={newGoal}
                onChange={(e) => setNewGoal(e.target.value)}
                placeholder="Help organize Entity tasks"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
            >
              Create Local Agent
            </button>
          </div>
        </form>
      )}

      {tab === "runtime" && (
        !activeAgent ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            Create or select a local Agent profile above to interact with the resident runtime.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Left: Chat & Observation + Feedback */}
            <div className="space-y-6 lg:col-span-2">
              <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      {activeAgent.display_name} · Interaction &amp; Inference
                    </h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono">{activeAgent.agent_id}</span>
                      <span aria-hidden="true">·</span>
                      <span className={isEnrolled ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                        {isEnrolled ? `On-chain enrolled (${activeEnrollment?.assignmentId})` : "Local-only profile"}
                      </span>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={useModelInference}
                      onChange={(e) => setUseModelInference(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Invoke configured model ({modelSettings.modelId || "unconfigured"})</span>
                  </label>
                </div>

                {useModelInference && isRemoteEndpoint && (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    <div className="font-semibold">Remote Inference Privacy Notice</div>
                    <p className="mt-1">
                      Your configured model endpoint (<code className="font-mono">{modelSettings.baseUrl}</code>) is remote.
                      Sending Agent identity, recent structured events, or memory summaries crosses the local device boundary. Private signing seeds are never included.
                    </p>
                    {!modelSettings.allowRemoteInference && (
                      <label className="mt-2 flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={oneTimeRemoteConsent}
                          onChange={(e) => setOneTimeRemoteConsent(e.target.checked)}
                          className="h-4 w-4 rounded"
                        />
                        <span>I explicitly consent to sending Agent context to this remote inference provider</span>
                      </label>
                    )}
                  </div>
                )}

                <div className="mt-4 h-72 space-y-3 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                  {activeAgentChat.length === 0 ? (
                    <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      Send an observation or request below. Every message runs <code className="font-mono">ResidentAgentEngine.observe()</code> and appends hash-chained events to your encrypted journal.
                    </div>
                  ) : (
                    activeAgentChat.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-lg p-3 text-xs ${
                          msg.role === "owner"
                            ? "ml-8 border border-zinc-200 bg-white text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
                            : "mr-8 border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="font-semibold">
                            {msg.role === "owner" ? "Owner" : activeAgent.display_name}
                          </span>
                          <span className="font-mono">
                            {msg.boundary ? `${msg.boundary}${msg.modelUsed ? ` · ${msg.modelUsed}` : ""}` : ""}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      </div>
                    ))
                  )}
                </div>

                {chatError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                    {chatError}
                  </div>
                )}

                <form onSubmit={handleSendChat} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send an observation or message to the Agent..."
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                  />
                  <button
                    type="submit"
                    disabled={chatBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{chatBusy ? "Running..." : "Send"}</span>
                  </button>
                </form>

                <p className="mt-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Runtime adaptation note: recording feedback, updating goals, or conditioning a prompt adapts local Agent state and self-model vectors; it does not fine-tune or modify base model weights.
                </p>
              </section>

              {/* Recent Structured Events */}
              <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    Encrypted Event Journal ({activeAgentSnapshot?.events.length ?? 0} events ·{" "}
                    {activeAgentSnapshot?.semantic_summaries.length ?? 0} compacted summaries)
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void reflectAgentHistory().then(() => setRuntimeStatus("Reflected on recent history."))}
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      Reflect
                    </button>
                    <button
                      type="button"
                      onClick={() => void advanceAgentLifecycle().then(() => setRuntimeStatus("Evaluated lifecycle stage."))}
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      Lifecycle
                    </button>
                    <button
                      type="button"
                      onClick={() => void compactAgentMemory().then(() => setRuntimeStatus("Compacted older events into summary."))}
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      Compact
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void rebuildAgentNetworkHistory()
                          .then((n) => setRuntimeStatus(`Rebuilt ${n} committed network reference event(s).`))
                          .catch((err) => setRuntimeStatus(err instanceof Error ? err.message : "Rebuild failed"))
                      }
                      className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      Sync Committed History
                    </button>
                  </div>
                </div>

                {runtimeStatus && (
                  <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{runtimeStatus}</p>
                )}

                <div className="mt-4 max-h-64 space-y-2 overflow-y-auto border-t border-zinc-200 pt-3 dark:border-zinc-800">
                  {(activeAgentSnapshot?.events ?? []).slice(-15).reverse().map((ev) => (
                    <div
                      key={ev.event_id}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          #{ev.sequence} {ev.kind}
                        </span>
                        <span className="text-zinc-400">{ev.hash.slice(0, 12)}…</span>
                      </div>
                      <pre className="mt-1 overflow-x-auto font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                        {JSON.stringify(ev.payload)}
                      </pre>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Right: Self-Model, Personality, Goals, Feedback & Memory Controls */}
            <aside className="space-y-4">
              <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  <Cpu className="h-4 w-4" />
                  <span>Runtime &amp; Self-Model</span>
                </div>
                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">Life Stage / Mode</dt>
                    <dd className="font-mono">
                      {activeAgent.runtime_state.life_stage} · {activeAgent.runtime_state.mode}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">Stability / Confidence</dt>
                    <dd className="font-mono tabular-nums">
                      {activeAgent.self_model.stability.toFixed(3)} / {activeAgent.self_model.self_confidence.toFixed(3)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">Drift</dt>
                    <dd className="font-mono tabular-nums">{activeAgent.self_model.drift.toFixed(3)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">Event Sequence</dt>
                    <dd className="font-mono tabular-nums">{activeAgent.event_sequence}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500 dark:text-zinc-400">Compute / Attention</dt>
                    <dd className="font-mono tabular-nums">
                      {activeAgent.runtime_state.compute_budget} / {activeAgent.runtime_state.attention_budget.toFixed(2)}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-200 pt-3 text-[11px] dark:border-zinc-800">
                  <span className="truncate font-mono text-zinc-500">
                    Key: {activeAgent.public_key_hex.slice(0, 14)}…
                  </span>
                  <CopyButton value={activeAgent.public_key_hex} label="Copy" />
                </div>
              </section>

              <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Goals ({activeAgent.goals.length})
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                  {activeAgent.goals.map((g) => (
                    <li key={g.goal_id} className="rounded-md bg-zinc-50 px-2.5 py-1.5 dark:bg-zinc-950">
                      {g.description} <span className="font-mono text-zinc-400">({g.weight.toFixed(1)})</span>
                    </li>
                  ))}
                  {activeAgent.goals.length === 0 && (
                    <li className="text-zinc-500 dark:text-zinc-400">No goals defined yet.</li>
                  )}
                </ul>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!goalInput.trim()) return;
                    void addAgentGoal(goalInput).then(() => setGoalInput(""));
                  }}
                  className="mt-3 flex gap-2"
                >
                  <input
                    type="text"
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    placeholder="Add goal..."
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
                  >
                    Add
                  </button>
                </form>
              </section>

              <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Runtime Feedback
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!feedbackInput.trim()) return;
                    void recordAgentFeedback(feedbackInput, feedbackPolarity).then(() =>
                      setFeedbackInput(""),
                    );
                  }}
                  className="mt-2 space-y-2"
                >
                  <input
                    type="text"
                    value={feedbackInput}
                    onChange={(e) => setFeedbackInput(e.target.value)}
                    placeholder="e.g. careful verification"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <div className="flex gap-2">
                    <select
                      value={feedbackPolarity}
                      onChange={(e) => setFeedbackPolarity(e.target.value as FeedbackPolarity)}
                      className="flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      <option value="LIKE">LIKE</option>
                      <option value="DISLIKE">DISLIKE</option>
                      <option value="FEAR">FEAR</option>
                      <option value="NEUTRAL">NEUTRAL</option>
                    </select>
                    <button
                      type="submit"
                      className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
                    >
                      Record
                    </button>
                  </div>
                </form>
                <div className="mt-3 space-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <div>Likes: {activeAgent.personality.likes.join(", ") || "—"}</div>
                  <div>Dislikes: {activeAgent.personality.dislikes.join(", ") || "—"}</div>
                  <div>Fears: {activeAgent.personality.fears.join(", ") || "—"}</div>
                </div>
              </section>

              <section className="rounded-xl border border-red-200 bg-white p-5 dark:border-red-900/40 dark:bg-zinc-900">
                <h3 className="text-xs font-semibold text-red-700 dark:text-red-400">
                  Memory &amp; Profile Destruction
                </h3>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Local private thoughts cannot be reconstructed from the Evechain network after erasure. Only committed on-network events can be re-referenced.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void eraseAgentPrivateMemory()}
                    className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-950/30"
                  >
                    Erase Private Memory
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeLocalAgentProfile(activeAgent.agent_id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Remove Profile</span>
                  </button>
                </div>
              </section>
            </aside>
          </div>
        )
      )}

      {tab === "planner" && (
        !activeAgent ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            Create or select a local Agent profile first to plan and approve browser tool actions.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  <Sparkles className="h-4 w-4" />
                  <span>Ask Agent to Plan an Action (planWithModel)</span>
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Model proposals are parsed strictly against enabled browser tools. Effective risk is enforced by <code className="font-mono">evaluateProposal</code> regardless of model-supplied risk labels.
                </p>

                <form onSubmit={handlePlanActions} className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={planObjective}
                    onChange={(e) => setPlanObjective(e.target.value)}
                    placeholder="e.g. Draft a local note summarizing my Sandbox Entities"
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <button
                    type="submit"
                    disabled={planningBusy}
                    className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 whitespace-nowrap"
                  >
                    {planningBusy ? "Planning..." : "Generate Action Plan"}
                  </button>
                </form>

                {planError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                    {planError}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Staged Proposals &amp; Owner Approval Queue
                </h2>
                {stagedProposals.length === 0 ? (
                  <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                    No action proposals staged yet. Generate a plan via your configured model or stage a test proposal on the right.
                  </div>
                ) : (
                  stagedProposals.map((item) => {
                    const decision = evaluateProposal(
                      item.proposal,
                      {
                        tools: new Set(BROWSER_TOOL_CATALOG.map((t) => t.name)),
                        max_compute_units: 1000,
                        max_storage_bytes: 512 * 1024,
                        allow_background: false,
                        allow_microphone: false,
                        allow_notifications: browserPermissions.allowNotifications,
                        allow_outbound_calls: false,
                        allow_external_network: browserPermissions.allowExternalNetwork,
                      },
                      policyConfig,
                      item.approval,
                    );
                    const expired = item.proposal.expires_at_ms <= Date.now();
                    return (
                      <div
                        key={item.proposal.proposal_id}
                        className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                              {item.proposal.tool}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                              <span>Scope: {item.proposal.resource_scope}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                                Effective Risk: {decision.effectiveRisk}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">
                                {expired ? "Expired" : `Expires ${new Date(item.proposal.expires_at_ms).toLocaleTimeString()}`}
                              </span>
                            </div>
                          </div>
                          <div className="font-mono text-[11px] text-zinc-400">
                            hash {item.proposalHash.slice(0, 12)}…
                          </div>
                        </div>

                        <p className="mt-2 text-xs text-zinc-700 dark:text-zinc-300">{item.proposal.reason}</p>
                        <pre className="mt-2 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                          {JSON.stringify(item.proposal.arguments, null, 2)}
                        </pre>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                          <span className="text-xs text-zinc-600 dark:text-zinc-400">{decision.reason}</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => approveStagedProposal(item.proposal.proposal_id)}
                              disabled={expired}
                              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            >
                              {item.approval?.approved ? "Approved (Bound)" : "Approve Exact Hash"}
                            </button>
                            <button
                              type="button"
                              onClick={() => rejectStagedProposal(item.proposal.proposal_id)}
                              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => void executeStagedProposal(item.proposal.proposal_id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
                            >
                              <Play className="h-3 w-3" />
                              <span>Execute</span>
                            </button>
                          </div>
                        </div>

                        {item.executionResult && (
                          <div
                            className={`mt-3 rounded-lg border p-3 text-xs ${
                              item.executionResult.executed
                                ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200"
                                : "border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"
                            }`}
                          >
                            <div className="font-semibold">
                              {item.executionResult.executed ? "Executed" : "Denied / Failed"}:{" "}
                              {item.executionResult.error || item.executionResult.reason}
                            </div>
                            {item.executionResult.output !== undefined && (
                              <pre className="mt-1 font-mono text-[11px]">
                                {JSON.stringify(item.executionResult.output, null, 2)}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </section>
            </div>

            <aside className="space-y-4">
              <form
                onSubmit={handleStageManual}
                className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Stage Browser Tool Proposal
                </h3>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Registered Browser Tool
                    </label>
                    <select
                      value={manualTool}
                      onChange={(e) => {
                        const t = e.target.value;
                        setManualTool(t);
                        const found = BROWSER_TOOL_CATALOG.find((item) => item.name === t);
                        if (found) setManualArgsJson(JSON.stringify(found.exampleArgs, null, 2));
                      }}
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      {BROWSER_TOOL_CATALOG.map((item) => (
                        <option key={item.name} value={item.name}>
                          {item.name} ({item.defaultRisk})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Resource Scope
                    </label>
                    <input
                      type="text"
                      value={manualScope}
                      onChange={(e) => setManualScope(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Arguments (JSON)
                    </label>
                    <textarea
                      rows={4}
                      value={manualArgsJson}
                      onChange={(e) => setManualArgsJson(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white p-2 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Reason
                    </label>
                    <input
                      type="text"
                      value={manualReason}
                      onChange={(e) => setManualReason(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
                  >
                    Stage Proposal for Approval
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-zinc-200 bg-white p-5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                <div className="font-semibold text-zinc-950 dark:text-zinc-50">
                  Browser Capability Boundary
                </div>
                <p className="mt-1.5">
                  Local approval never grants Evechain Core network permissions. Native phone calls, silent background execution, and third-party messenger access are not available in web browsers.
                </p>
              </div>
            </aside>
          </div>
        )
      )}

      {tab === "enroll" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleProvisionOnChain}
            className="space-y-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-2"
          >
            <div>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                On-Network Agent Provisioning (provisionEntityAgentForDevice)
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Executes the multi-transaction Evechain enrollment sequence across three distinct cryptographic keys: a newly generated Device Agent key, the Selected Entity Controller signer, and the Participant Personal Entity signer.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Selected Public Active Entity
                </label>
                <select
                  value={provisioningTargetEntity?.entity.entity_id ?? ""}
                  onChange={(e) => {
                    const found = publicEntities.find((item) => item.entity.entity_id === e.target.value);
                    setProvisioningTargetEntity(found ?? null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="">
                    {publicEntities.length === 0
                      ? "Scan Public Directory in Entities tab first..."
                      : "Select a public Entity..."}
                  </option>
                  {publicEntities.map((m) => (
                    <option key={m.entity.entity_id} value={m.entity.entity_id}>
                      {m.entity.name} ({m.entity.entity_id})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Agent Display Name
                </label>
                <input
                  type="text"
                  required
                  value={enrollDisplayName}
                  onChange={(e) => setEnrollDisplayName(e.target.value)}
                  placeholder="Mira"
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Gender Presentation
                </label>
                <select
                  value={enrollGender}
                  onChange={(e) =>
                    setEnrollGender(e.target.value as AgentV2["personality"]["gender_presentation"])
                  }
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="ANDROGYNOUS">ANDROGYNOUS</option>
                  <option value="FEMININE">FEMININE</option>
                  <option value="MASCULINE">MASCULINE</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Participant Person ID
                </label>
                <input
                  type="text"
                  required
                  value={enrollPersonId}
                  onChange={(e) => setEnrollPersonId(e.target.value)}
                  placeholder="per_..."
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Participant Personal Entity ID
                </label>
                <input
                  type="text"
                  required
                  value={enrollPersonalEntityId}
                  onChange={(e) => setEnrollPersonalEntityId(e.target.value)}
                  placeholder="ent_..."
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Biography
                </label>
                <input
                  type="text"
                  value={enrollBio}
                  onChange={(e) => setEnrollBio(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Capability Grant Rights on Participant Personal Entity
                </div>
                <div className="mt-2 flex flex-wrap gap-3">
                  {(["READ", "WRITE", "OWN", "ACT"] as Web4Right[]).map((right) => (
                    <label key={right} className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={enrollRights.includes(right)}
                        onChange={(e) =>
                          setEnrollRights((prev) =>
                            e.target.checked ? [...prev, right] : prev.filter((r) => r !== right),
                          )
                        }
                        className="h-4 w-4 rounded"
                      />
                      <span className="font-mono">{right}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div>
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Participant Personal Entity Signer (signs GrantCapability &amp; AssignAgent)
                </div>
                <label className="mt-2 flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={enrollUseActiveAsParticipant}
                    onChange={(e) => setEnrollUseActiveAsParticipant(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>
                    Use active Vault Signer ({activeSigner ? activeSigner.public_key_hex.slice(0, 14) + "…" : "none"})
                  </span>
                </label>
                {!enrollUseActiveAsParticipant && (
                  <input
                    type="password"
                    value={enrollParticipantSeed}
                    onChange={(e) => setEnrollParticipantSeed(e.target.value)}
                    placeholder="32-byte Ed25519 participant seed (held in memory only for signing)"
                    className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Selected Entity Controller Signer (signs RegisterAgent &amp; EnrollAgentKey)
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Only the Entity controller holds authority to register and enroll keys for the Entity. Never ask ordinary participants for an Entity controller&apos;s private key. Used transiently in memory to sign and immediately cleared.
                </p>
                <input
                  type="password"
                  value={enrollControllerSeed}
                  onChange={(e) => setEnrollControllerSeed(e.target.value)}
                  placeholder="Entity controller 32-byte Ed25519 hex seed (cleared immediately after submission)"
                  className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>

            {enrollError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    Provisioning Interrupted{enrollError.failedStage ? ` at ${enrollError.failedStage}` : ""}
                  </span>
                </div>
                <p className="mt-1">{enrollError.message}</p>
                {enrollError.agentId && (
                  <p className="mt-1 font-mono">
                    Agent ID {enrollError.agentId} key was persisted first. Inspect core ledger state before retrying; preceding stages may already be committed.
                  </p>
                )}
              </div>
            )}

            {enrollSuccess && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{enrollSuccess}</span>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={enrollBusy || !activeEnv.apiUrl.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{enrollBusy ? "Executing Provisioning Sequence..." : "Provision & Enroll Agent on Network"}</span>
            </button>
          </form>

          <aside className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
              Non-Atomic Provisioning Stages
            </h3>
            <ol className="mt-4 space-y-3 text-xs">
              {PROVISIONING_STAGES.map((stage, idx) => {
                const st = enrollStages[stage];
                return (
                  <li
                    key={stage}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <span className="font-mono">
                      0{idx + 1}. {stage}
                    </span>
                    <span
                      className={`font-medium ${
                        st === "DONE"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : st === "FAILED"
                            ? "text-red-600 dark:text-red-400"
                            : st === "RUNNING"
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-zinc-400"
                      }`}
                    >
                      {st}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Because provisioning submits four separate signed transactions after key persistence, partial failures are never rolled back automatically by Core.
              </span>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
