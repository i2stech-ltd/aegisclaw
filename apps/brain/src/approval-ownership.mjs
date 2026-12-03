/**
 * @template {{agent_id: string}} T
 * @param {T[]} approvals
 * @param {string} agentId
 * @returns {T[]}
 */
export function filterOwnApprovals(approvals, agentId) {
  return approvals.filter((approval) => approval.agent_id === agentId);
}
