import type { JsonValue } from "./server/api/routers/trustclaw/agent/types";
import type { GuardianClient, GuardianJsonObject } from "./guardian-client.mjs";

export interface ApprovalContext {
  intent: GuardianJsonObject;
  intent_hash: string;
  summary: GuardianJsonObject;
  guardian: GuardianClient;
}

export interface ApprovalResult {
  decision: string;
  capability?: GuardianJsonObject;
}

export interface GuardianGateOptions {
  guardian: GuardianClient;
  tool: string;
  actionClass: string;
  agentId: string;
  runId?: string;
  policyVersion?: string;
  riskHint?: string;
  ttlSeconds?: number;
  target?: string;
  onApprovalRequired?: (context: ApprovalContext) => Promise<ApprovalResult>;
}

export interface GatedOutcome {
  intent_hash: string;
  run_id: string;
  tool: string;
  risk: string;
  status: "pending_approval" | "declined" | "denied" | "succeeded";
  reason?: string;
  result?: JsonValue;
  summary?: GuardianJsonObject;
}

export interface GatedTool {
  name: string;
  description: string;
  parameters: GuardianJsonObject;
  execute(input?: { args?: Record<string, JsonValue> }): Promise<GatedOutcome>;
}

export function guardianGate(options: GuardianGateOptions): GatedTool;

export function gatedCatalog(
  guardian: GuardianClient,
  definitions: GuardianGateOptions[],
  defaults?: Partial<GuardianGateOptions>,
): Record<string, GatedTool>;
