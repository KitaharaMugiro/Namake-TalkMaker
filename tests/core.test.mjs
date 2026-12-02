import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { buildJobFiles, buildJobZip, isSafeJobPath } from "../src/core/job.mjs";
import { directionCandidates } from "../src/core/candidates.mjs";
import { normalizeRequest } from "../src/core/request.mjs";
import { crc32, zipFiles } from "../src/core/zip.mjs";
import { generateJob, loadRequest, readRequestFile, repoRoot, templateSources } from "../src/host/generate.mjs";

test("a request needs only a title and a slug", () => {
  const result = normalizeRequest({ title: "続けるより、戻ってくる", slug: "ep001" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.video, { width: 1920, height: 1080, fps: 30 });
  assert.equal(result.value.audio.cleanup, "light");
});

test("a request reports every problem at once", () => {
  const result = normalizeRequest({ slug: "日本語", typo: 1, video: { width: 1921 } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("typo")));
  assert.ok(result.errors.some((error) => error.includes("title")));
  assert.ok(result.errors.some((error) => error.includes("slug")));
  assert.ok(result.errors.some((error) => error.includes("偶数")));
});

test("stories may be plain text or objects", () => {
  const result = normalizeRequest({ title: "t", slug: "ep001", stories: ["靴", { label: "雨の日", note: "休んだ" }] });
  assert.deepEqual(result.value.stories, [{ label: "靴", note: "" }, { label: "雨の日", note: "休んだ" }]);
});

test("the same request builds the same files", () => {
  const request = normalizeRequest({ title: "t", slug: "ep001", script: "# 台本" }).value;
  const input = { request, template: new Map([["gitignore", "x"], ["AGENTS.md", "a"]]), channel: new Map([["CHANNEL.md", "c"]]), fonts: new Map() };
  const first = buildJobFiles(input);
  const second = buildJobFiles(input);
  assert.deepEqual([...first], [...second]);
  assert.ok(first.has(".gitignore") && !first.has("gitignore"));
  assert.ok(first.has("channel/CHANNEL.md"));
  assert.equal(JSON.parse(first.get("plan/edit.json")).version, 1);
});

test("the example request loads its script file", () => {
  const request = loadRequest(path.join(repoRoot, "examples/sample/request.json"));
  assert.ok(request.script.includes("散歩"));
  assert.equal(request.stories.length, 2);
});

test("generate writes a job, and --force keeps what was written in it", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "namake-"));
  const requestPath = path.join(repoRoot, "examples/sample/request.json");
  const request = readRequestFile(requestPath);
  const first = generateJob({ request, outDir: out });
  for (const file of ["AGENTS.md", "project.json", "brief.md", "plan/script.md", "plan/edit.json", "channel/CHANNEL.md", "public/fonts/NotoSansJP-Variable.ttf", "public/fonts/InterTight-Variable.ttf", ".gitignore", "scripts/render.mjs", "kit/Quadrant.tsx"]) {
    assert.ok(fs.existsSync(path.join(first.job_dir, file)), file);
  }
  assert.throws(() => generateJob({ request, outDir: out }), /すでにあります/);
  fs.writeFileSync(path.join(first.job_dir, "plan/edit.json"), '{"version":1,"keep":[{"start":0,"end":1}]}');
  fs.writeFileSync(path.join(first.job_dir, "AGENTS.md"), "old");
  const second = generateJob({ request, outDir: out, force: true });
  assert.ok(second.files_kept.includes("plan/edit.json"));
  assert.ok(fs.readFileSync(path.join(first.job_dir, "plan/edit.json"), "utf8").includes('"end":1'));
  assert.notEqual(fs.readFileSync(path.join(first.job_dir, "AGENTS.md"), "utf8"), "old");
  fs.rmSync(out, { recursive: true, force: true });
});

test("every kit component is in the manifest and the registry", () => {
  const kit = path.join(repoRoot, "job-template/kit");
  const manifest = JSON.parse(fs.readFileSync(path.join(kit, "manifest.json"), "utf8")).components.sort();
  const files = fs.readdirSync(kit).filter((name) => /^[A-Z].*\.tsx$/.test(name)).map((name) => name.replace(".tsx", "")).sort();
  assert.deepEqual(manifest, files);
  const index = fs.readFileSync(path.join(kit, "index.ts"), "utf8");
  for (const name of manifest) assert.ok(index.includes(`  ${name},`), name);
});

test("creative fields are free text, passed through as written", () => {
  const free = {
    design: "雑誌のように。でも\r\n手書きの温度も残す",
    differentiation: "よくある「ポイント3つ」にしない",
    prior_knowledge: "散歩を三日でやめた経験がある",
    takeaway: "戻ってくればいい",
    instructions: "最初の一言から",
  };
  const result = normalizeRequest({ title: "t", slug: "ep001", ...free });
  assert.equal(result.ok, true);
  assert.equal(result.value.design, "雑誌のように。でも\n手書きの温度も残す");
  const brief = buildJobFiles({ request: result.value, template: new Map(), channel: new Map(), fonts: new Map() }).get("brief.md");
  for (const text of ["よくある「ポイント3つ」にしない", "散歩を三日でやめた経験がある", "戻ってくればいい", "最初の一言から", "手書きの温度も残す"]) {
    assert.ok(brief.includes(text), text);
  }
});

test("safety: sizes, control characters and the slug are checked; content is not", () => {
  assert.equal(normalizeRequest({ title: "t", slug: "../etc" }).ok, false);
  assert.equal(normalizeRequest({ title: "t", slug: "ep001", design: "x".repeat(100_001) }).ok, false);
  assert.equal(normalizeRequest({ title: "t", slug: "ep001", instructions: "a\u0000b" }).ok, false);
  assert.equal(normalizeRequest({ title: "t", slug: "ep001", video: { width: 99999 } }).ok, false);
  assert.equal(normalizeRequest({ title: "t", slug: "ep001", design: "なんでも。どんな方向でも。" }).ok, true);
  for (const bad of ["/abs", "a/../b", "a\\b", "C:/x", "a//b", "./a", ""]) assert.equal(isSafeJobPath(bad), false, bad);
  assert.equal(isSafeJobPath("public/fonts/NotoSansJP-Variable.ttf"), true);
  assert.throws(() => buildJobFiles({ request: normalizeRequest({ title: "t", slug: "ep001" }).value, template: new Map([["../x", "y"]]), channel: new Map(), fonts: new Map() }));
});

test("direction candidates are a seeded draft, never applied", () => {
  const first = directionCandidates({ seed: 42, count: 3 });
  assert.deepEqual(first, directionCandidates({ seed: 42, count: 3 }));
  assert.equal(first.candidates.length, 3);
  assert.equal(new Set(first.formatted).size, 3);
  assert.throws(() => directionCandidates({ count: 0 }));
  // Generating never needs a candidate.
  assert.equal(normalizeRequest({ title: "t", slug: "ep001" }).ok, true);
});

test("the ZIP is deterministic and unzips to one job folder", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const request = loadRequest(path.join(repoRoot, "examples/sample/request.json"));
  const sources = templateSources();
  const first = buildJobZip({ request, ...sources });
  const second = buildJobZip({ request, ...sources });
  assert.deepEqual(first.bytes, second.bytes);
  assert.equal(first.filename, "ep001-sanpo.zip");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "namake-zip-"));
  fs.writeFileSync(path.join(dir, first.filename), first.bytes);
  const unzip = spawnSync("unzip", ["-q", first.filename], { cwd: dir });
  if (unzip.error) return; // no unzip on this machine
  assert.equal(unzip.status, 0);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["ep001-sanpo", "ep001-sanpo.zip"]);
  const files = buildJobFiles({ request, ...sources });
  for (const [file, content] of files) {
    const bytes = typeof content === "string" ? Buffer.from(content) : Buffer.from(content);
    assert.ok(fs.readFileSync(path.join(dir, "ep001-sanpo", file)).equals(bytes), file);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test("zipFiles keeps Japanese names", () => {
  const bytes = zipFiles(new Map([["ジョブ/台本.md", "本文"]]));
  assert.ok(Buffer.from(bytes).includes(Buffer.from("ジョブ/台本.md")));
});

test("generate --zip and --recording", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "namake-"));
  const request = readRequestFile(path.join(repoRoot, "examples/sample/request.json"));
  const zipped = generateJob({ request, outDir: out, zip: true });
  assert.ok(fs.existsSync(zipped.archive));
  assert.throws(() => generateJob({ request, outDir: out, zip: true }), /すでにあります/);
  const take = path.join(out, "take.mov");
  fs.writeFileSync(take, "");
  const folder = generateJob({ request, outDir: out, recording: take });
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder.job_dir, "work/recording.json"), "utf8")).path, take);
  assert.ok(!fs.existsSync(path.join(folder.job_dir, "recording", "take.mov")), "the recording is not copied");
  assert.throws(() => generateJob({ request, outDir: out, force: true, recording: path.join(out, "missing.mov") }), /収録ファイルがありません/);
  fs.rmSync(out, { recursive: true, force: true });
});

test("the design system: every component is documented and draws from the tokens", () => {
  const design = path.join(repoRoot, "job-template/design");
  const tokens = JSON.parse(fs.readFileSync(path.join(design, "tokens.json"), "utf8"));
  assert.deepEqual(tokens.type.scale.map((step) => step.name), ["display", "headline", "title", "telop", "label", "caption", "note"]);
  for (const entry of [...tokens.color, ...tokens.type.scale, ...tokens.space, ...tokens.radius, ...tokens.stroke, ...tokens.motion.tokens]) {
    assert.ok(entry.usage && entry.usage.length > 4, `${entry.name} needs a usage`);
  }
  const rules = fs.readFileSync(path.join(design, "DESIGN.md"), "utf8");
  const kit = path.join(repoRoot, "job-template/kit");
  for (const name of JSON.parse(fs.readFileSync(path.join(kit, "manifest.json"), "utf8")).components) {
    assert.ok(fs.existsSync(path.join(design, "components", `${name}.md`)), `${name} has no design/components page`);
    assert.ok(rules.includes(`\`${name}\``), `${name} is not in DESIGN.md`);
    const source = fs.readFileSync(path.join(kit, `${name}.tsx`), "utf8");
    // Sizes, weights and colours come from the tokens, never from a value written in a component.
    assert.equal(/fontSize: \d|fontWeight: \d/.test(source), false, `${name} sets type outside the scale`);
    assert.equal(/#[0-9a-fA-F]{6}\b/.test(source), false, `${name} writes a colour of its own`);
    assert.equal(/boxShadow|textShadow|linear-gradient|border: /.test(source), false, `${name} uses a shadow, a gradient or an outline`);
  }
  // The channel template gives a value to every colour role, and a font to the scale.
  const style = JSON.parse(fs.readFileSync(path.join(repoRoot, "channel-template/style.json"), "utf8"));
  for (const role of tokens.color) assert.ok(/^#[0-9A-Fa-f]{6}$/.test(style.colors[role.name]), role.name);
  assert.ok(style.fonts.text.family);
});
