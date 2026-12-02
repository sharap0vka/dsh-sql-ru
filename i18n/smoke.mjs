import { pathToFileURL } from "node:url";
const pkg = process.argv[2];
const load = (m) => import(pathToFileURL(pkg + "/lib/" + m + ".js").href);
const tools = await load("tools");
const config = await load("config");
const hostConfig = await load("host-config");
const approval = await load("approval");

console.log("=== connectionErrorHint(ECONNREFUSED) ===");
console.log(tools.connectionErrorHint("connect ECONNREFUSED 127.0.0.1:3306"));

console.log("\n=== summarizeWriteScript(DROP) ===");
console.log((tools.summarizeWriteScript("DROP TABLE users; DELETE FROM orders;", "postgres") || "").slice(0, 400));

console.log("\n=== approvalProblem(never) ===");
console.log(approval.approvalProblem("never", "writeApproval"));

const cfg = config.resolveConfig({});
console.log("\n=== resolveConfig({}) ===");
console.log("connections=" + cfg.connections.map((c) => c.name + "/" + c.engine).join(",") + " maxRows=" + cfg.maxRows);

const desc = hostConfig.Config.meta?.description ?? hostConfig.Config.description;
console.log("\n=== Config description locales ===");
console.log(Object.keys(desc || {}).join(","));
console.log("ru: " + (desc?.ru ?? "").slice(0, 120));
console.log("zh: " + (desc?.zh ?? "").slice(0, 60));

const built = tools.buildSqlTools(() => cfg, () => "ask");
console.log("\n=== tool descriptions ===");
for (const t of built.tools) console.log("- " + t.name + ": " + String(t.description).slice(0, 110));