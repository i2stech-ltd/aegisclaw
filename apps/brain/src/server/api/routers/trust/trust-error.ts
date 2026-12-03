import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { GuardianRevocationError } from "~/server/clients/guardian-revocation-error";

type TrustErrorCode =
  | "CONFLICT"
  | "FORBIDDEN"
  | "INTERNAL_SERVER_ERROR"
  | "NOT_FOUND"
  | "UNAUTHORIZED";

const CODE_BY_REASON: Record<string, TrustErrorCode> = {
  ambiguous_connection: "CONFLICT",
  connection_delete_failed: "INTERNAL_SERVER_ERROR",
  connection_not_registered: "NOT_FOUND",
  insufficient_scope: "FORBIDDEN",
  missing_agent_id: "INTERNAL_SERVER_ERROR",
  no_active_connection: "NOT_FOUND",
  no_pending_approval: "NOT_FOUND",
  unauthorized: "UNAUTHORIZED",
  unknown_intent: "NOT_FOUND",
  unknown_provider: "NOT_FOUND",
};

const MESSAGE_BY_REASON: Record<string, string> = {
  ambiguous_connection:
    "Guardian found more than one matching connection. Choose a specific account.",
  connection_delete_failed:
    "Guardian removed local access but could not confirm the upstream delete. Check the provider settings.",
  connection_not_registered: "That connection is not registered with Guardian.",
  guardian_error: "Guardian could not complete this action.",
  guardian_unreachable: "Guardian is unreachable. No revocation was performed.",
  insufficient_scope: "The Brain token lacks the scope for this action.",
  invalid_guardian_response: "Guardian returned an invalid response.",
  missing_agent_id: "Guardian could not identify the acting agent.",
  no_active_connection:
    "No active provider connection was found. Connect the toolkit first.",
  no_pending_approval: "This action is no longer awaiting approval.",
  unauthorized: "The Brain token was rejected by Guardian.",
  unknown_intent: "Guardian does not know this intent hash.",
  unknown_provider: "Guardian does not know this provider.",
};

export function toTrustError(
  cause: GuardianRevocationError | ZodError,
): TRPCError {
  if (cause instanceof ZodError) {
    return new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Guardian returned an invalid response.",
    });
  }

  const code = CODE_BY_REASON[cause.reason] ?? "INTERNAL_SERVER_ERROR";
  const message =
    MESSAGE_BY_REASON[cause.reason] ??
    "Guardian could not complete this action.";
  return new TRPCError({ code, message, cause });
}

export async function withTrustErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof GuardianRevocationError || error instanceof ZodError) {
      throw toTrustError(error);
    }
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Guardian could not complete this action.",
    });
  }
}
