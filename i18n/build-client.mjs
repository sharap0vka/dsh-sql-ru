// Builds the Russian client bundle for dsh-sql from the pristine original.
// Usage: node build-client.mjs <origClient.js> <outClient.js>
import fs from 'node:fs';
import { rewrite } from './jstok.mjs';

const [, , origPath, outPath] = process.argv;
const dir = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const src = fs.readFileSync(origPath, 'utf8');
let out = src;

function replaceOnce(from, to, label) {
  const first = out.indexOf(from);
  if (first < 0) throw new Error(`[${label}] anchor not found`);
  if (out.indexOf(from, first + 1) >= 0) throw new Error(`[${label}] anchor is not unique`);
  out = out.slice(0, first) + to + out.slice(first + from.length);
}

// 1. Locale detection inside the bundled updates client.
replaceOnce(
  "  const language = () => String(ctx.locale?.getSnapshot?.().active || '').startsWith('en') ? 'en' : 'zh';",
  "  const language = () => { const raw = String(ctx.locale?.getSnapshot?.().active || '').toLowerCase(); return raw.startsWith('en') ? 'en' : raw.startsWith('ru') ? 'ru' : 'zh'; };",
  'updates language',
);

// 2. Plugin row labels: English for every non-Chinese locale (no Russian labels in the registry).
replaceOnce(
  "    const title = language() === 'en' ? original.labelEn : original.label;",
  "    const title = language() === 'zh' ? original.label : original.labelEn;",
  'updates title',
);
replaceOnce(
  "(language() === 'en' ? row.labelEn : row.label)",
  "(language() === 'zh' ? row.label : row.labelEn)",
  'updates row label',
);

// 3. Date locale for the "last checked" line.
replaceOnce(
  "new Date(row.checkedAt).toLocaleString(language() === 'en' ? 'en-US' : 'zh-CN')",
  "new Date(row.checkedAt).toLocaleString(language() === 'zh' ? 'zh-CN' : language() === 'ru' ? 'ru-RU' : 'en-US')",
  'updates date locale',
);

// 3b. The updates client reads the label of buttons in DSH's own plugin settings
// (host DOM, localized by DSH itself), so the Russian labels of the harness must
// be recognized as well as the Chinese and English ones.
replaceOnce(
  String.raw`if (/^(?:正在保存|保存中|Saving)(?:[.…\s]|$)/i.test(label) || button.getAttribute('aria-busy') === 'true') busy = true;`,
  String.raw`if (/^(?:正在保存|保存中|Saving|Сохранени\S*)/i.test(label) || button.getAttribute('aria-busy') === 'true') busy = true;`,
  'native busy regex',
);
replaceOnce(
  String.raw`if (!button.disabled && button.getAttribute('aria-disabled') !== 'true' && /^(?:保存(?:更改|设置|配置)?|Save(?: changes| settings| configuration)?)(?:\s+(?:Ctrl|⌘|Enter|↵).*)?$/i.test(label)) dirty = true;`,
  String.raw`if (!button.disabled && button.getAttribute('aria-disabled') !== 'true' && /^(?:保存(?:更改|设置|配置)?|Save(?: changes| settings| configuration)?|Сохранить(?:\s+(?:изменения|настройки|конфигурацию))?)(?:\s+(?:Ctrl|⌘|Enter|↵).*)?$/i.test(label)) dirty = true;`,
  'native save regex',
);

// 4. dsh-sql's own product locale resolution.
replaceOnce(
  "        if (raw) return String(raw).toLowerCase().startsWith('en') ? 'en' : 'zh';",
  "        if (raw) { const id = String(raw).toLowerCase(); return id.startsWith('en') ? 'en' : id.startsWith('ru') ? 'ru' : 'zh'; }",
  'sql readLocale',
);

// 5. Russian overlay for the STRINGS table.
const ru = JSON.parse(fs.readFileSync(dir + '/dict-strings-ru.json', 'utf8'));
const ruLines = Object.entries(ru).map(([k, v]) => `      ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(v)},`);
const ruBlock = `\n    // Russian localization overlay for STRINGS (keyed by the same keys).\n    const RU = {\n${ruLines.join('\n')}\n    };\n`;
replaceOnce(
  '    };\n\n    function textFor(key, lang) {',
  '    };\n' + ruBlock + '\n    function textFor(key, lang) {',
  'STRINGS insert',
);

// 6. textFor resolves the Russian overlay first for the ru locale.
replaceOnce(
  `    function textFor(key, lang) {
      const entry = STRINGS[key];
      if (!entry) return key;
      return entry[lang === 'en' ? 1 : 0];
    }`,
  `    function textFor(key, lang) {
      const entry = STRINGS[key];
      if (!entry) return key;
      if (lang === 'ru') return RU[key] ?? entry[0];
      return entry[lang === 'en' ? 1 : 0];
    }`,
  'textFor',
);

// 7. Verify every STRINGS key got a Russian entry.
const stringsBlock = out.slice(out.indexOf('const STRINGS = {'), out.indexOf('\n    };\n\n    // Russian localization overlay'));
const keys = [...stringsBlock.matchAll(/^      ([A-Za-z_$][\w$]*):/gm)].map((m) => m[1]);
const missing = keys.filter((k) => !(k in ru));
const extra = Object.keys(ru).filter((k) => !keys.includes(k));
if (missing.length || extra.length) throw new Error(`STRINGS mismatch. missing=${missing.join(',')} extra=${extra.join(',')}`);

// 8. In-place Russian for the strings outside the STRINGS table (updates suite + 2 leftovers).
const outsideDictPath = dir + '/dict-client-outside.json';
if (fs.existsSync(outsideDictPath)) {
  const inv = JSON.parse(fs.readFileSync(dir + '/inv/inv-client-outside.json', 'utf8'));
  const dict = JSON.parse(fs.readFileSync(outsideDictPath, 'utf8'));
  const map = {};
  for (const [idxStr, value] of Object.entries(dict)) {
    const item = inv.items[Number(idxStr) - 1];
    if (!item) throw new Error('dict index out of range: ' + idxStr);
    map[item.value] = value;
  }
  const stringsStart = out.indexOf('const STRINGS = {');
  const stringsEnd = out.indexOf('\n    };', stringsStart) + 7;
  if (stringsStart < 0 || stringsEnd < 7) throw new Error('STRINGS range not found before rewrite');
  const res = rewrite(out, map, (lit) => lit.start < stringsStart || lit.start >= stringsEnd);
  out = res.out;
  console.log(`outside-STRINGS: dict=${Object.keys(map).length} replaced=${res.replaced} codeCJK=${res.codeCjk.length}`);
  for (const u of res.unused) console.log('  UNUSED ' + JSON.stringify(u.slice(0, 50)));
} else {
  console.log('outside-STRINGS: dictionary not present, skipped');
}

fs.writeFileSync(outPath, out, 'utf8');
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g;
console.log(`written ${outPath}: ${out.length} bytes, remaining CJK chars=${(out.match(CJK) || []).length}`);
