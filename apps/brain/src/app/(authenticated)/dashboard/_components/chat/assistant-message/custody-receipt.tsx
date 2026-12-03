"use client";

import { useState } from "react";
import {
  ChevronDown,
  CircleCheck,
  RotateCcw,
  ScrollText,
  ShieldX,
} from "lucide-react";
import { trpc } from "~/clients/trpc";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { GatedToolOutcome } from "./custody-receipt.schema";

function truncate(value: string, size = 9): string {
  return value.length <= size * 2 + 1
    ? value
    : `${value.slice(0, size)}…${value.slice(-size)}`;
}

function statusTone(status: string): string {
  if (status === "succeeded") return "text-verified";
  if (status === "failed" || status === "denied" || status === "declined")
    return "text-destructive";
  if (status === "pending_approval") return "text-signal";
  return "text-muted-foreground";
}

function statusLabel(status: string): string {
  return status.replaceAll("_", " ").toUpperCase();
}

interface CustodyReceiptProps {
  outcome: GatedToolOutcome;
}

export function CustodyReceipt({ outcome }: CustodyReceiptProps) {
  const [expanded, setExpanded] = useState(false);
  const [replayRequested, setReplayRequested] = useState(false);

  const receipt = trpc.trust.custodyReceipt.useQuery(
    { runId: outcome.run_id, intentHash: outcome.intent_hash },
    { refetchOnMount: "always", retry: false },
  );
  const replay = trpc.trust.replayReceipt.useQuery(
    { runId: outcome.run_id, intentHash: outcome.intent_hash },
    { enabled: replayRequested, retry: false },
  );

  const unavailableReason = !receipt.data?.available
    ? receipt.data?.reason === "guardian_unreachable"
      ? "GUARDIAN UNREACHABLE"
      : "NO LINKED LEDGER ENTRY"
    : null;
  const status = receipt.data?.status ?? outcome.status ?? "unknown";
  const tool = receipt.data?.tool ?? outcome.tool ?? "gated tool";
  const risk = receipt.data?.risk ?? outcome.risk ?? "unknown";

  return (
    <div className="aegis-clip w-full min-w-0 overflow-hidden border border-line bg-panel">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex min-h-11 w-full flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-left font-mono text-[10px] tracking-[0.1em] transition-colors hover:bg-panel-raised focus-visible:ring-1 focus-visible:ring-ring"
      >
        <ScrollText className="size-3 shrink-0 text-signal" aria-hidden="true" />
        <span className="shrink-0 font-bold text-foreground">
          GUARDIAN RECEIPT
        </span>
        <span className={cn("shrink-0", statusTone(status))}>
          {unavailableReason ??
            (receipt.isLoading ? "VERIFYING…" : statusLabel(status))}
        </span>
        <span className="text-muted-foreground min-w-0 w-full truncate sm:w-auto sm:flex-1">
          {tool}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
          {!unavailableReason && status === "succeeded" && (
            <CircleCheck className="size-3 text-verified" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">DETAILS</span>
          <ChevronDown
            className={cn("size-3 transition-transform", expanded && "rotate-180")}
            aria-hidden="true"
          />
        </span>
      </button>

      <div className="grid grid-cols-1 gap-1 border-t border-line px-3 py-2 font-mono text-[10px] text-muted-foreground sm:grid-cols-3">
        <span className="min-w-0 truncate" title={risk}>
          RISK <span className="text-foreground">{risk.toUpperCase()}</span>
        </span>
        <span className="min-w-0 truncate" title={outcome.intent_hash}>
          INTENT <span className="text-foreground">{truncate(outcome.intent_hash)}</span>
        </span>
        <span className="min-w-0 truncate" title={outcome.run_id}>
          RUN <span className="text-foreground">{truncate(outcome.run_id)}</span>
        </span>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-line px-3 py-3 font-mono text-[10px]">
          {unavailableReason ? (
            <p className="text-muted-foreground">
              Receipt unavailable — {unavailableReason.toLowerCase()}. The
              local tool panel is not the signed ledger.
            </p>
          ) : (
            <>
              <div className="space-y-1">
                <div className="tracking-[0.12em] text-signal">
                  SIGNED LEDGER ENTRIES
                </div>
                {receipt.data?.entries.length === 0 ? (
                  <p className="text-muted-foreground">
                    No ledger entry is linked to this intent yet.
                  </p>
                ) : (
                  receipt.data?.entries.map((entry) => (
                    <div
                      key={`${entry.seq}-${entry.hash}`}
                      className="min-w-0 truncate text-muted-foreground"
                    >
                      SEQ {entry.seq} · {entry.kind.toUpperCase()}
                      {entry.status ? ` · ${entry.status.toUpperCase()}` : ""}
                      <span className="text-foreground"> · ROOT {truncate(entry.root)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-muted-foreground">
                  VERIFICATION{" "}
                  <span
                    className={cn(
                      receipt.data?.verification?.ok
                        ? "text-verified"
                        : "text-destructive",
                    )}
                  >
                    {receipt.data?.verification?.ok ? "OK" : "UNVERIFIED"}
                  </span>
                </span>
                {receipt.data?.verification?.head && (
                  <span className="text-muted-foreground">
                    HEAD {truncate(receipt.data.verification.head)}
                  </span>
                )}
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <Button
                  variant="outline"
                  size="xs"
                  className="aegis-clip-sm font-mono text-[10px] tracking-[0.1em]"
                  onClick={() => setReplayRequested(true)}
                  disabled={replayRequested || replay.isFetching}
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  Verify replay
                </Button>
                <p className="text-muted-foreground">
                  Read-only replay — never executes the action.
                </p>
                {replay.data && (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-muted-foreground">
                        REPLAY{" "}
                        <span
                          className={cn(
                            replay.data.ok ? "text-verified" : "text-destructive",
                          )}
                        >
                          {replay.data.ok ? "OK" : "FAILED"}
                        </span>
                      </span>
                      <span className="text-muted-foreground">
                        REASON {replay.data.reason ?? "—"}
                      </span>
                    </div>
                    {replay.data.traceHash && (
                      <div className="min-w-0 truncate text-muted-foreground" title={replay.data.traceHash}>
                        TRACE {truncate(replay.data.traceHash, 12)}
                      </div>
                    )}
                  </div>
                )}
                {replay.error && (
                  <div className="text-destructive">
                    <ShieldX className="mr-1 inline size-3" aria-hidden="true" />
                    Replay check failed.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
