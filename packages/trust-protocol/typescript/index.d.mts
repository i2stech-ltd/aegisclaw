import type { Intent } from "@aegis/intent-schema";

export interface Caveat {
  k: string;
  v: string | number | boolean;
}

export interface Capability {
  v: number;
  identifier: string;
  caveats: Caveat[];
  signature: string;
}

export interface VerificationResult {
  ok: boolean;
  reason: string;
}

export interface LedgerEntry {
  seq: number;
  prev_root: string;
  payload: Record<string, unknown>;
  hash: string;
  root: string;
}

export interface LedgerVerification extends VerificationResult {
  head?: string;
  length?: number;
}

export declare const CAPABILITY_VERSION: 1;
export declare const GENESIS_ROOT: string;

export declare function issueCapability(master: Buffer, intent: Intent): Capability;
export declare function verifyCapability(
  master: Buffer,
  capability: Capability,
  intent: Intent,
  options: { now: number },
): VerificationResult;
export declare function attenuateCapability(
  capability: Capability,
  caveat: Caveat,
): Capability;

export declare function appendEntry(
  entries: LedgerEntry[],
  payload: Record<string, unknown>,
): LedgerEntry[];
export declare function verifyLedger(entries: LedgerEntry[]): LedgerVerification;
