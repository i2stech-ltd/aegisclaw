import { z } from "zod";
import {
  type GuardianErrorCandidate,
  guardianErrorCandidateWire,
} from "~/clients/trpc/guardian-error.schema";
import type { GuardianError } from "../../guardian-client.mjs";

const extraSchema = z.object({
  candidates: z.array(guardianErrorCandidateWire).default([]),
});

const KNOWN_REASONS = new Set([
  "ambiguous_connection",
  "connection_delete_failed",
  "connection_not_registered",
  "guardian_unreachable",
  "insufficient_scope",
  "internal_error",
  "invalid_connection_request",
  "invalid_guardian_response",
  "invalid_revocation_request",
  "missing_agent_id",
  "no_active_connection",
  "no_pending_approval",
  "unauthorized",
  "unknown_intent",
  "unknown_provider",
]);

export class GuardianRevocationError extends Error {
  readonly reason: string;
  readonly candidates: readonly GuardianErrorCandidate[];

  constructor(reason: string, candidates: readonly GuardianErrorCandidate[]) {
    super(reason);
    this.name = "GuardianRevocationError";
    this.reason = reason;
    this.candidates = candidates;
  }

  static from(error: GuardianError): GuardianRevocationError {
    const parsed = extraSchema.safeParse(error.extra);
    const candidates: readonly GuardianErrorCandidate[] = parsed.success
      ? parsed.data.candidates.map((candidate) => ({
          connectedAccountId: candidate.connected_account_id,
          alias: candidate.alias ?? null,
        }))
      : [];
    const reason = KNOWN_REASONS.has(error.reason)
      ? error.reason
      : "guardian_error";
    return new GuardianRevocationError(reason, candidates);
  }
}
