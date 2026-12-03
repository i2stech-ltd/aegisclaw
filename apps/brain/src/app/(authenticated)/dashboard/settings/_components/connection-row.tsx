"use client";

import moment from "moment";
import { LoaderCircle, Unplug } from "lucide-react";
import type { RouterOutputs } from "~/clients/trpc";
import { AlertDialog } from "~/components/core/confirm-dialog";
import { Button } from "~/components/ui/button";

type Connection = RouterOutputs["trust"]["listConnections"]["connections"][number];

interface ConnectionRowProps {
  connection: Connection;
  isPending: boolean;
  onRevoke: (target: {
    provider: string;
    toolkit: string;
    connectedAccountId: string;
  }) => void;
}

function upstreamCopy(connection: Connection): string {
  if (connection.upstreamRevoked === true) {
    return "Upstream revocation confirmed by Guardian.";
  }
  if (connection.status.toLowerCase() === "revoked") {
    return "Guardian removed access; upstream grant could not be confirmed — revoke in provider settings if needed.";
  }
  return "Upstream revocation has not been recorded for this connection.";
}

export function ConnectionRow({
  connection,
  isPending,
  onRevoke,
}: ConnectionRowProps) {
  const aliasLabel =
    connection.alias && connection.alias.trim().length > 0
      ? connection.alias
      : "NO ALIAS";

  return (
    <div className="min-w-0 border border-line bg-background p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="max-w-full truncate font-mono text-[11px] font-semibold text-foreground"
              title={aliasLabel}
            >
              {aliasLabel}
            </span>
            <span className="aegis-clip-sm border border-line px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] text-muted-foreground">
              {connection.toolkit.toUpperCase()}
            </span>
            <span className="aegis-clip-sm border border-line px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] text-signal">
              {connection.status.toUpperCase()}
            </span>
          </div>
          <div
            className="truncate font-mono text-[10px] text-muted-foreground"
            title={connection.connectedAccountId}
          >
            {connection.connectedAccountId}
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {upstreamCopy(connection)}
          </p>
          {connection.revokeJobId ? (
            <div
              className="truncate font-mono text-[10px] text-muted-foreground"
              title={connection.revokeJobId}
            >
              REVOKE JOB {connection.revokeJobId}
            </div>
          ) : null}
          <div className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground">
            UPDATED {moment.unix(connection.updatedAt).format("MMM D, YYYY HH:mm")}
          </div>
        </div>
        <AlertDialog
          trigger={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              className="aegis-clip-sm h-11 w-full justify-center border-destructive/50 bg-destructive/5 font-mono text-[10px] tracking-[0.12em] text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
            >
              {isPending ? (
                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
              ) : (
                <Unplug className="size-3" aria-hidden="true" />
              )}
              Revoke connection
            </Button>
          }
          title="Revoke this provider connection?"
          description="Guardian will revoke and delete this connected account. This cannot be undone. If the upstream grant cannot be confirmed, revoke it again in the provider settings."
          confirmLabel="Revoke connection"
          onConfirm={() =>
            onRevoke({
              provider: connection.provider,
              toolkit: connection.toolkit,
              connectedAccountId: connection.connectedAccountId,
            })
          }
          isPending={isPending}
        />
      </div>
    </div>
  );
}
