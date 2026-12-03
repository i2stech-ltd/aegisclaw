/**
 * guardianGate() — the replacement for direct Composio tool exposure.
 *
 * CRITICAL: this function accepts a tool NAME, never a tool implementation.
 * The Brain has no function it could call to produce a side effect; only the
 * Guardian owns executors, the vault and the signing key.
 */

import { randomBytes } from "node:crypto";

function deriveTarget(tool, args) {
  const subject = args?.to ?? args?.target ?? args?.chat_id ?? args?.url ?? "";
  return subject ? `${tool}:${subject}` : tool;
}

function summarize(intent) {
  return {
    tool: intent.tool,
    target: intent.target,
    risk: intent.risk,
    args: intent.args,
    expires_at: intent.expiry,
  };
}

/**
 * @param {object} options
 * @param {import('./guardian-client.mjs').GuardianClient} options.guardian
 * @param {string} options.tool              tool name only — never a function
 * @param {string} options.actionClass
 * @param {string} options.agentId
 * @param {string} [options.runId]
 * @param {string} [options.policyVersion]
 * @param {string} [options.riskHint]
 * @param {number} [options.ttlSeconds]
 * @param {(ctx: object) => Promise<{decision: string, capability?: object}>} [options.onApprovalRequired]
 */
export function guardianGate({
  guardian,
  tool,
  actionClass,
  agentId,
  runId,
  policyVersion = "policy-v1",
  riskHint = "medium",
  ttlSeconds = 300,
  target: targetOverride,
  onApprovalRequired,
}) {
  if (typeof tool !== "string") {
    throw new TypeError("guardianGate requires a tool name, not a tool implementation");
  }
  if (!guardian || typeof guardian.compile !== "function" || typeof guardian.execute !== "function") {
    throw new TypeError("guardianGate requires a GuardianClient");
  }

  return {
    name: tool,
    description: `Gated tool: ${tool}. Execution requires a Guardian capability.`,
    parameters: {
      type: "object",
      properties: { args: { type: "object", description: "Arguments for " + tool } },
      required: ["args"],
    },

    async execute(input = {}) {
      const args = input.args ?? input;
      const effectiveRunId = runId ?? `run_${randomBytes(8).toString("hex")}`;

      const compiled = await guardian.compile({
        run_id: effectiveRunId,
        agent_id: agentId,
        tool,
        action_class: actionClass,
        args,
        target: targetOverride ?? deriveTarget(tool, args),
        risk: riskHint,
        policy_version: policyVersion,
        ttl_seconds: ttlSeconds,
      });

      const base = {
        intent_hash: compiled.intent_hash,
        run_id: compiled.run_id,
        tool,
        risk: compiled.risk,
      };

      let capability = compiled.capability;
      if (compiled.decision === "require_approval") {
        if (!onApprovalRequired) {
          // No side effect and no capability. The caller must wire an approval UI.
          return {
            ...base,
            status: "pending_approval",
            summary: summarize(compiled.intent),
          };
        }
        const approval = await onApprovalRequired({
          intent: compiled.intent,
          intent_hash: compiled.intent_hash,
          summary: summarize(compiled.intent),
          guardian,
        });
        if (approval?.decision !== "approved" || !approval.capability) {
          return { ...base, status: "declined", reason: "approval_declined" };
        }
        capability = approval.capability;
      }

      if (!capability) {
        return { ...base, status: "denied", reason: "no_capability" };
      }

      try {
        const outcome = await guardian.execute(capability, compiled.intent);
        return { ...base, status: "succeeded", result: outcome.result };
      } catch (error) {
        return {
          ...base,
          status: "denied",
          reason: error.reason ?? error.message,
        };
      }
    },
  };
}

/** Build a catalog of gated tools for the model — metadata only, no executors. */
export function gatedCatalog(guardian, definitions, defaults = {}) {
  return Object.fromEntries(
    definitions.map((definition) => [
      definition.name,
      guardianGate({ guardian, ...defaults, ...definition }),
    ]),
  );
}
