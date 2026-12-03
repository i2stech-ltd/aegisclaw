import { z } from "zod";
import type { JsonValue } from "~/server/api/routers/trustclaw/agent/types";

/** Only the safe envelope fields of a gated tool outcome are consumed here. */
export const gatedToolOutcome = z.object({
  run_id: z.string().min(1),
  intent_hash: z.string().min(1),
  status: z.string().optional(),
  tool: z.string().optional(),
  risk: z.string().optional(),
});

export type GatedToolOutcome = z.infer<typeof gatedToolOutcome>;

type SafeParseInput = Parameters<typeof gatedToolOutcome.safeParse>[0];

function parseOutcomeText(value: string): JsonValue | null {
  try {
    return JSON.parse(value) as JsonValue;
  } catch {
    return null;
  }
}

export function parseGatedToolOutcome(output: SafeParseInput): GatedToolOutcome | null {
  const candidate =
    typeof output === "string" ? parseOutcomeText(output) : output;
  const parsed = gatedToolOutcome.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
