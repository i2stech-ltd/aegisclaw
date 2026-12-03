import type { GuardianClient } from "./guardian-client.mjs";
import type { ApprovalContext, ApprovalResult, GatedTool } from "./guardian-gate.mjs";

export interface DiscoverProviderToolsOptions {
  agentId?: string;
  provider?: string;
  policyVersion?: string;
  onApprovalRequired?: (context: ApprovalContext) => Promise<ApprovalResult>;
}

export function discoverProviderTools(
  guardian: GuardianClient,
  options?: DiscoverProviderToolsOptions,
): Promise<Record<string, GatedTool>>;
