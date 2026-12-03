import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED_PERMISSIONS = new Set(["storage", "activeTab", "scripting"]);
const LOCAL_HOST_PATTERN = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/\*$/;
const PRODUCTION_HOST_PATTERN = /^https:\/\/[a-z0-9.-]+(?::\d+)?\/\*$/i;
// Self-hosters add their exact origins here. Emptiness is fine for local dev.
const EXTRA_HOSTS = (process.env.AEGIS_COMPANION_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter((value) => value.length > 0);
const PROVIDER_HINTS = [
  "composio",
  "openai",
  "anthropic",
  "googleapis",
  "github",
  "slack",
  "telegram",
  "notion",
];

function load(name) {
  const path = join(root, name);
  return JSON.parse(readFileSync(path, "utf8"));
}

function checkCommon(manifest, name, failures) {
  if (manifest.manifest_version !== 3) failures.push(`${name}: manifest_version must be 3`);
  if (!Array.isArray(manifest.permissions)) {
    failures.push(`${name}: permissions must be an array`);
    return;
  }
  for (const permission of manifest.permissions) {
    if (!ALLOWED_PERMISSIONS.has(permission)) {
      failures.push(`${name}: unexpected permission ${permission}`);
    }
  }
  if (!manifest.permissions.includes("storage") || !manifest.permissions.includes("activeTab")) {
    failures.push(`${name}: storage and activeTab are required`);
  }
  if (typeof manifest.action?.default_popup !== "string") {
    failures.push(`${name}: action.default_popup is required`);
  }
  if (manifest.options_ui?.open_in_tab !== true) {
    failures.push(`${name}: options_ui.open_in_tab must be true`);
  }

  const hosts = manifest.host_permissions;
  if (!Array.isArray(hosts) || hosts.length === 0) {
    failures.push(`${name}: host_permissions must be a non-empty array`);
    return;
  }
  for (const host of hosts) {
    if (typeof host !== "string") {
      failures.push(`${name}: host permission must be a string`);
      continue;
    }
    const localhost = LOCAL_HOST_PATTERN.test(host);
    const production = EXTRA_HOSTS.includes(host) && PRODUCTION_HOST_PATTERN.test(host);
    if (!localhost && !production) {
      failures.push(`${name}: host permission is not an allowed origin: ${host}`);
    }
  }

  const csp = manifest.content_security_policy?.extension_pages;
  if (
    typeof csp !== "string" ||
    !csp.includes("script-src 'self'") ||
    !csp.includes("object-src 'self'") ||
    csp.includes("unsafe-inline") ||
    csp.includes("unsafe-eval")
  ) {
    failures.push(`${name}: a restrictive extension_pages CSP is required`);
  }

  const raw = JSON.stringify(manifest);
  if (raw.includes("<all_urls>") || raw.includes("*://")) {
    failures.push(`${name}: wildcard host permissions are forbidden`);
  }
  for (const hint of PROVIDER_HINTS) {
    if (raw.toLowerCase().includes(hint)) {
      failures.push(`${name}: provider-domain reference found: ${hint}`);
    }
  }
}

export function checkManifests() {
  const failures = [];
  const chrome = load("manifest.chrome.json");
  const firefox = load("manifest.firefox.json");

  checkCommon(chrome, "chrome", failures);
  checkCommon(firefox, "firefox", failures);

  if (typeof chrome.background?.service_worker !== "string") {
    failures.push("chrome: background.service_worker is required");
  }
  if (chrome.background?.type !== "module") {
    failures.push("chrome: background.type must be module");
  }
  if (typeof chrome.key !== "string" || chrome.key.length < 8) {
    failures.push("chrome: a stable-id key or placeholder is required");
  }
  if (!Array.isArray(firefox.background?.scripts) || firefox.background.scripts.length === 0) {
    failures.push("firefox: background.scripts is required");
  }
  if (typeof firefox.browser_specific_settings?.gecko?.id !== "string") {
    failures.push("firefox: gecko id is required");
  }
  const chromePermissions = Array.isArray(chrome.permissions) ? [...chrome.permissions].sort() : [];
  const firefoxPermissions = Array.isArray(firefox.permissions) ? [...firefox.permissions].sort() : [];
  if (JSON.stringify(chromePermissions) !== JSON.stringify(firefoxPermissions)) {
    failures.push("permission sets differ between manifests");
  }

  return failures;
}

const invokedFile = process.argv[1] === undefined ? null : resolve(process.argv[1]);
if (invokedFile !== null && import.meta.url === pathToFileURL(invokedFile).href) {
  const failures = checkManifests();
  if (failures.length > 0) {
    for (const failure of failures) process.stderr.write(`FAIL ${failure}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("Extension manifest check passed (chrome + firefox).\n");
  }
}
