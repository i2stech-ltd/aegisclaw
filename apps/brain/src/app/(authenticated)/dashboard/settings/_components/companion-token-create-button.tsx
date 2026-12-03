"use client";

import { useState } from "react";
import { Check, Copy, Plus, X } from "lucide-react";
import { trpc } from "~/clients/trpc";
import {
  showSuccessToast,
  trpcToastOnError,
} from "~/components/core/toast-notifications";
import { Button } from "~/components/ui/button";

export function CompanionTokenCreateButton() {
  const utils = trpc.useUtils();
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const create = trpc.companion.createToken.useMutation({
    onError: trpcToastOnError,
    onSuccess: async () => {
      showSuccessToast("Companion token created");
      await utils.companion.listTokens.invalidate();
    },
  });

  async function handleCreate() {
    try {
      const result = await create.mutateAsync();
      setRawToken(result.token);
      setCopied(false);
    } catch {
      return;
    }
  }

  async function handleCopy() {
    if (rawToken === null) return;
    await navigator.clipboard.writeText(rawToken);
    setCopied(true);
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        onClick={() => void handleCreate()}
        disabled={create.isPending}
        className="min-h-11"
      >
        <Plus className="size-4" aria-hidden="true" />
        {create.isPending ? "Creating…" : "Create companion token"}
      </Button>

      {rawToken !== null && (
        <div className="border border-line bg-muted/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
              COPY NOW — SHOWN ONCE
            </p>
            <button
              type="button"
              onClick={() => setRawToken(null)}
              className="text-muted-foreground hover:text-foreground min-h-11 min-w-11"
              aria-label="Dismiss token"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <code className="text-foreground mt-2 block break-all font-mono text-xs">
            {rawToken}
          </code>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleCopy()}
            className="mt-2 min-h-11"
          >
            {copied ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy token"}
          </Button>
        </div>
      )}
    </div>
  );
}
