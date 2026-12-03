"use client";

import { Ban, LoaderCircle } from "lucide-react";
import { trpc } from "~/clients/trpc";
import { AlertDialog } from "~/components/core/confirm-dialog";
import {
  showSuccessToast,
  trpcToastOnError,
} from "~/components/core/toast-notifications";
import { Button } from "~/components/ui/button";

interface CancelApprovalButtonProps {
  intentHash: string;
}

export function CancelApprovalButton({ intentHash }: CancelApprovalButtonProps) {
  const utils = trpc.useUtils();
  const cancelApproval = trpc.trust.cancelApproval.useMutation({
    onError: trpcToastOnError,
    onSuccess: async () => {
      showSuccessToast("Pending action cancelled in Guardian");
      await Promise.all([
        utils.trust.pendingApprovals.invalidate(),
        utils.trust.pendingApprovalCount.invalidate(),
      ]);
    },
  });

  return (
    <AlertDialog
      trigger={
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={cancelApproval.isPending}
          className="aegis-clip-sm h-11 w-full justify-center border-destructive/50 bg-destructive/5 font-mono text-[10px] tracking-[0.12em] text-destructive hover:bg-destructive/10 hover:text-destructive md:h-10"
        >
          {cancelApproval.isPending ? (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <Ban className="size-3" aria-hidden="true" />
          )}
          Cancel action
        </Button>
      }
      title="Cancel pending action"
      description="Cancel this pending action? It will not be executable; the cancellation is written to the Guardian ledger."
      confirmLabel="Cancel action"
      onConfirm={async () => {
        try {
          await cancelApproval.mutateAsync({
            intentHash,
            reason: "cancelled_from_brain_inbox",
          });
        } catch {
          return;
        }
      }}
      isPending={cancelApproval.isPending}
    />
  );
}
