import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', 'site');

const pages = ['index.html', 'about.html', 'evidence.html', 'compare.html', '404.html'];
let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error('FAIL: ' + message);
};

const allIds = new Map();

for (const page of pages) {
  const file = path.join(root, page);
  if (!fs.existsSync(file)) {
    fail(`${page} is missing`);
    continue;
  }
  const html = fs.readFileSync(file, 'utf8');

  const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !/^(https?:|#|mailto:|data:)/.test(u));
  const missingRefs = refs.filter((r) => {
    const local = r.split('#')[0].replace(/^\//, '');
    return local !== '' && !fs.existsSync(path.join(root, local));
  });
  if (missingRefs.length) fail(`${page} references missing local files: ${missingRefs.join(', ')}`);

  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))];
  if (dupes.length) fail(`${page} has duplicate ids: ${dupes.join(', ')}`);
  if (page === 'index.html') ids.forEach((id) => allIds.set(id, page));

  const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  const brokenAnchors = [...new Set(anchors.filter((a) => !ids.includes(a)))];
  if (brokenAnchors.length) fail(`${page} has broken anchors: ${brokenAnchors.join(', ')}`);

  // CSP in netlify.toml is style-src 'self', so inline style attributes and
  // inline <style>/<script> blocks would be blocked at runtime.
  if (/(^|\s)style="/.test(html)) fail(`${page} contains an inline style attribute blocked by CSP`);
  if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(html)) fail(`${page} contains an inline script blocked by CSP`);
  if (/<style[\s>]/i.test(html)) fail(`${page} contains an inline <style> block blocked by CSP`);

  const imgsMissingAlt = [...html.matchAll(/<img\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !/\salt=/.test(tag));
  if (imgsMissingAlt.length) fail(`${page} has img tags without alt attributes`);

  const h1s = (html.match(/<h1\b/g) || []).length;
  if (h1s !== 1) fail(`${page} has ${h1s} h1 elements (expected 1)`);

  if (!/<html lang="en"/.test(html)) fail(`${page} is missing lang="en"`);
}

const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
let depth = 0;
let min = 0;
for (const ch of css) {
  if (ch === '{') depth += 1;
  if (ch === '}') depth -= 1;
  min = Math.min(min, depth);
}
if (depth !== 0 || min < 0) fail(`styles.css has unbalanced braces (end ${depth}, min ${min})`);
if (/url\(\s*['"]?https?:/i.test(css)) fail('styles.css loads a remote asset');

for (const asset of ['script.js', 'styles.css', 'assets/mark.svg', 'assets/og.png', 'robots.txt']) {
  if (!fs.existsSync(path.join(root, asset))) fail(`missing site asset: ${asset}`);
}

if (failures) {
  console.error(`${failures} site check failure(s)`);
  process.exit(1);
}

console.log(`Site check passed: ${pages.length} pages, links, anchors, CSP-safe markup, assets and CSS.`);
