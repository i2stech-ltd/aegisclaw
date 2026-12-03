"use client";

import { useMemo, useState } from "react";
import moment from "moment";
import { LoaderCircle, RotateCcw } from "lucide-react";
import { trpc } from "~/clients/trpc";
import { AlertDialog } from "~/components/core/confirm-dialog";
import {
  showSuccessToast,
  trpcToastOnError,
} from "~/components/core/toast-notifications";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { resetAutonomyInput } from "~/server/api/routers/trust/resetAutonomy.schema";

interface LastReset {
  tool: string;
  resetAt: number;
  ledgerSeq: number;
}

export function AutonomyResetSection() {
  const [tool, setTool] = useState("*");
  const [lastReset, setLastReset] = useState<LastReset | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const approvals = trpc.trust.pendingApprovals.useQuery(undefined, {
    refetchOnMount: "always",
  });

  const tools = useMemo(() => {
    const values = approvals.data?.items.map((item) => item.tool) ?? [];
    return Array.from(new Set(values));
  }, [approvals.data]);

  const reset = trpc.trust.resetAutonomy.useMutation({
    onError: trpcToastOnError,
    onSuccess: (result) => {
      showSuccessToast("Earned autonomy reset in Guardian");
      setLastReset(result);
    },
  });

  async function handleReset() {
    const parsed = resetAutonomyInput.safeParse({
      tool: tool === "*" ? undefined : tool,
    });
    if (!parsed.success) {
      setFormError("Choose a valid tool or all tools.");
      return;
    }
    setFormError(null);
    try {
      await reset.mutateAsync(parsed.data);
    } catch {
      return;
    }
  }

  return (
    <div className="border-t border-line px-4 py-4">
      <div className="flex items-center gap-2">
        <RotateCcw className="size-4 shrink-0 text-signal" aria-hidden="true" />
        <h3 className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
          AUTONOMY
        </h3>
      </div>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
        Reset earned autonomy for one tool or all tools. Historical outcomes
        stay in the Guardian ledger.
      </p>

      <div className="mt-4 max-w-md space-y-1.5">
        <Label htmlFor="autonomy-tool">SCOPE</Label>
        <Select value={tool} onValueChange={setTool}>
          <SelectTrigger id="autonomy-tool" className="h-11 w-full font-mono text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="*">ALL TOOLS</SelectItem>
            {tools.map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {approvals.error ? (
          <p className="text-muted-foreground font-mono text-[10px] leading-relaxed">
            Tool list unavailable; you can still reset all tools.
          </p>
        ) : null}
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
            disabled={reset.isPending}
            className="aegis-clip-sm mt-3 h-11 w-full justify-center border-signal/50 bg-signal/5 font-mono text-[10px] tracking-[0.12em] text-signal hover:bg-signal/10 hover:text-signal sm:w-auto"
          >
            {reset.isPending ? (
              <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="size-3" aria-hidden="true" />
            )}
            Reset earned autonomy
          </Button>
        }
        title="Reset earned autonomy?"
        description="Guardian will start a fresh earning window for this scope. Previous permissions no longer apply and must be earned again. This is written to the signed ledger."
        confirmLabel="Reset autonomy"
        onConfirm={handleReset}
        isPending={reset.isPending}
      />

      {lastReset ? (
        <p className="mt-3 font-mono text-[10px] leading-relaxed tracking-[0.06em] text-verified">
          RESET {lastReset.tool === "*" ? "ALL TOOLS" : lastReset.tool} ·{" "}
          {moment.unix(lastReset.resetAt).format("MMM D, YYYY h:mm A")} (
          {moment.unix(lastReset.resetAt).fromNow()}) · LEDGER #{lastReset.ledgerSeq}
        </p>
      ) : null}
    </div>
  );
}
