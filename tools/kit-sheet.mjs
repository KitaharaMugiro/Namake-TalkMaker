// node tools/kit-sheet.mjs
//
// Builds .e2e/kit-sheet/index.html: still frames of every kit component (and
// of the whole composition), drawn by the same code the renderer uses. Open it
// in a browser after changing how diagrams look. Development only.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const work = path.join(repo, ".e2e");
const job = path.join(work, "kit-sheet-job");
const out = path.join(work, "kit-sheet");

function sh(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

fs.mkdirSync(work, { recursive: true });
const request = { ...JSON.parse(fs.readFileSync(path.join(repo, "examples/sample/request.json"), "utf8")), slug: "kit-sheet-job" };
delete request.script_file;
fs.writeFileSync(path.join(work, "kit-sheet-request.json"), JSON.stringify(request));
sh("node", [path.join(repo, "src/cli/main.mjs"), "generate", path.join(work, "kit-sheet-request.json"), `--out=${work}`, "--force", "--human"], repo);
fs.cpSync(path.join(repo, process.env.SHEET_CHANNEL ?? "channel-template"), path.join(job, "channel"), { recursive: true });
if (!fs.existsSync(path.join(job, "node_modules", "esbuild"))) {
  sh("npm", ["install", "--no-audit", "--no-fund"], job);
  sh("npm", ["install", "--no-audit", "--no-fund", "--no-save", "@remotion/player@4.0.548", "esbuild@0.25.12"], job);
}

const sheet = JSON.parse(fs.readFileSync(path.join(repo, "tools/sheet/sheet.json"), "utf8"));
fs.writeFileSync(path.join(job, "plan/edit.json"), `${JSON.stringify(sheet.edit, null, 2)}\n`);
fs.writeFileSync(path.join(job, "sheet.json"), JSON.stringify(sheet));
fs.copyFileSync(path.join(repo, "tools/site/demos.json"), path.join(job, "site-demos.json"));
fs.copyFileSync(path.join(repo, "tools/sheet/sheet.tsx"), path.join(job, "sheet-entry.tsx"));

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "fonts"), { recursive: true });
sh(path.join(job, "node_modules/.bin/esbuild"), [
  "sheet-entry.tsx", "--bundle", "--format=iife", "--jsx=automatic", "--loader:.mjs=js",
  "--define:process.env.NODE_ENV=\"production\"", `--outfile=${path.join(out, "sheet.js")}`,
], job);
fs.cpSync(path.join(job, "public/fonts"), path.join(out, "fonts"), { recursive: true });
fs.writeFileSync(path.join(out, "index.html"), `<!doctype html><html lang="ja"><meta charset="utf-8"><title>kit sheet</title>
<style>body{margin:0;background:#777;font-family:sans-serif}#app{display:grid;grid-template-columns:repeat(2,960px);gap:8px;padding:8px}figure{margin:0}figcaption{font-size:14px;color:#fff;padding:2px 4px}</style>
<div id="app"></div><script src="sheet.js"></script></html>\n`);
console.error(`\nsheet: ${path.relative(repo, out)}/index.html`);
