/** Redacted-only shape of the companion Trust HUD. */

/**
 * @typedef {{
 *   intentHash: string,
 *   tool: string,
 *   target: string,
 *   risk: string,
 *   agentId: string,
 *   expiry: number | null,
 *   runStatus: string,
 * }} RedactedApproval
 */

/**
 * @param {RedactedApproval} approval
 * @param {string} observedAt
 */
export function toCompanionApproval(approval, observedAt) {
  return {
    id: approval.intentHash,
    kind: approval.tool,
    redactedTarget: approval.target,
    createdAt: observedAt,
  };
}

/**
 * @param {RedactedApproval[]} approvals
 * @param {string} observedAt
 * @param {string} receiptsUrl
 */
export function buildCompanionHud(approvals, observedAt, receiptsUrl) {
  return {
    paired: true,
    pendingApprovalCount: approvals.length,
    pendingApprovals: approvals.map((approval) =>
      toCompanionApproval(approval, observedAt),
    ),
    receiptsUrl,
  };
}
