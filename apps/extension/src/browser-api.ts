import type { RawPageData } from "./types.ts";

interface BrowserTab {
  readonly id?: number;
}

interface InjectionResult {
  readonly result?: RawPageData;
}

interface ChromeStorageArea {
  get(keys: string[], callback: (items: Record<string, string>) => void): void;
  set(items: Record<string, string>, callback: () => void): void;
}

interface BrowserStorageArea {
  get(keys: string[]): Promise<Record<string, string>>;
  set(items: Record<string, string>): Promise<void>;
}

interface TabQuery {
  readonly active: boolean;
  readonly currentWindow: boolean;
}

interface Injection {
  readonly target: { readonly tabId: number };
  readonly func: () => RawPageData;
}

interface RuntimeLike {
  getURL(path: string): string;
  openOptionsPage(): void;
  onInstalled: { addListener(callback: () => void): void };
}

interface ChromeApi {
  storage: { local: ChromeStorageArea };
  tabs: { query(query: TabQuery, callback: (tabs: BrowserTab[]) => void): void };
  scripting: {
    executeScript(injection: Injection, callback: (results: InjectionResult[]) => void): void;
  };
  runtime: RuntimeLike & { lastError?: { readonly message: string } };
}

interface BrowserApi {
  storage: { local: BrowserStorageArea };
  tabs: { query(query: TabQuery): Promise<BrowserTab[]> };
  scripting: { executeScript(injection: Injection): Promise<InjectionResult[]> };
  runtime: RuntimeLike;
}

interface ExtensionGlobal {
  readonly chrome?: ChromeApi;
  readonly browser?: BrowserApi;
}

const globalScope = globalThis as ExtensionGlobal;

function chromeApi(): ChromeApi {
  const api = globalScope.chrome;
  if (api === undefined) throw new Error("Browser extension API unavailable");
  return api;
}

function browserApi(): BrowserApi | null {
  return globalScope.browser ?? null;
}

function chromeError(): Error | null {
  const message = chromeApi().runtime.lastError?.message;
  return message === undefined ? null : new Error(message);
}

export async function storageGet(keys: readonly string[]): Promise<Record<string, string>> {
  const browser = browserApi();
  if (browser !== null) return await browser.storage.local.get([...keys]);

  return await new Promise<Record<string, string>>((resolve, reject) => {
    chromeApi().storage.local.get([...keys], (items) => {
      const error = chromeError();
      if (error !== null) reject(error);
      else resolve(items);
    });
  });
}

export async function storageSet(items: Record<string, string>): Promise<void> {
  const browser = browserApi();
  if (browser !== null) {
    await browser.storage.local.set(items);
    return;
  }

  await new Promise<void>((resolve, reject) => {
    chromeApi().storage.local.set(items, () => {
      const error = chromeError();
      if (error !== null) reject(error);
      else resolve();
    });
  });
}

export async function activeTabId(): Promise<number | null> {
  const query: TabQuery = { active: true, currentWindow: true };
  const tabs = browserApi() !== null
    ? await (browserApi() as BrowserApi).tabs.query(query)
    : await new Promise<BrowserTab[]>((resolve, reject) => {
        chromeApi().tabs.query(query, (found) => {
          const error = chromeError();
          if (error !== null) reject(error);
          else resolve(found);
        });
      });

  const id = tabs[0]?.id;
  return typeof id === "number" ? id : null;
}

export async function executeInTab(tabId: number, collect: () => RawPageData): Promise<RawPageData> {
  const injection: Injection = { target: { tabId }, func: collect };
  const results = browserApi() !== null
    ? await (browserApi() as BrowserApi).scripting.executeScript(injection)
    : await new Promise<InjectionResult[]>((resolve, reject) => {
        chromeApi().scripting.executeScript(injection, (injected) => {
          const error = chromeError();
          if (error !== null) reject(error);
          else resolve(injected);
        });
      });

  const data = results[0]?.result;
  if (data === undefined) throw new Error("No page data returned");
  return data;
}

export function extensionUrl(path: string): string {
  const browser = browserApi();
  return browser !== null ? browser.runtime.getURL(path) : chromeApi().runtime.getURL(path);
}

export function openOptionsPage(): void {
  const browser = browserApi();
  if (browser !== null) browser.runtime.openOptionsPage();
  else chromeApi().runtime.openOptionsPage();
}

export function onExtensionInstalled(callback: () => void): void {
  const browser = browserApi();
  if (browser !== null) browser.runtime.onInstalled.addListener(callback);
  else chromeApi().runtime.onInstalled.addListener(callback);
}
