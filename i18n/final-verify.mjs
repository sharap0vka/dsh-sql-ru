import fs from "node:fs";
import { pathToFileURL } from "node:url";
const { scan } = await import(pathToFileURL(process.argv[2] + "/jstok.mjs").href);
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
const pkg = process.argv[3];
for (const m of ["tools", "sql-lexer", "adapters", "sqlite-adapter", "sqlite-engine", "approval", "config", "web", "index", "host-config"]) {
  const src = fs.readFileSync(`${pkg}/lib/${m}.js`, "utf8");
  const { literals } = scan(src);
  const left = literals.filter((l) => CJK.test(l.raw)).length;
  const comments = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
  const noComments = src.replace(comments, "");
  const codeCjk = (noComments.match(/[\u4e00-\u9fff]/g) || []).length;
  console.log(`${m}: cjkLiterals=${left} cjkOutsideComments=${codeCjk}`);
}