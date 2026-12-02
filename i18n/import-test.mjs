import { pathToFileURL } from "node:url";
const mods = ["tools", "sql-lexer", "adapters", "sqlite-adapter", "sqlite-engine", "approval", "config", "host-config", "web", "index"];
const pkg = process.argv[2];
for (const m of mods) {
  try {
    const mod = await import(pathToFileURL(pkg + "/lib/" + m + ".js").href);
    console.log(`${m}: OK exports=${Object.keys(mod).slice(0, 7).join(",")}`);
  } catch (error) {
    console.log(`${m}: FAIL ${error.message}`);
  }
}