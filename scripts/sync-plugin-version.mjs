#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));

for (const file of [".claude-plugin/plugin.json", ".antigravity-plugin/plugin.json"]) {
  const path = join(repo, file);
  const source = readFileSync(path, "utf8");
  const current = JSON.parse(source).version;

  if (current === version) {
    console.log(`${file} version is ${version} (in sync)`);
    continue;
  }
  if (process.argv.includes("--check")) {
    console.error(`${file} version is ${current}, package.json is ${version}. Run \`node scripts/sync-plugin-version.mjs\`.`);
    process.exitCode = 1;
    continue;
  }
  const updated = source.replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`);
  if (JSON.parse(updated).version !== version) throw new Error(`no version field to replace in ${file}`);
  writeFileSync(path, updated);
  console.log(`${file} version ${current} -> ${version}`);
}
