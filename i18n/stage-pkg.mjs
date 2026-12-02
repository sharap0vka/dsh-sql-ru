import fs from "node:fs";
const [, , orig, out] = process.argv;
const pkg = JSON.parse(fs.readFileSync(orig, "utf8"));
pkg.description = "Плагин баз данных для DeepSeek Harness: SQLite / MySQL / PostgreSQL — исследование схемы, ограниченные потоковые запросы, статистика таблиц и операции записи с подтверждением. Присылайте issues и PR.";
pkg.keywords = pkg.keywords.map((k) => (k === "数据库" ? "database" : k));
fs.writeFileSync(out, JSON.stringify(pkg, null, 2) + "\n", "utf8");
console.log("staged package.json: " + pkg.description.slice(0, 60));