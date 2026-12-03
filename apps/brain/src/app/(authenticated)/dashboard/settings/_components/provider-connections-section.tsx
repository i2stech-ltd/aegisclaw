"use client";

import { useState } from "react";
import { LoaderCircle, RefreshCw, Unplug } from "lucide-react";
import { trpc } from "~/clients/trpc";
import type { GuardianErrorCandidate } from "~/clients/trpc/guardian-error.schema";
import { isTrpcError } from "~/clients/trpc/errors";
import { parseGuardianError } from "~/clients/trpc/guardian-errors";
import { AlertDialog } from "~/components/core/confirm-dialog";
import { ErrorDisplay } from "~/components/core/error-display";
import {
  showSuccessToast,
  trpcToastOnError,
} from "~/components/core/toast-notifications";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { syncConnectionsInput } from "~/server/api/routers/trust/syncConnections.schema";
import { ConnectionChoices } from "./connection-choices";
import { ConnectionListSkeleton } from "./connection-list.skeleton";
import { ConnectionRow } from "./connection-row";

interface AmbiguousState {
  action: "sync" | "revoke";
  candidates: readonly GuardianErrorCandidate[];
}

interface RevokeTarget {
  provider: string;
  toolkit: string;
}

export function ProviderConnectionsSection() {
  const utils = trpc.useUtils();
  const [provider, setProvider] = useState("composio");
  const [toolkit, setToolkit] = useState("github");
  const [formError, setFormError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [ambiguous, setAmbiguous] = useState<AmbiguousState | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null,
  );
  const [revokeTarget, setRevokeTarget] = useState<RevokeTarget | null>(null);

  const connections = trpc.trust.listConnections.useQuery(undefined, {
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });

  const sync = trpc.trust.syncConnections.useMutation({
    onError: trpcToastOnError,
    onSuccess: async (result) => {
      showSuccessToast("Guardian registered the provider connection");
      setSyncNotice(
        `SYNC COMPLETE · ${result.count} CONNECTION${result.count === 1 ? "" : "S"} REGISTERED`,
      );
      setAmbiguous(null);
      await utils.trust.listConnections.invalidate();
    },
  });

  const revoke = trpc.trust.revokeConnection.useMutation({
    onError: trpcToastOnError,
    onSuccess: async (result) => {
      showSuccessToast(
        result.upstreamRevoked === true
          ? "Connection revoked upstream and removed from Guardian"
          : "Guardian removed access; upstream grant could not be confirmed — revoke in provider settings if needed.",
      );
      setAmbiguous(null);
      setRevokeTarget(null);
      setSelectedCandidateId(null);
      await utils.trust.listConnections.invalidate();
    },
  });

  async function handleSync() {
    const parsed = syncConnectionsInput.safeParse({
      provider: provider.trim(),
      toolkit: toolkit.trim(),
    });
    if (!parsed.success) {
      setFormError("Enter both a provider and a toolkit.");
      return;
    }
    setFormError(null);
    setSyncNotice(null);
    setAmbiguous(null);
    setSelectedCandidateId(null);
    try {
      await sync.mutateAsync(parsed.data);
    } catch (error) {
      if (!isTrpcError(error)) return;
      const detail = parseGuardianError(error);
      if (detail?.reason === "ambiguous_connection") {
        setAmbiguous({ action: "sync", candidates: detail.candidates });
      }
    }
  }

  async function handleRevoke(target: RevokeTarget & { connectedAccountId?: string }) {
    setAmbiguous(null);
    setRevokeTarget(null);
    setSelectedCandidateId(null);
    try {
      await revoke.mutateAsync({
        ...target,
        reason: "revoked_from_brain_settings",
      });
    } catch (error) {
      if (!isTrpcError(error)) return;
      const detail = parseGuardianError(error);
      if (detail?.reason === "ambiguous_connection") {
        setAmbiguous({ action: "revoke", candidates: detail.candidates });
        setRevokeTarget({
          provider: target.provider,
          toolkit: target.toolkit,
        });
      }
    }
  }

  return (
    <div className="border-t border-line">
      <div className="px-4 py-4">
        <div className="flex items-center gap-2">
          <Unplug className="size-4 shrink-0 text-signal" aria-hidden="true" />
          <h3 className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
            PROVIDER CONNECTIONS
          </h3>
        </div>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
          Guardian registers and revokes provider accounts. The Brain never
          holds provider credentials.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="guardian-provider">PROVIDER</Label>
            <Input
              id="guardian-provider"
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              className="h-11 font-mono text-xs"
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="guardian-toolkit">TOOLKIT</Label>
            <Input
              id="guardian-toolkit"
              value={toolkit}
              onChange={(event) => setToolkit(event.target.value)}
              className="h-11 font-mono text-xs"
              autoComplete="off"
            />
          </div>
        </div>

        {formError ? (
          <p className="mt-2 font-mono text-[10px] text-destructive">
            {formError}
          </p>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={sync.isPending || revoke.isPending}
          onClick={() => void handleSync()}
          className="aegis-clip-sm mt-3 h-11 w-full justify-center border-signal/50 bg-signal/5 font-mono text-[10px] tracking-[0.12em] text-signal hover:bg-signal/10 hover:text-signal sm:w-auto"
        >
          {sync.isPending ? (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-3" aria-hidden="true" />
          )}
          Sync connections
        </Button>

        {syncNotice ? (
          <p className="mt-2 font-mono text-[10px] tracking-[0.1em] text-verified">
            {syncNotice}
          </p>
        ) : null}
      </div>

      {ambiguous ? (
        <div className="border-t border-line bg-signal/5 px-4 py-4">
          <div className="font-mono text-[10px] font-bold tracking-[0.14em] text-signal">
            AMBIGUOUS CONNECTION
          </div>
          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
            {ambiguous.action === "sync"
              ? "Guardian found multiple active provider accounts and will not choose one. Resolve the duplicates in the provider settings, then sync again."
              : "Guardian found multiple registered accounts for this toolkit. Select exactly one account to revoke."}
          </p>
          <div className="mt-3">
            <ConnectionChoices
              candidates={ambiguous.candidates}
              selectedId={selectedCandidateId}
              onSelect={setSelectedCandidateId}
            />
          </div>
          {ambiguous.action === "revoke" && revokeTarget ? (
            <AlertDialog
              trigger={
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={!selectedCandidateId || revoke.isPending}
                  className="aegis-clip-sm mt-3 h-11 w-full justify-center font-mono text-[10px] tracking-[0.12em] sm:w-auto"
                >
                  <Unplug className="size-3" aria-hidden="true" />
                  Revoke selected account
                </Button>
              }
              title="Revoke the selected provider account?"
              description="Guardian will revoke and delete only the account you selected. This cannot be undone."
              confirmLabel="Revoke selected account"
              onConfirm={() => {
                if (!selectedCandidateId) return;
                return handleRevoke({
                  ...revokeTarget,
                  connectedAccountId: selectedCandidateId,
                });
              }}
              isPending={revoke.isPending}
            />
          ) : null}
        </div>
      ) : null}

      <div className="border-t border-line">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <h4 className="font-mono text-[10px] font-bold tracking-[0.14em] text-foreground">
            REGISTERED ACCOUNTS
          </h4>
          <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
            {connections.data?.connections.length ?? 0} FOUND
          </span>
        </div>

        {connections.isLoading ? (
          <ConnectionListSkeleton />
        ) : connections.error || !connections.data ? (
          <ErrorDisplay
            message="Guardian connection list could not be loaded."
            retryText="Try again"
            onRetry={() => void connections.refetch()}
          />
        ) : connections.data.connections.length === 0 ? (
          <p className="text-muted-foreground px-4 pb-4 text-sm leading-relaxed">
            No connections are registered with Guardian. Sync connections first.
          </p>
        ) : (
          <div className="space-y-2 px-4 pb-4">
            {connections.data.connections.map((connection) => (
              <ConnectionRow
                key={connection.connectedAccountId}
                connection={connection}
                isPending={revoke.isPending}
                onRevoke={(target) => void handleRevoke(target)}
              />
            ))}
          </div>
        )}
      </div>

      <p className="border-t border-line px-4 py-3 font-mono text-[10px] leading-relaxed tracking-[0.06em] text-muted-foreground">
        Guardian reports upstream_revoked true only when the provider confirms
        revocation. False or null means: Guardian removed access; upstream grant
        could not be confirmed — revoke in provider settings if needed.
      </p>
    </div>
  );
}
