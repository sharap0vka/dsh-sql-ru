// Apply a key-indexed translation dictionary to a bundle and report the result.
// Usage: node patch.mjs <bundle.js> <inventory.json> <out.js> <dict1.json> [dict2.json ...]
import fs from 'node:fs';
import path from 'node:path';
import { rewrite } from './jstok.mjs';

const [, , srcPath, invPath, outPath, ...dictPaths] = process.argv;

const inv = JSON.parse(fs.readFileSync(invPath, 'utf8'));
const dict = new Map();
const errors = [];
for (const p of dictPaths) {
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  for (const [idxStr, ru] of Object.entries(raw)) {
    const idx = Number(idxStr);
    const item = inv.items[idx - 1];
    if (!item) { errors.push(`dict ${path.basename(p)}: index ${idx} out of range`); continue; }
    let value = ru;
    if (value.startsWith('@@FILE:')) {
      const file = path.resolve(path.dirname(p), value.slice('@@FILE:'.length));
      value = fs.readFileSync(file, 'utf8');
    }
    if (dict.has(item.value)) errors.push(`duplicate key for index ${idx}: ${JSON.stringify(item.value.slice(0, 30))}`);
    dict.set(item.value, value);
  }
}

const src = fs.readFileSync(srcPath, 'utf8');
const map = Object.fromEntries(dict);
const res = rewrite(src, map);
fs.writeFileSync(outPath, res.out, 'utf8');

const cjk = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g;
const remaining = [...new Set(res.out.match(cjk) || [])];
console.log(`${path.basename(srcPath)}: literals=${res.literalCount} replaced=${res.replaced} codeCJK=${res.codeCjk.length}`);
console.log(`dictEntries=${dict.size} unused=${res.unused.length} remainingUniqueCJK=${remaining.length}`);
if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
for (const u of res.unused) {
  const idx = inv.items.findIndex((x) => x.value === u) + 1;
  console.log(`UNUSED idx=${idx} ${JSON.stringify(u.slice(0, 60))}`);
}
if (remaining.length) {
  const ctx = [];
  const re = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+/g;
  let m;
  while ((m = re.exec(res.out)) !== null && ctx.length < 40) {
    ctx.push(JSON.stringify(res.out.slice(Math.max(0, m.index - 25), m.index + m[0].length + 25)));
  }
  console.log('REMAINING CONTEXT:\n' + ctx.join('\n'));
}
