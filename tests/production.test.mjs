import { test } from "node:test";
import assert from "node:assert/strict";
import { buildJobFiles } from "../src/core/job.mjs";
import { normalizeRequest } from "../src/core/request.mjs";
import { templateSources } from "../src/host/generate.mjs";
import { titleLines } from "../job-template/scripts/thumbnail.mjs";
import { voiceFilters } from "../job-template/scripts/voice.mjs";

test("each generated job includes voice comparison and the full-title face cover", () => {
  const request = normalizeRequest({ title: "散歩", slug: "walk" }).value;
  const job = buildJobFiles({ request, ...templateSources() });
  for (const key of ["scripts/voice.mjs", "scripts/thumbnail.mjs", "cover/index.tsx"]) assert.ok(job.has(key), key);
  const agents = job.get("AGENTS.md").toString();
  assert.match(agents, /サムネイルは公開タイトルと一字一句同じにし、顔全体を隠す/);
  assert.match(agents, /声のこもりを取り/);
  assert.match(agents, /voice-comparison\.wav/);
  assert.match(agents, /npm run thumbnail -- --check/);
  assert.doesNotMatch(job.get("scripts/publish-kit.mjs").toString(), /顔の横に置く|繰り返さない/);
  assert.match(JSON.parse(job.get("package.json")).scripts.thumbnail, /render\.mjs thumbnail/);
});

test("line breaking preserves every grapheme, space and punctuation mark", () => {
  for (const text of ["あ", "散歩 する？", "今日の散歩は、ここまで。", "☀️散歩", "123  456"]) {
    assert.equal(titleLines(text).join(""), text);
  }
  assert.deepEqual(titleLines("☀️散歩", 1), ["☀️", "散歩"]);
  for (const invalid of ["", "  ", "あ\nい"]) assert.throws(() => titleLines(invalid));
  for (const invalid of ["0", "2", "x"]) assert.throws(() => titleLines("散歩", invalid));
});

test("voice EQ is bounded, optional and separate from conservative noise reduction", () => {
  assert.equal(voiceFilters("off", -40), "aresample=48000");
  const dark = voiceFilters("light", -30);
  const bright = voiceFilters("light", -6);
  assert.notEqual(dark, bright);
  assert.equal(dark, voiceFilters("light", -60));
  assert.doesNotMatch(dark, /afftdn/);
  assert.match(dark, /deesser=.*acompressor=.*alimiter=/);
  assert.match(voiceFilters("denoise", -18), /afftdn=nr=4:nf=-60/);
});
