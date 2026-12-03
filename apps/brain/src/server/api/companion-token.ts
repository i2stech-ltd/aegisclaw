import { TRPCError } from "@trpc/server";
import {
  COMPANION_PREFIX,
  bearerTokenFromHeaders,
  hintFromIdentifier,
  newCompanionRecord,
  newCompanionToken,
  parseCompanionValue,
  resolveCompanionToken,
} from "../../companion-token.mjs";
import { db } from "~/server/clients/db";

interface CompanionPrincipal {
  userId: string;
  scopes: string[];
}

interface CompanionRecord {
  identifier: string;
  value: string;
  expiresAt: Date;
}

async function findCompanionRecord(
  identifier: string,
): Promise<CompanionRecord | null> {
  return db.verification.findFirst({
    where: { identifier },
    select: { identifier: true, value: true, expiresAt: true },
  });
}

export async function resolveCompanionFromHeaders(
  headers: Headers,
): Promise<CompanionPrincipal | null> {
  const token = bearerTokenFromHeaders(headers);
  if (!token) return null;
  return resolveCompanionToken(token, findCompanionRecord);
}

export async function mintCompanionToken(userId: string) {
  const token = newCompanionToken();
  const record = newCompanionRecord(userId, token);
  const expiresAt = new Date(record.expiresAt);

  await db.verification.create({
    data: {
      id: record.id,
      identifier: record.identifier,
      value: record.value,
      expiresAt,
    },
  });

  return { id: record.id, token, expiresAt };
}

export async function listCompanionTokens(userId: string) {
  const records = await db.verification.findMany({
    where: { identifier: { startsWith: COMPANION_PREFIX } },
    select: {
      id: true,
      identifier: true,
      value: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return records.flatMap((record) => {
    const principal = parseCompanionValue(record.value);
    if (principal?.userId !== userId) return [];
    return [
      {
        id: record.id,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        hint: hintFromIdentifier(record.identifier),
      },
    ];
  });
}

export async function revokeCompanionToken(
  userId: string,
  id: string,
): Promise<{ ok: true }> {
  const record = await db.verification.findFirst({
    where: { id, identifier: { startsWith: COMPANION_PREFIX } },
    select: { id: true, value: true },
  });
  const principal = record ? parseCompanionValue(record.value) : null;

  if (!record || principal?.userId !== userId) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Companion token not found.",
    });
  }

  await db.verification.delete({ where: { id: record.id } });
  return { ok: true };
}
