export type JsonPrimitive = string | number | boolean | null;

export type JsonValue = JsonPrimitive | readonly JsonValue[] | JsonObject;

export interface JsonObject {
  readonly [key: string]: JsonValue;
}

export interface ExtensionSettings {
  readonly brainBaseUrl: string;
  readonly guardianBaseUrl: string;
  readonly brainCompanionToken: string;
  readonly guardianVerifyToken: string;
}

export interface RawPageData {
  readonly url: string;
  readonly title: string;
  readonly selection: string;
  readonly bodyText: string;
  readonly secretValues: readonly string[];
}

export interface SafePageData {
  readonly url: string;
  readonly title: string;
  readonly text: string;
}

export interface LedgerVerification {
  readonly ok: boolean;
  readonly reason: string;
  readonly head: string | null;
  readonly length: number | null;
}

export interface PendingApprovalItem {
  readonly id: string;
  readonly kind: string;
  readonly redactedTarget: string;
  readonly createdAt: string;
}

export interface CompanionHud {
  readonly paired: true;
  readonly pendingApprovalCount: number;
  readonly pendingApprovals: readonly PendingApprovalItem[];
  readonly receiptsUrl: string;
}

export interface UnpairedHud {
  readonly paired: false;
}

export type HudPayload = CompanionHud | UnpairedHud;

export interface ChatSendResult {
  readonly accepted: boolean;
  readonly status: number;
  readonly reason: string;
}
