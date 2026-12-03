import { ShieldCheck } from "lucide-react";
import { AutonomyResetSection } from "./autonomy-reset-section";
import { CapabilityRevocationSection } from "./capability-revocation-section";
import { PendingActionsSection } from "./pending-actions-section";
import { ProviderConnectionsSection } from "./provider-connections-section";

export function GuardianRevocationPanel() {
  return (
    <section
      aria-labelledby="guardian-revocation-heading"
      className="aegis-clip border border-line bg-panel"
    >
      <div className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <h2
          id="guardian-revocation-heading"
          className="flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.16em] text-foreground"
        >
          <ShieldCheck className="size-4 text-verified" aria-hidden="true" />
          GUARDIAN REVOCATION
        </h2>
        <span className="aegis-clip-sm w-fit border border-line px-2 py-1 font-mono text-[9px] tracking-[0.12em] text-muted-foreground">
          REVOCATION:WRITE · NO APPROVAL AUTHORITY
        </span>
      </div>

      <PendingActionsSection />
      <AutonomyResetSection />
      <ProviderConnectionsSection />
      <CapabilityRevocationSection />
    </section>
  );
}
