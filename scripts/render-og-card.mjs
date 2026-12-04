import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const source = path.join(here, 'og-card.html');
const output = path.join(root, 'site', 'assets', 'og.png');

const candidates = [];
if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
if (process.platform === 'win32') {
  candidates.push(
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  );
} else if (process.platform === 'darwin') {
  candidates.push(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  );
} else {
  candidates.push('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge');
}

const chrome = candidates.find((candidate) => {
  if (candidate.includes(path.sep) || path.isAbsolute(candidate)) return fs.existsSync(candidate);
  try {
    execFileSync(candidate, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
});

if (!chrome) {
  console.error('Could not find Chrome/Chromium. Set CHROME_PATH to a browser executable.');
  process.exit(1);
}

if (!fs.existsSync(source)) {
  console.error(`Missing source card: ${source}`);
  process.exit(1);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-og-'));

try {
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1200,630',
      '--run-all-compositor-stages-before-draw',
      `--user-data-dir=${profile}`,
      `--screenshot=${output}`,
      pathToFileURL(source).href,
    ],
    { stdio: 'inherit' },
  );

  const png = fs.readFileSync(output);
  const signature = png.toString('ascii', 1, 4);
  if (signature !== 'PNG') throw new Error('output is not a PNG file');

  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== 1200 || height !== 630) {
    throw new Error(`expected 1200x630, got ${width}x${height}`);
  }

  console.log(`Rendered ${path.relative(root, output)} (${width}x${height}, ${png.length} bytes)`);
} finally {
  fs.rmSync(profile, { recursive: true, force: true });
}
