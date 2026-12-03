import type { TRPCClientError } from "@trpc/client";
import type { InferrableClientTypes } from "@trpc/server/unstable-core-do-not-import";
import {
  guardianErrorEnvelope,
  type GuardianErrorDetail,
} from "./guardian-error.schema";

export function parseGuardianError(
  error: TRPCClientError<InferrableClientTypes>,
): GuardianErrorDetail | null {
  const parsed = guardianErrorEnvelope.safeParse(error.data);
  if (!parsed.success) return null;
  return parsed.data.guardianError ?? null;
}
