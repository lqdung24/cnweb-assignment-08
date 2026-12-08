const { readdir } = require("node:fs/promises");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

async function check(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) await check(filename);
    else if (/\.(js|cjs)$/.test(entry.name)) {
      const result = spawnSync(process.execPath, ["--check", filename], { stdio: "inherit" });
      if (result.status !== 0) throw new Error(`Syntax check failed: ${filename}`);
    }
  }
}

async function main() {
  const root = path.join(__dirname, "..");
  await check(path.join(root, "backend"));
  await check(path.join(root, "scripts"));
  console.info("Backend/scripts JavaScript syntax: OK.");
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
