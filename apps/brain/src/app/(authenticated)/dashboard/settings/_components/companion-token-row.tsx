"use client";

import moment from "moment";
import { Trash2 } from "lucide-react";
import { trpc, type RouterOutputs } from "~/clients/trpc";
import { AlertDialog } from "~/components/core/confirm-dialog";
import {
  showSuccessToast,
  trpcToastOnError,
} from "~/components/core/toast-notifications";
import { Button } from "~/components/ui/button";

type CompanionTokenSummary = RouterOutputs["companion"]["listTokens"][number];

interface CompanionTokenRowProps {
  token: CompanionTokenSummary;
}

export function CompanionTokenRow({ token }: CompanionTokenRowProps) {
  const utils = trpc.useUtils();
  const revoke = trpc.companion.revokeToken.useMutation({
    onError: trpcToastOnError,
    onSuccess: async () => {
      showSuccessToast("Companion token revoked");
      await utils.companion.listTokens.invalidate();
    },
  });

  const expired = moment(token.expiresAt).isBefore(moment());

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-mono text-[10px] font-semibold tracking-[0.14em] text-foreground">
          …{token.hint}
        </p>
        <p className="text-muted-foreground mt-1 text-xs">
          Created {moment(token.createdAt).format("MMM D, YYYY h:mm A")} ·{" "}
          {expired
            ? `Expired ${moment(token.expiresAt).fromNow()}`
            : `Expires ${moment(token.expiresAt).fromNow()}`}
        </p>
      </div>
      <AlertDialog
        trigger={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={revoke.isPending}
            className="min-h-11"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Revoke
          </Button>
        }
        title="Revoke companion token?"
        description="The browser extension using this token will lose HUD and chat access immediately. This cannot be undone."
        confirmLabel="Revoke token"
        isPending={revoke.isPending}
        onConfirm={async () => {
          try {
            await revoke.mutateAsync({ id: token.id });
          } catch {
            return;
          }
        }}
      />
    </li>
  );
}
