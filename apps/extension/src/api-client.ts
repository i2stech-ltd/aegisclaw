import { CHAT_PATH, HUD_PATH, LEDGER_VERIFY_PATH } from "./constants.ts";
import { allowlistedOrigins, requireAllowlistedBaseUrl } from "./lib/origin.ts";
import { parseHudResponse } from "./lib/hud-schema.ts";
import { parseJson } from "./lib/validate.ts";
import { parseLedgerVerification } from "./lib/verify-schema.ts";
import type {
  ChatSendResult,
  ExtensionSettings,
  HudPayload,
  JsonValue,
  LedgerVerification,
} from "./types.ts";

const MAX_RESPONSE_CHARS = 200000;
// The composed message includes the capped URL, title and quoted page body.
const MAX_CHAT_MESSAGE_CHARS = 24000;

async function readJson(response: Response): Promise<JsonValue> {
  const text = await response.text();
  if (text.length > MAX_RESPONSE_CHARS) throw new Error("Response too large");
  return parseJson(text);
}

function bearer(token: string): string {
  return `Bearer ${token.trim()}`;
}

async function guardedFetch(
  url: string,
  settings: ExtensionSettings,
  init: RequestInit,
): Promise<Response> {
  const allowed = allowlistedOrigins(settings);
  const safeUrl = requireAllowlistedBaseUrl(url, allowed);
  return await fetch(safeUrl, {
    ...init,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
}

export async function fetchLedgerVerification(
  settings: ExtensionSettings,
): Promise<LedgerVerification> {
  const url = `${requireAllowlistedBaseUrl(settings.guardianBaseUrl, allowlistedOrigins(settings))}${LEDGER_VERIFY_PATH}`;
  const response = await guardedFetch(url, settings, {
    method: "GET",
    headers: { Authorization: bearer(settings.guardianVerifyToken) },
  });
  if (!response.ok) throw new Error(`Guardian verify failed (${response.status})`);
  return parseLedgerVerification(await readJson(response));
}

export async function fetchCompanionHud(
  settings: ExtensionSettings,
): Promise<HudPayload> {
  const url = `${requireAllowlistedBaseUrl(settings.brainBaseUrl, allowlistedOrigins(settings))}${HUD_PATH}`;
  const response = await guardedFetch(url, settings, {
    method: "GET",
    headers: { Authorization: bearer(settings.brainCompanionToken) },
  });
  if (!response.ok) throw new Error(`Companion HUD failed (${response.status})`);
  return parseHudResponse(await readJson(response), settings.brainBaseUrl);
}

export async function sendPageToChat(
  settings: ExtensionSettings,
  message: string,
): Promise<ChatSendResult> {
  if (message.trim().length === 0) throw new Error("Empty page message");
  if (message.length > MAX_CHAT_MESSAGE_CHARS) throw new Error("Page message too large");

  const url = `${requireAllowlistedBaseUrl(settings.brainBaseUrl, allowlistedOrigins(settings))}${CHAT_PATH}`;
  const response = await guardedFetch(url, settings, {
    method: "POST",
    headers: {
      Authorization: bearer(settings.brainCompanionToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [{ role: "user", parts: [{ type: "text", text: message }] }],
    }),
  });

  if (response.body !== null) await response.body.cancel();
  if (!response.ok) throw new Error(`Chat send failed (${response.status})`);
  return { accepted: true, status: response.status, reason: "ok" };
}
