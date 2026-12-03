"use client";

import { ArrowUpRight, Box, LockKeyhole, ScrollText } from "lucide-react";
import { AegisShield } from "~/app/_components/aegis-shield";

const MISSIONS = [
  {
    code: "MB-01",
    prompt: "Summarize my emails for today",
    scope: "GMAIL · READ",
  },
  {
    code: "MB-02",
    prompt: "What's on my calendar for tomorrow",
    scope: "CALENDAR · READ",
  },
  {
    code: "MB-03",
    prompt: "Catch me up on latest messages on Slack",
    scope: "SLACK · READ",
  },
] as const;

interface ChatEmptyStateProps {
  onSelect: (prompt: string) => void;
}

export function ChatEmptyState({ onSelect }: ChatEmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-7 overflow-y-auto px-4 py-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <AegisShield size={42} />
        <div className="font-mono text-[10px] tracking-[0.22em] text-signal">
          SESSION INITIALIZED
        </div>
        <h2 className="text-balance text-2xl font-bold tracking-[-0.04em] text-foreground sm:text-3xl">
          Proposals in. Signed actions out.
        </h2>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          I plan and propose. Guardian holds the credentials, enforces policy
          and records every action — nothing runs unreviewed.
        </p>
      </div>

      <div className="grid w-full max-w-2xl gap-2 sm:grid-cols-3">
        {MISSIONS.map((mission) => (
          <button
            key={mission.code}
            type="button"
            onClick={() => onSelect(mission.prompt)}
            className="aegis-clip-sm group border border-line bg-panel px-3 py-3 text-left transition-colors hover:border-signal/60 hover:bg-panel-raised"
          >
            <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-signal">
              {mission.code}
              <ArrowUpRight
                className="size-3 text-faint transition-colors group-hover:text-signal"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-sm leading-snug text-foreground">
              {mission.prompt}
            </p>
            <div className="mt-3 font-mono text-[9px] tracking-[0.12em] text-faint">
              {mission.scope}
            </div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line pt-4 font-mono text-[9px] tracking-[0.14em] text-faint">
        <span className="flex items-center gap-1.5 text-verified">
          <LockKeyhole className="size-3" aria-hidden="true" />
          CREDENTIALS SEALED
        </span>
        <span className="hidden items-center gap-1.5 sm:flex">
          <Box className="size-3" aria-hidden="true" />
          GUARDIAN-SIDE EXECUTION
        </span>
        <span className="flex items-center gap-1.5">
          <ScrollText className="size-3" aria-hidden="true" />
          SIGNED BY GUARDIAN
        </span>
      </div>
    </div>
  );
}
