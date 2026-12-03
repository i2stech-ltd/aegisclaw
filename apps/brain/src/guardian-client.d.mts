import type { JsonValue } from "./server/api/routers/trustclaw/agent/types";

export type GuardianJsonObject = Record<string, JsonValue>;

export interface GuardianIdentityOptions {
  principal: string;
  cert: string;
  key: string;
  ca: string;
}

export interface GuardianClientOptions {
  baseUrl?: string;
  token?: string;
  identity?: GuardianIdentityOptions;
}

export class GuardianError extends Error {
  status?: number;
  reason: string;
  extra: GuardianJsonObject;
  constructor(
    message: string,
    options?: { status?: number; reason?: string; extra?: GuardianJsonObject },
  );
}

export class GuardianClient {
  constructor(options?: GuardianClientOptions);

  health(): Promise<GuardianJsonObject>;
  compile(proposal: GuardianJsonObject): Promise<GuardianJsonObject>;
  approve(
    intentHash: string,
    options?: { approver?: string; decision?: string; rationale?: string },
  ): Promise<GuardianJsonObject>;
  verify(
    capability: GuardianJsonObject,
    intent: GuardianJsonObject,
  ): Promise<GuardianJsonObject>;
  execute(
    capability: GuardianJsonObject,
    intent: GuardianJsonObject,
  ): Promise<GuardianJsonObject>;
  ledger(): Promise<GuardianJsonObject>;
  verifyLedger(): Promise<GuardianJsonObject>;
  getRun(runId: string): Promise<GuardianJsonObject>;
  listMissions(): Promise<GuardianJsonObject>;
  getMission(missionId: string): Promise<GuardianJsonObject>;
  createMission(id: string, name: string, graph: JsonValue): Promise<GuardianJsonObject>;
  replayRun(runId: string): Promise<GuardianJsonObject>;
  pendingApprovals(): Promise<GuardianJsonObject>;
  missionControlState(): Promise<GuardianJsonObject>;
  anchorLedger(): Promise<GuardianJsonObject>;
  anchorStatus(): Promise<GuardianJsonObject>;
  listProviders(): Promise<GuardianJsonObject>;
  providerTools(providerId: string): Promise<GuardianJsonObject>;
  authorizeProvider(
    providerId: string,
    options: { toolkit: string; userId: string; callbackUrl?: string },
  ): Promise<GuardianJsonObject>;
  autonomyStatus(agentId: string, tool: string): Promise<GuardianJsonObject>;
  attest(payload: GuardianJsonObject): Promise<GuardianJsonObject>;
  verifyAttestation(attestation: GuardianJsonObject): Promise<GuardianJsonObject>;
  revokeCapability(body: GuardianJsonObject): Promise<GuardianJsonObject>;
  revokeApproval(body: GuardianJsonObject): Promise<GuardianJsonObject>;
  revokeAutonomy(body: GuardianJsonObject): Promise<GuardianJsonObject>;
  syncConnections(body: GuardianJsonObject): Promise<GuardianJsonObject>;
  revokeConnection(body: GuardianJsonObject): Promise<GuardianJsonObject>;
  listConnections(agentId: string): Promise<GuardianJsonObject>;
}
