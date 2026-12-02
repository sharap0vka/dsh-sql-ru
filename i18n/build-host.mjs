import fs from "node:fs";
import { rewrite } from "./jstok.mjs";
const [, , lib, dir, name] = process.argv;
const f = `${dir}/dict-${name}.json`;
if (!fs.existsSync(f)) { console.log(`${name}: no dict`); process.exit(0); }
const inv = JSON.parse(fs.readFileSync(`${dir}/inv/inv-${name}.json`, "utf8"));
const dict = JSON.parse(fs.readFileSync(f, "utf8"));
const map = {};
const missing = [];
for (const [idxStr, value] of Object.entries(dict)) {
  const item = inv.items[Number(idxStr) - 1];
  if (!item) { missing.push(idxStr); continue; }
  map[item.value] = value;
}
const src = fs.readFileSync(`${lib}/${name}.js`, "utf8");
const res = rewrite(src, map);
fs.writeFileSync(`${dir}/out/${name}.js`, res.out, "utf8");
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g;
const left = (res.out.match(CJK) || []).length;
console.log(`${name}: dict=${Object.keys(map).length} replaced=${res.replaced} codeCJK=${res.codeCjk.length} unused=${res.unused.length} remainingCJK=${left}${missing.length ? " badIdx=" + missing.join(",") : ""}`);
for (const u of res.unused) console.log("  UNUSED " + JSON.stringify(u.slice(0, 60)));