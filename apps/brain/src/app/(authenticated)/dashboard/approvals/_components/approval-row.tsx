import moment from "moment";
import { ExternalLink } from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { RouterOutputs } from "~/clients/trpc";
import { CancelApprovalButton } from "./cancel-approval-button";

type Approval = RouterOutputs["trust"]["pendingApprovals"]["items"][number];

const RISK_TONES: Record<string, string> = {
  low: "border-verified/40 text-verified",
  medium: "border-chart-4/40 text-chart-4",
  high: "border-signal/50 text-signal",
  critical: "border-destructive/50 text-destructive",
};

function truncate(value: string, size = 12): string {
  return value.length <= size * 2 + 1
    ? value
    : `${value.slice(0, size)}…${value.slice(-size)}`;
}

interface ApprovalRowProps {
  approval: Approval;
  missionControlUrl: string;
}

export function ApprovalRow({ approval, missionControlUrl }: ApprovalRowProps) {
  return (
    <div className="grid grid-cols-1 gap-3 border-b border-line px-4 py-4 last:border-b-0 md:grid-cols-[5.5rem_minmax(0,1fr)_7rem_9rem_auto] md:items-center md:gap-4">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground md:hidden">
          RISK
        </span>
        <span
          className={cn(
            "aegis-clip-sm inline-flex border px-2 py-1 font-mono text-[10px] font-semibold tracking-[0.12em]",
            RISK_TONES[approval.risk] ?? "border-line text-muted-foreground",
          )}
        >
          {approval.risk.toUpperCase()}
        </span>
      </div>

      <div className="min-w-0">
        <div className="truncate font-mono text-xs font-semibold text-foreground" title={approval.tool}>
          {approval.tool}
        </div>
        <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={approval.target}>
          {approval.target}
        </div>
      </div>

      <div className="min-w-0">
        <div className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground md:hidden">
          EXPIRY
        </div>
        <div className="mt-0.5 truncate font-mono text-[11px] text-foreground">
          {approval.expiry === null
            ? "—"
            : moment.unix(approval.expiry).format("MMM D, HH:mm")}
        </div>
      </div>

      <div className="min-w-0">
        <div className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground md:hidden">
          INTENT / STATUS
        </div>
        <div
          className="mt-0.5 truncate font-mono text-[11px] text-signal"
          title={approval.intentHash}
        >
          {truncate(approval.intentHash)}
        </div>
        <div className="mt-0.5 font-mono text-[9px] tracking-[0.12em] text-muted-foreground uppercase">
          {approval.runStatus.replaceAll("_", " ")}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row md:justify-self-end">
        <Button
          asChild
          variant="outline"
          size="sm"
          className="aegis-clip-sm h-11 w-full justify-center border-signal/50 bg-signal/5 font-mono text-[10px] tracking-[0.12em] text-signal hover:bg-signal/10 hover:text-signal md:h-10 md:w-auto"
        >
          <a href={missionControlUrl} target="_blank" rel="noopener noreferrer">
            Decide in Mission Control
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </Button>
        <CancelApprovalButton intentHash={approval.intentHash} />
      </div>
    </div>
  );
}
