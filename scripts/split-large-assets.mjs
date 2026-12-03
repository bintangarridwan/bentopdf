// Cloudflare Pages rejects files > 25 MiB. Split oversized LibreOffice assets
// into numbered parts plus a <name>.parts.json manifest; libreoffice-loader.ts
// reassembles them in the browser.
import { readdirSync, readFileSync, writeFileSync, unlinkSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const dir = process.argv[2] || 'dist/libreoffice-wasm';
const LIMIT = 25 * 1024 * 1024;
const CHUNK = 20 * 1024 * 1024;

for (const name of readdirSync(dir)) {
  const file = join(dir, name);
  if (statSync(file).size <= LIMIT) continue;
  const buf = readFileSync(file);
  const parts = [];
  for (let i = 0; i * CHUNK < buf.length; i++) {
    const part = `${name}.${i}`;
    writeFileSync(join(dir, part), buf.subarray(i * CHUNK, (i + 1) * CHUNK));
    parts.push(part);
  }
  writeFileSync(`${file}.parts.json`, JSON.stringify(parts));
  unlinkSync(file);
  console.log(`[split] ${basename(file)} -> ${parts.length} parts`);
}
