import { Box, LockKeyhole, ScrollText, ShieldCheck } from "lucide-react";

export function GuardianStatusStrip() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-b border-line bg-panel px-4 py-2 font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
      <span
        className="flex items-center gap-1.5 text-verified"
        title="Custody is enforced by Guardian; this Brain holds only a scoped token."
      >
        <ShieldCheck className="size-3" aria-hidden="true" />
        GUARDIAN-ENFORCED
      </span>
      <span
        className="hidden items-center gap-1.5 sm:flex"
        title="Provider credentials are held by Guardian, never by this Brain"
      >
        <LockKeyhole className="size-3" aria-hidden="true" />
        CREDENTIALS SEALED
      </span>
      <span
        className="hidden items-center gap-1.5 sm:flex"
        title="Guardian applies policy ceilings and approvals before any provider call"
      >
        <Box className="size-3" aria-hidden="true" />
        POLICY ENFORCED
      </span>
      <span
        className="flex items-center gap-1.5"
        title="Guardian maintains the signed, hash-chained ledger. This strip describes the custody model, not live ledger status."
      >
        <ScrollText className="size-3" aria-hidden="true" />
        SIGNED BY GUARDIAN
      </span>
    </div>
  );
}
