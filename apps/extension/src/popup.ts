import {
  fetchCompanionHud,
  fetchLedgerVerification,
  sendPageToChat,
} from "./api-client.ts";
import { activeTabId, executeInTab, openOptionsPage } from "./browser-api.ts";
import { MAX_HUD_ITEMS_SHOWN } from "./constants.ts";
import { buildUntrustedPageMessage, sanitizePageData } from "./extraction.ts";
import { collectPageData } from "./page-extract.ts";
import { loadSettings, settingsArePaired } from "./storage.ts";
import type {
  ExtensionSettings,
  HudPayload,
  LedgerVerification,
} from "./types.ts";

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing element: ${id}`);
  return element as T;
}

function setText(element: HTMLElement, text: string): void {
  element.textContent = text;
}

function renderLedger(element: HTMLElement, verification: LedgerVerification): void {
  if (verification.ok) {
    const head = verification.head === null ? "unknown" : verification.head.slice(0, 12);
    const length = verification.length === null ? "unknown" : String(verification.length);
    setText(element, `Ledger ok · head: ${head}… · length: ${length}`);
    return;
  }
  setText(element, `Ledger check failed: ${verification.reason}`);
}

function renderHud(
  countElement: HTMLElement,
  listElement: HTMLElement,
  linkElement: HTMLAnchorElement,
  hud: HudPayload,
): void {
  listElement.replaceChildren();
  if (!hud.paired) {
    setText(countElement, "Not paired with Brain.");
    linkElement.hidden = true;
    return;
  }

  setText(countElement, `${hud.pendingApprovalCount} pending decision(s)`);
  const visible = hud.pendingApprovals.slice(0, MAX_HUD_ITEMS_SHOWN);
  for (const item of visible) {
    const entry = document.createElement("li");
    entry.textContent = `${item.kind}: ${item.redactedTarget} · ${item.createdAt}`;
    listElement.append(entry);
  }
  const hiddenCount = hud.pendingApprovals.length - visible.length;
  if (hiddenCount > 0) {
    const more = document.createElement("li");
    more.textContent = `and ${hiddenCount} more in Mission Control`;
    listElement.append(more);
  }

  linkElement.href = hud.receiptsUrl;
  linkElement.hidden = false;
}

async function refreshLedger(status: HTMLElement, settings: ExtensionSettings): Promise<void> {
  try {
    renderLedger(status, await fetchLedgerVerification(settings));
  } catch {
    setText(status, "Ledger verification unavailable.");
  }
}

async function refreshHud(settings: ExtensionSettings): Promise<void> {
  const count = byId<HTMLElement>("hud-count");
  const list = byId<HTMLElement>("hud-list");
  const link = byId<HTMLAnchorElement>("mission-link");
  try {
    renderHud(count, list, link, await fetchCompanionHud(settings));
  } catch {
    setText(count, "Trust HUD unavailable.");
    list.replaceChildren();
    link.hidden = true;
  }
}

async function showUnpaired(): Promise<void> {
  byId<HTMLElement>("pairing-notice").hidden = false;
  setText(byId<HTMLElement>("ledger-status"), "Unpaired — configure tokens in Settings.");
  setText(byId<HTMLElement>("hud-count"), "Unpaired — configure tokens in Settings.");
  byId<HTMLButtonElement>("send-page").disabled = true;
  byId<HTMLAnchorElement>("mission-link").hidden = true;
}

async function sendCurrentPage(status: HTMLElement): Promise<void> {
  const button = byId<HTMLButtonElement>("send-page");
  button.disabled = true;
  try {
    setText(status, "Reading page…");
    const settings = await loadSettings();
    if (!settingsArePaired(settings)) throw new Error("Unpaired");
    const tabId = await activeTabId();
    if (tabId === null) throw new Error("No active tab");
    const raw = await executeInTab(tabId, collectPageData);
    const message = buildUntrustedPageMessage(sanitizePageData(raw));
    await sendPageToChat(settings, message);
    setText(status, "Sent to chat.");
  } catch {
    setText(status, "Could not send page. Try again from an active tab.");
  } finally {
    button.disabled = false;
  }
}

async function initialize(): Promise<void> {
  const settings = await loadSettings();
  byId<HTMLButtonElement>("open-options").addEventListener("click", () => {
    openOptionsPage();
  });
  byId<HTMLButtonElement>("send-page").addEventListener("click", () => {
    void sendCurrentPage(byId<HTMLElement>("send-status"));
  });

  if (!settingsArePaired(settings)) {
    await showUnpaired();
    return;
  }

  await Promise.all([
    refreshLedger(byId<HTMLElement>("ledger-status"), settings),
    refreshHud(settings),
  ]);
}

void initialize();
