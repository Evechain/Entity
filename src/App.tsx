import { Shell } from "./components/Shell";
import { VaultGateDialog } from "./components/VaultGateDialog";
import { ActivityView } from "./features/activity/ActivityView";
import { AgentsView } from "./features/agents/AgentsView";
import { CreateEntityView } from "./features/entities/CreateEntityView";
import { EntitiesView } from "./features/entities/EntitiesView";
import { NetworkView } from "./features/network/NetworkView";
import { OverviewView } from "./features/overview/OverviewView";
import { SettingsView } from "./features/settings/SettingsView";
import { StudioProvider, useStudio } from "./hooks/useStudioStore";

function StudioRouter() {
  const { activeSection } = useStudio();

  switch (activeSection) {
    case "overview":
      return <OverviewView />;
    case "entities":
      return <EntitiesView />;
    case "create-entity":
      return <CreateEntityView />;
    case "agents":
      return <AgentsView />;
    case "activity":
      return <ActivityView />;
    case "network":
      return <NetworkView />;
    case "settings":
      return <SettingsView />;
  }
}

export default function App() {
  return (
    <StudioProvider>
      <Shell>
        <StudioRouter />
      </Shell>
      <VaultGateDialog />
    </StudioProvider>
  );
}
