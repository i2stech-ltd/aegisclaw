"use client";

import { useState } from "react";
import Link from "next/link";
import { LoaderCircle, ShieldOff } from "lucide-react";
import { trpc } from "~/clients/trpc";
import { AlertDialog } from "~/components/core/confirm-dialog";
import {
  showSuccessToast,
  trpcToastOnError,
} from "~/components/core/toast-notifications";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { revokeCapabilityInput } from "~/server/api/routers/trust/revokeCapability.schema";

interface LastRevocation {
  intentHash: string;
  ledgerSeq: number;
}

export function CapabilityRevocationSection() {
  const utils = trpc.useUtils();
  const [intentHash, setIntentHash] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [lastRevocation, setLastRevocation] =
    useState<LastRevocation | null>(null);

  const revoke = trpc.trust.revokeCapability.useMutation({
    onError: trpcToastOnError,
    onSuccess: async (result, variables) => {
      showSuccessToast("Capability revoked in Guardian");
      setLastRevocation({
        intentHash: variables.intentHash,
        ledgerSeq: result.ledgerSeq,
      });
      await Promise.all([
        utils.trust.pendingApprovals.invalidate(),
        utils.trust.pendingApprovalCount.invalidate(),
      ]);
    },
  });

  async function handleRevoke() {
    const parsed = revokeCapabilityInput.safeParse({ intentHash: intentHash.trim() });
    if (!parsed.success) {
      setFormError("Enter a valid intent hash.");
      return;
    }
    setFormError(null);
    try {
      await revoke.mutateAsync(parsed.data);
    } catch {
      return;
    }
  }

  return (
    <div className="border-t border-line px-4 py-4">
      <div className="flex items-center gap-2">
        <ShieldOff className="size-4 shrink-0 text-signal" aria-hidden="true" />
        <h3 className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
          CAPABILITIES
        </h3>
      </div>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
        A specific capability can be revoked by its intent hash. Guardian
        verifies that the hash belongs to your session before writing the
        revocation to the ledger. Find hashes in the{" "}
        <Link
          href="/dashboard/approvals"
          className="text-foreground underline decoration-line underline-offset-4 transition-colors hover:decoration-signal"
        >
          approval inbox
        </Link>
        ; the Brain never invents them.
      </p>

      <div className="mt-4 max-w-md space-y-1.5">
        <Label htmlFor="capability-intent-hash">INTENT HASH</Label>
        <Input
          id="capability-intent-hash"
          value={intentHash}
          onChange={(event) => setIntentHash(event.target.value)}
          placeholder="Paste an intent hash"
          className="h-11 font-mono text-xs"
          autoComplete="off"
        />
        {formError ? (
          <p className="font-mono text-[10px] text-destructive">{formError}</p>
        ) : null}
      </div>

      <AlertDialog
        trigger={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={revoke.isPending}
            className="aegis-clip-sm mt-3 h-11 w-full justify-center border-destructive/50 bg-destructive/5 font-mono text-[10px] tracking-[0.12em] text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
          >
            {revoke.isPending ? (
              <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldOff className="size-3" aria-hidden="true" />
            )}
            Revoke capability
          </Button>
        }
        title="Revoke this capability?"
        description="Guardian will deny this capability before its nonce can be claimed. The revocation is written to the signed ledger and cannot be undone here."
        confirmLabel="Revoke capability"
        onConfirm={handleRevoke}
        isPending={revoke.isPending}
      />

      {lastRevocation ? (
        <p className="mt-3 truncate font-mono text-[10px] leading-relaxed tracking-[0.06em] text-verified" title={lastRevocation.intentHash}>
          REVOKED {lastRevocation.intentHash} · LEDGER #{lastRevocation.ledgerSeq}
        </p>
      ) : null}
    </div>
  );
}
