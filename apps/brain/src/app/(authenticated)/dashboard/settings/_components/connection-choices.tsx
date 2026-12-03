"use client";

import { Label } from "~/components/ui/label";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import type { GuardianErrorCandidate } from "~/clients/trpc/guardian-error.schema";

interface ConnectionChoicesProps {
  candidates: readonly GuardianErrorCandidate[];
  selectedId: string | null;
  onSelect: (connectedAccountId: string) => void;
}

function labelFor(candidate: GuardianErrorCandidate): string {
  return candidate.alias?.trim() ? candidate.alias : "NO ALIAS";
}

export function ConnectionChoices({
  candidates,
  selectedId,
  onSelect,
}: ConnectionChoicesProps) {
  return (
    <RadioGroup
      value={selectedId ?? ""}
      onValueChange={onSelect}
      className="gap-2"
    >
      {candidates.map((candidate) => (
        <div
          key={candidate.connectedAccountId}
          className="flex min-w-0 items-center gap-3 border border-line bg-background px-3 py-2"
        >
          <RadioGroupItem
            id={`candidate-${candidate.connectedAccountId}`}
            value={candidate.connectedAccountId}
            className="shrink-0"
          />
          <Label
            htmlFor={`candidate-${candidate.connectedAccountId}`}
            className="min-w-0 flex-1 cursor-pointer"
          >
            <span
              className="block truncate font-mono text-[11px] text-foreground"
              title={labelFor(candidate)}
            >
              {labelFor(candidate)}
            </span>
            <span
              className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground"
              title={candidate.connectedAccountId}
            >
              {candidate.connectedAccountId}
            </span>
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}
