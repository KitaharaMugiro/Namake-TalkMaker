// node tools/build-site.mjs [--out=_site]
//
// Builds the GitHub Pages site:
//   index.html  the input form. "ジョブのZIPを生成" builds the job ZIP in the
//               browser with src/core (the same code as the CLI and MCP).
//               job-files.json carries the job template and the channel
//               template; the font is served from fonts/.
//   kit.html    the preview of captions and diagrams, played with
//               @remotion/player. A job is generated from the sample request
//               and the page is bundled from inside it, so it shows exactly
//               what a job renders.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readTree } from "../src/host/generate.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outArg = process.argv.slice(2).find((arg) => arg.startsWith("--out="));
const out = path.resolve(repo, outArg ? outArg.slice(6) : "_site");
const work = path.join(repo, ".e2e");
const job = path.join(work, "ep001-sanpo");

function sh(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

fs.rmSync(job, { recursive: true, force: true });
sh("node", [path.join(repo, "src/cli/main.mjs"), "generate", path.join(repo, "examples/sample/request.json"), `--out=${work}`, "--human"], repo);
// The page always shows the template's look, not a private channel/.
fs.cpSync(path.join(repo, "channel-template"), path.join(job, "channel"), { recursive: true });
sh("npm", ["install", "--no-audit", "--no-fund"], job);
sh("npm", ["install", "--no-audit", "--no-fund", "--no-save", "@remotion/player@4.0.548", "esbuild@0.25.12"], job);

// No recording: the timeline is virtual and the speaker is a stand-in.
const demos = JSON.parse(fs.readFileSync(path.join(repo, "tools/site/demos.json"), "utf8"));
const pick = (name) => demos.find((demo) => demo.component === name).props;
const edit = {
  version: 1,
  keep: [],
  captions: [
    { start: 0.3, end: 3.2, text: "散歩は、*続けようと思わないほうが*続きます" },
    { start: 3.4, end: 6.4, text: "三か月やってみて分かったことを話します" },
    { start: 7.2, end: 10.6, text: "世の中の続け方を並べると、こうなります" },
    { start: 10.8, end: 13.6, text: "自分がいるのは左下です" },
    { start: 14.6, end: 17.4, text: "ジョギングも筋トレも早起きも、全部やめました" },
    { start: 17.6, end: 20.4, text: "最後に残ったのが散歩でした" },
    { start: 21.2, end: 24.2, text: "雨の日に一度休んで、そこで終わると思っていました" },
  ],
  overlays: [
    { id: "quadrant", component: "Quadrant", layout: "side", start: 7, end: 13.8, props: pick("Quadrant") },
    { id: "strike", component: "StrikeList", layout: "full", start: 14.4, end: 20.6, props: pick("StrikeList") },
    { id: "telop", component: "BigTelop", layout: "over", captions: "hide", start: 24.6, end: 28, props: pick("BigTelop") },
  ],
  chapters: [
    { at: 0, title: "続けようと思わない" },
    { at: 21, title: "雨の日に休んだ" },
  ],
  bgm: null,
};
fs.writeFileSync(path.join(job, "plan/edit.json"), `${JSON.stringify(edit, null, 2)}\n`);
fs.copyFileSync(path.join(repo, "tools/site/demos.json"), path.join(job, "site-demos.json"));
fs.copyFileSync(path.join(repo, "tools/site/site.tsx"), path.join(job, "site-entry.tsx"));

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "fonts"), { recursive: true });
const esbuild = path.join(job, "node_modules/.bin/esbuild");
sh(esbuild, [
  "site-entry.tsx", "--bundle", "--minify", "--format=iife",
  "--jsx=automatic", "--loader:.mjs=js", "--define:process.env.NODE_ENV=\"production\"", `--outfile=${path.join(out, "app.js")}`,
], job);
sh(esbuild, [path.join(repo, "tools/site/form.mjs"), "--bundle", "--minify", "--format=iife", "--target=es2022", `--outfile=${path.join(out, "form.js")}`], repo);
// The form always starts from the channel template; a person's own channel/
// is picked in the browser and never published.
const encode = (files) => Object.fromEntries([...files].map(([name, bytes]) => [name, Buffer.from(bytes).toString("base64")]));
fs.writeFileSync(path.join(out, "job-files.json"), JSON.stringify({
  template: encode(readTree(path.join(repo, "job-template"))),
  channel: encode(readTree(path.join(repo, "channel-template"))),
}));
const style = JSON.parse(fs.readFileSync(path.join(job, "channel/style.json"), "utf8"));
fs.copyFileSync(path.join(job, "public", style.font.file), path.join(out, style.font.file));
fs.copyFileSync(path.join(repo, "job-assets/fonts/OFL.txt"), path.join(out, "fonts/OFL.txt"));
const version = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")).version;
for (const [from, to] of [["kit.html", "kit.html"], ["form.html", "index.html"]]) {
  fs.writeFileSync(path.join(out, to), fs.readFileSync(path.join(repo, "tools/site", from), "utf8").replace("__BUILD__", `v${version}`));
}
fs.writeFileSync(path.join(out, ".nojekyll"), "");
console.error(`\nsite: ${path.relative(repo, out)}/`);
