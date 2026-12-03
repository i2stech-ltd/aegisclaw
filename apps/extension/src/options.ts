import { normalizeBaseUrl } from "./lib/validate.ts";
import { loadSettings, saveSettings } from "./storage.ts";

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing element: ${id}`);
  return element as T;
}

function setText(element: HTMLElement, text: string): void {
  element.textContent = text;
}

async function initialize(): Promise<void> {
  const settings = await loadSettings();
  byId<HTMLInputElement>("brain-base-url").value = settings.brainBaseUrl;
  byId<HTMLInputElement>("guardian-base-url").value = settings.guardianBaseUrl;
  byId<HTMLInputElement>("brain-token").value = settings.brainCompanionToken;
  byId<HTMLInputElement>("guardian-token").value = settings.guardianVerifyToken;

  byId<HTMLFormElement>("settings-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const status = byId<HTMLElement>("save-status");
    const brainBaseUrl = byId<HTMLInputElement>("brain-base-url").value.trim();
    const guardianBaseUrl = byId<HTMLInputElement>("guardian-base-url").value.trim();
    if (normalizeBaseUrl(brainBaseUrl) === null || normalizeBaseUrl(guardianBaseUrl) === null) {
      setText(status, "Enter valid http(s) base URLs.");
      return;
    }

    void saveSettings({
      brainBaseUrl,
      guardianBaseUrl,
      brainCompanionToken: byId<HTMLInputElement>("brain-token").value,
      guardianVerifyToken: byId<HTMLInputElement>("guardian-token").value,
    })
      .then(() => setText(status, "Settings saved locally."))
      .catch(() => setText(status, "Could not save settings."));
  });
}

void initialize();
