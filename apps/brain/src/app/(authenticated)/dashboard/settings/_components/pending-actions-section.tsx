import Link from "next/link";
import { Inbox } from "lucide-react";

export function PendingActionsSection() {
  return (
    <div className="flex flex-col gap-3 border-t border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Inbox className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
            PENDING ACTIONS
          </h3>
          <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
            Cancel a pending action from the approval inbox. Final approval
            decisions stay in Mission Control.
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/approvals"
        className="aegis-clip-sm inline-flex min-h-11 shrink-0 items-center justify-center border border-line px-3 font-mono text-[10px] tracking-[0.12em] text-foreground transition-colors hover:border-signal hover:text-signal"
      >
        OPEN APPROVAL INBOX →
      </Link>
    </div>
  );
}
