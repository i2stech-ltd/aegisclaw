import { z } from "zod";
import { env } from "~/env";
import { db } from "~/server/clients/db";
import { createGuardianClient } from "~/server/clients/aegis-guardian";
import type { CustodyReceiptOutput } from "./custodyReceipt.schema";

const runSnapshot = z.object({
  id: z.string(),
  status: z.string(),
  intent_hash: z.string(),
  agent_id: z.string().optional(),
});

const ledgerEntry = z.object({
  seq: z.number().int(),
  hash: z.string(),
  root: z.string(),
  payload: z
    .object({
      intent_hash: z.string().optional(),
      kind: z.string().optional(),
      status: z.string().optional(),
      tool: z.string().optional(),
      risk: z.string().optional(),
    })
    .passthrough(),
});

const ledgerSnapshot = z.object({
  entries: z.array(ledgerEntry).default([]),
});

const verificationSnapshot = z.object({
  ok: z.boolean(),
  reason: z.string().optional(),
  head: z.string().optional(),
  length: z.number().int().optional(),
});

const replaySnapshot = z.object({
  ok: z.boolean(),
  reason: z.string().optional(),
  trace_hash: z.string().optional(),
});

const unavailable = (reason: string): CustodyReceiptOutput => ({
  available: false,
  reason,
  status: null,
  tool: null,
  risk: null,
  entries: [],
  verification: null,
});

/**
 * Ownership is established from this Brain's own persisted chat, which is
 * scoped to the user's instance, and from the run's agent_id when Guardian
 * provides one. A receipt for someone else's run is never returned.
 */
async function isOwnIntent(
  userId: string,
  runId: string,
  intentHash: string,
): Promise<boolean> {
  const instance = await db.composioClawInstance.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!instance) return false;

  const messages = await db.message.findMany({
    where: { instanceId: instance.id },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { content: true },
  });

  return messages.some((message) => {
    const serialized = JSON.stringify(message.content);
    return serialized.includes(intentHash) && serialized.includes(runId);
  });
}

export async function readOwnReceipt(
  userId: string,
  runId: string,
  intentHash: string,
): Promise<CustodyReceiptOutput> {
  if (!(await isOwnIntent(userId, runId, intentHash))) {
    return unavailable("receipt_not_linked_to_session");
  }

  const guardian = createGuardianClient({
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
  });

  let rawRun: z.infer<typeof runSnapshot>;
  let rawLedger: z.infer<typeof ledgerSnapshot>;
  let rawVerification: z.infer<typeof verificationSnapshot>;
  try {
    const [runResponse, ledgerResponse, verificationResponse] =
      await Promise.all([
        guardian.getRun(runId),
        guardian.ledger(),
        guardian.verifyLedger(),
      ]);
    const run = runSnapshot.safeParse(runResponse);
    const ledger = ledgerSnapshot.safeParse(ledgerResponse);
    const verification = verificationSnapshot.safeParse(verificationResponse);
    if (!run.success || !ledger.success || !verification.success) {
      return unavailable("invalid_guardian_response");
    }
    rawRun = run.data;
    rawLedger = ledger.data;
    rawVerification = verification.data;
  } catch {
    return unavailable("guardian_unreachable");
  }

  if (rawRun.intent_hash !== intentHash) {
    return unavailable("receipt_mismatch");
  }

  if (rawRun.agent_id !== undefined && rawRun.agent_id !== userId) {
    return unavailable("receipt_owner_mismatch");
  }

  const linked = rawLedger.entries.filter(
    (entry) => entry.payload.intent_hash === intentHash,
  );
  const intentEntry = linked.find((entry) => entry.payload.kind === "intent");

  return {
    available: true,
    reason: null,
    status: rawRun.status,
    tool: intentEntry?.payload.tool ?? null,
    risk: intentEntry?.payload.risk ?? null,
    entries: linked.map((entry) => ({
      seq: entry.seq,
      hash: entry.hash,
      root: entry.root,
      kind: entry.payload.kind ?? "unknown",
      status: entry.payload.status ?? null,
    })),
    verification: {
      ok: rawVerification.ok,
      reason: rawVerification.reason ?? (rawVerification.ok ? "ok" : "unverified"),
      head: rawVerification.head ?? null,
      length: rawVerification.length ?? rawLedger.entries.length,
    },
  };
}

export async function readOwnReplay(
  userId: string,
  runId: string,
  intentHash: string,
): Promise<{
  available: boolean;
  reason: string | null;
  ok: boolean;
  traceHash: string | null;
}> {
  if (!(await isOwnIntent(userId, runId, intentHash))) {
    return { available: false, reason: "receipt_not_linked_to_session", ok: false, traceHash: null };
  }

  const guardian = createGuardianClient({
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
  });

  try {
    const parsed = replaySnapshot.safeParse(await guardian.replayRun(runId));
    if (!parsed.success) {
      return { available: false, reason: "invalid_guardian_response", ok: false, traceHash: null };
    }
    return {
      available: true,
      reason: parsed.data.reason ?? (parsed.data.ok ? "ok" : "unverified"),
      ok: parsed.data.ok,
      traceHash: parsed.data.trace_hash ?? null,
    };
  } catch {
    return { available: false, reason: "guardian_unreachable", ok: false, traceHash: null };
  }
}
