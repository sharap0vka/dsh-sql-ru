import fs from "node:fs";
import { scan, decode } from "./jstok.mjs";
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
const p = process.argv[2];
const out = [];
for (const f of fs.readdirSync(p).filter((n) => n.endsWith(".js"))) {
  const src = fs.readFileSync(p + "/" + f, "utf8");
  const { literals } = scan(src);
  const cjk = literals.filter((l) => CJK.test(l.raw));
  const uniq = new Map();
  for (const l of cjk) {
    const v = decode(l.raw);
    uniq.set(v, (uniq.get(v) || 0) + 1);
  }
  out.push({ file: f, literals: literals.length, cjkLiterals: cjk.length, unique: uniq.size });
}
for (const r of out) console.log(`${r.file}\tcjkLits=${r.cjkLiterals}\tunique=${r.unique}`);
console.log("TOTAL cjkLits=" + out.reduce((a, r) => a + r.cjkLiterals, 0) + " unique=" + out.reduce((a, r) => a + r.unique, 0));