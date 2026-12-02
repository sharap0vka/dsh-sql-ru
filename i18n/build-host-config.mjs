// Builds the Russian host-config.js for dsh-sql: base descriptions in Russian,
// original zh/en i18n blocks preserved, and a new ru block added.
import fs from 'node:fs';
import { rewrite } from './jstok.mjs';

const [, , origPath, outPath] = process.argv;
const dir = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const src = fs.readFileSync(origPath, 'utf8');

const inv = JSON.parse(fs.readFileSync(dir + '/inv/inv-host-config.json', 'utf8'));
const dict = JSON.parse(fs.readFileSync(dir + '/dict-host-config.json', 'utf8'));
const map = {};
for (const [idxStr, value] of Object.entries(dict)) {
  const item = inv.items[Number(idxStr) - 1];
  if (!item) throw new Error('dict index out of range: ' + idxStr);
  map[item.value] = value;
}

const i18nAt = src.indexOf('.i18n({');
if (i18nAt < 0) throw new Error('.i18n({ not found');
const head = src.slice(0, i18nAt);
const rest = src.slice(i18nAt);

const bodyStart = rest.indexOf('i18n({') + 'i18n({'.length;
const tailAt = rest.lastIndexOf('\n});');
if (tailAt < 0) throw new Error('i18n tail not found');
const body = rest.slice(bodyStart, tailAt);
const tail = rest.slice(tailAt);

const enAt = body.indexOf('\n    en: {');
if (enAt < 0) throw new Error('en block not found');
const zhPart = body.slice(0, enAt);
const enPart = body.slice(enAt);
if (!/^\s*zh:\s*\{/.test(zhPart)) throw new Error('zh block is not first');

const ruSource = zhPart.replace(/^(\s*)zh:(\s*)\{/, '$1ru:$2{');
const ruRes = rewrite(ruSource, map);
const ruPart = ruRes.out;

const headRes = rewrite(head, map);
if (headRes.codeCjk.length) throw new Error('CJK left in code of the schema head');

const out = headRes.out + '.i18n({' + zhPart + enPart + ruPart + tail;
fs.writeFileSync(outPath, out, 'utf8');

const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g;
console.log(`host-config built: ${out.length} bytes`);
console.log(`head replacements=${headRes.replaced} ruBlock replacements=${ruRes.replaced} remainingCJK=${(out.match(CJK) || []).length}`);
for (const u of [...headRes.unused, ...ruRes.unused]) console.log('  UNUSED ' + JSON.stringify(u.slice(0, 60)));
