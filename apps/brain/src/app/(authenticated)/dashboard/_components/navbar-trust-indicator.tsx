"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

export function NavbarTrustIndicator() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="Guardian-enforced custody"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 border border-line bg-panel px-1.5 font-mono text-[10px] tracking-[0.1em] text-verified transition-colors hover:border-verified/60 sm:h-9 sm:w-auto sm:justify-start sm:px-2 sm:tracking-[0.14em]"
        >
          <span className="size-1.5 shrink-0 bg-verified" aria-hidden="true" />
          <span className="hidden sm:inline">GUARDIAN-ENFORCED</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        Guardian-enforced custody. Provider credentials stay in Guardian; this
        Brain holds only a scoped token.
      </TooltipContent>
    </Tooltip>
  );
}
