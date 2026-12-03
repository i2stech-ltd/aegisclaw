"use client";

import { Inbox, LockKeyhole } from "lucide-react";
import { trpc } from "~/clients/trpc";
import { ErrorBoundary } from "~/components/core/error-boundary";
import { ErrorDisplay } from "~/components/core/error-display";
import { ApprovalRow } from "./approval-row";
import { ApprovalsClientSkeleton } from "./approvals-client.skeleton";

export function ApprovalsClient() {
  const { data, isLoading, error, refetch } =
    trpc.trust.pendingApprovals.useQuery(undefined, {
      refetchOnMount: "always",
    });

  if (isLoading) {
    return <ApprovalsClientSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-5xl p-4 md:p-6">
        <ErrorDisplay
          message="Failed to load the approval inbox. Guardian may be unreachable."
          retryText="Try again"
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="font-mono text-[10px] font-bold tracking-[0.18em] text-signal">
            TRUST / APPROVAL INBOX
          </div>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            Approvals
          </h1>
          <p className="text-muted-foreground mt-1 max-w-xl text-sm">
            Higher-risk actions wait for a human decision inside Guardian. The
            Brain cannot approve; it can cancel a pending action here.
          </p>
        </div>
        <div className="aegis-clip-sm border border-line bg-panel px-3 py-2 font-mono text-[10px] tracking-[0.12em] text-verified">
          READ ONLY · {data.items.length} PENDING
        </div>
      </header>

      <ErrorBoundary>
        <section
          aria-labelledby="approvals-heading"
          className="aegis-clip border border-line bg-panel"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2
              id="approvals-heading"
              className="font-mono text-[11px] font-bold tracking-[0.16em] text-foreground"
            >
              PENDING ACTIONS
            </h2>
            <span className="hidden font-mono text-[10px] tracking-[0.14em] text-muted-foreground sm:inline">
              DECISIONS RECORDED IN SIGNED LEDGER
            </span>
          </div>

          {data.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
              <Inbox className="text-muted-foreground size-8" aria-hidden="true" />
              <p className="text-muted-foreground max-w-md text-sm">
                No actions awaiting approval. Low-risk actions auto-allow;
                higher-risk actions appear here.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden grid-cols-[5.5rem_minmax(0,1fr)_7rem_9rem_auto] gap-4 border-b border-line px-4 py-2 font-mono text-[10px] tracking-[0.14em] text-muted-foreground md:grid">
                <span>RISK</span>
                <span>TOOL / TARGET</span>
                <span>EXPIRY</span>
                <span>INTENT / STATUS</span>
                <span className="sr-only">Decision or cancel</span>
              </div>
              <div>
                {data.items.map((approval) => (
                  <ApprovalRow
                    key={approval.intentHash}
                    approval={approval}
                    missionControlUrl={data.missionControlUrl}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      </ErrorBoundary>

      <p className="text-muted-foreground flex items-start gap-2 font-mono text-[10px] leading-relaxed tracking-[0.06em]">
        <LockKeyhole className="mt-0.5 size-3.5 shrink-0 text-verified" aria-hidden="true" />
        Approver credentials stay inside Guardian. Decisions are recorded in the
        signed ledger.
      </p>
    </div>
  );
}
