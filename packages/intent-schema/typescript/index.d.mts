export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface Intent {
  schema_version: string;
  run_id: string;
  agent_id: string;
  tool: string;
  action_class: string;
  args: Record<string, unknown>;
  target: string;
  risk: RiskLevel;
  policy_version: string;
  nonce: string;
  issued_at: number;
  expiry: number;
}

export declare const SCHEMA_VERSION: "aegis.intent/v1";
export declare const RISK_LEVELS: readonly RiskLevel[];
export declare const FIELDS: readonly (keyof Intent)[];

export declare class ContractError extends Error {}

export declare function canonicalize(value: unknown): string;
export declare function validateIntent(data: unknown): Intent;
export declare function intentHash(intent: Intent): string;
