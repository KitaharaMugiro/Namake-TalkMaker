import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildJobFiles } from "../src/core/job.mjs";
import { normalizeRequest } from "../src/core/request.mjs";
import { generateJob, loadRequest, repoRoot } from "../src/host/generate.mjs";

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
  const first = generateJob({ requestPath, outDir: out });
  for (const file of ["AGENTS.md", "project.json", "brief.md", "plan/script.md", "plan/edit.json", "channel/CHANNEL.md", "public/fonts/NotoSansJP-Variable.ttf", ".gitignore", "scripts/render.mjs", "kit/Quadrant.tsx"]) {
    assert.ok(fs.existsSync(path.join(first.job_dir, file)), file);
  }
  assert.throws(() => generateJob({ requestPath, outDir: out }), /すでにあります/);
  fs.writeFileSync(path.join(first.job_dir, "plan/edit.json"), '{"version":1,"keep":[{"start":0,"end":1}]}');
  fs.writeFileSync(path.join(first.job_dir, "AGENTS.md"), "old");
  const second = generateJob({ requestPath, outDir: out, force: true });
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
