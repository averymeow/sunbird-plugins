// Builds the plugin repository index Sunbird reads.
//
// Scans the repo for plugins, writes each one to dist/<name>.js with LF line
// endings, and lists them in dist/external.json with a SHA-256 per file.
// Sunbird loads external.json from this repo's latest GitHub release, so a
// relative entry URL resolves to the matching asset in that same release.
//
// A plugin lives in either layout:
//   <name>/<name>.js      (one folder per plugin)
//   <name>.js             (at the repo root)
//
// Index fields come from the leading // @ lines, the header Sunbird reads:
//   // @description ...   // @version ...   // @platform android
//   // @warning ...
//
// Usage: node scripts/build-index.mjs

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = `${root}dist/`;
const SKIP = new Set(['.git', '.github', 'dist', 'node_modules', 'scripts']);
const NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;

// The header ends at the first line that is not a // comment.
function parseHeader(source) {
  const fields = {};
  for (const line of source.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('//')) break;
    const match = /^\/\/\s*@([A-Za-z-]+)(?:\s+(.*))?$/.exec(trimmed);
    if (match) fields[match[1]] = (match[2] ?? '').trim();
  }
  return fields;
}

function findPlugins() {
  const found = [];
  for (const entry of readdirSync(root).sort()) {
    if (SKIP.has(entry)) continue;
    const path = `${root}${entry}`;
    if (statSync(path).isDirectory()) {
      const file = `${path}/${entry}.js`;
      if (existsSync(file)) found.push({ name: entry, file });
    } else if (entry.endsWith('.js')) {
      found.push({ name: entry.slice(0, -3), file: path });
    }
  }
  return found;
}

const index = [];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const { name, file } of findPlugins()) {
  const rel = file.slice(root.length).replaceAll('\\', '/');
  if (!NAME_RE.test(name)) {
    throw new Error(`${rel}: "${name}" is not a valid plugin name (use letters, digits, - and _)`);
  }
  if (index.some((item) => item.name === name)) {
    throw new Error(`${rel}: another plugin is already named "${name}"`);
  }
  // Normalize so local builds on Windows hash the same bytes CI does.
  const source = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const header = parseHeader(source);
  if (!header.description) {
    throw new Error(`${rel}: add a "// @description ..." line at the top`);
  }
  const bytes = Buffer.from(source, 'utf8');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  writeFileSync(`${out}${name}.js`, bytes);

  const entry = { name };
  if (header.version) {
    if (!/^v?\d+(\.\d+){0,2}$/.test(header.version)) {
      throw new Error(`${rel}: "@version ${header.version}" is not a version like 1.2.3`);
    }
    entry.version = header.version;
  }
  entry.description = header.description;
  if (header.warning) entry.warning = header.warning;
  const platform = (header.platform ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (platform.length > 0) entry.platform = platform;
  entry.sha256 = sha256;
  index.push(entry);
  console.log(`${name} ${header.version ?? '(no version)'} ${sha256}`);
}

if (index.length === 0) {
  throw new Error('no plugins found: expected <name>/<name>.js or <name>.js');
}
index.sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(`${out}external.json`, JSON.stringify(index, null, 2) + '\n');
console.log(`wrote dist/external.json (${index.length} plugin${index.length === 1 ? '' : 's'})`);
