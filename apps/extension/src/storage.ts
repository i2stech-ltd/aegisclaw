import { storageGet, storageSet } from "./browser-api.ts";
import { DEFAULT_SETTINGS, STORAGE_KEYS } from "./constants.ts";
import type { ExtensionSettings } from "./types.ts";
import { normalizeBaseUrl } from "./lib/validate.ts";

function savedOrDefault(saved: string | undefined, fallback: string): string {
  return typeof saved === "string" && saved.length > 0 ? saved : fallback;
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await storageGet([...Object.values(STORAGE_KEYS)]);
  const rawBrain = savedOrDefault(stored[STORAGE_KEYS.brainBaseUrl], DEFAULT_SETTINGS.brainBaseUrl);
  const rawGuardian = savedOrDefault(stored[STORAGE_KEYS.guardianBaseUrl], DEFAULT_SETTINGS.guardianBaseUrl);

  return {
    brainBaseUrl: normalizeBaseUrl(rawBrain) ?? DEFAULT_SETTINGS.brainBaseUrl,
    guardianBaseUrl: normalizeBaseUrl(rawGuardian) ?? DEFAULT_SETTINGS.guardianBaseUrl,
    brainCompanionToken: savedOrDefault(
      stored[STORAGE_KEYS.brainCompanionToken],
      DEFAULT_SETTINGS.brainCompanionToken,
    ),
    guardianVerifyToken: savedOrDefault(
      stored[STORAGE_KEYS.guardianVerifyToken],
      DEFAULT_SETTINGS.guardianVerifyToken,
    ),
  };
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await storageSet({
    [STORAGE_KEYS.brainBaseUrl]: normalizeBaseUrl(settings.brainBaseUrl) ?? DEFAULT_SETTINGS.brainBaseUrl,
    [STORAGE_KEYS.guardianBaseUrl]: normalizeBaseUrl(settings.guardianBaseUrl) ?? DEFAULT_SETTINGS.guardianBaseUrl,
    [STORAGE_KEYS.brainCompanionToken]: settings.brainCompanionToken.trim(),
    [STORAGE_KEYS.guardianVerifyToken]: settings.guardianVerifyToken.trim(),
  });
}

export function settingsArePaired(settings: ExtensionSettings): boolean {
  return (
    settings.brainCompanionToken.trim().length > 0 &&
    settings.guardianVerifyToken.trim().length > 0 &&
    normalizeBaseUrl(settings.brainBaseUrl) !== null &&
    normalizeBaseUrl(settings.guardianBaseUrl) !== null
  );
}
