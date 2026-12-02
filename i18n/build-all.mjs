// End-to-end build of the Russian dsh-sql bundle set from the pristine originals.
// Usage: node build-all.mjs <packageDir> <outDir>
import fs from 'node:fs';
import { rewrite } from './jstok.mjs';
import { FIXUPS } from './fixups.mjs';

const [, , origLibRoot, outDir] = process.argv;
const here = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const lib = origLibRoot;

const HOST_MODULES = ['tools', 'sql-lexer', 'adapters', 'sqlite-adapter', 'sqlite-engine', 'approval', 'config', 'web', 'index'];
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g;

let failed = false;
for (const name of HOST_MODULES) {
  const orig = fs.readFileSync(`${lib}/${name}.js`, 'utf8');
  const inv = JSON.parse(fs.readFileSync(`${here}/inv/inv-${name}.json`, 'utf8'));
  const dictPath = `${here}/dict-${name}.json`;
  if (!fs.existsSync(dictPath)) throw new Error('no dictionary for ' + name);
  const dict = JSON.parse(fs.readFileSync(dictPath, 'utf8'));
  const map = {};
  for (const [idxStr, value] of Object.entries(dict)) {
    const item = inv.items[Number(idxStr) - 1];
    if (!item) throw new Error(`${name}: dict index out of range ${idxStr}`);
    map[item.value] = value;
  }
  const res = rewrite(orig, map);
  let out = res.out;
  for (const [from, to] of FIXUPS[name] ?? []) {
    const first = out.indexOf(from);
    if (first < 0) throw new Error(`${name}: fixup anchor not found: ${from.slice(0, 50)}`);
    if (out.indexOf(from, first + 1) >= 0) throw new Error(`${name}: fixup anchor not unique: ${from.slice(0, 50)}`);
    out = out.slice(0, first) + to + out.slice(first + from.length);
  }
  const leftLits = countCjkLiterals(out);
  console.log(`${name}: dict=${Object.keys(map).length} replaced=${res.replaced} codeCJK=${res.codeCjk.length} leftoverCjkLiterals=${leftLits}`);
  if (res.codeCjk.length || leftLits) failed = true;
  fs.writeFileSync(`${outDir}/${name}.js`, out, 'utf8');
  void CJK;
}

function countCjkLiterals(src) {
  // Cheap but strict: any CJK outside a // or /* */ comment is a leftover.
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  return (stripped.match(/[\u4e00-\u9fff\uff00-\uffef]/g) || []).length;
}

if (failed) {
  console.log('WARNING: leftovers detected, see per-module counters');
}
