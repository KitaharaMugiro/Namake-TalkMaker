import assert from "node:assert/strict";
import { test } from "node:test";
import { captionMaxUnits, parseEmphasis, visualUnits, wrapCaption } from "../job-template/lib/captions.mjs";
import { runChecks } from "../job-template/lib/checks.mjs";
import {
  buildTimeline, formatTimestamp, mapRange, resolveCaptions, resolveChapters, resolveOverlays, toOutFrame,
} from "../job-template/lib/timeline.mjs";
import { captionsFromTranscript, keepFromSilences, splitForCaptions } from "../job-template/scripts/draft-edit.mjs";
import { normalizeTranscript, parseSubtitles } from "../job-template/scripts/transcribe.mjs";

const source = { ingested: true, duration: 60 };
const project = { video: { width: 1920, height: 1080, fps: 30 }, length_target_min: 1 };
const style = { caption: { font_size: 60, max_lines: 2, width: 0.8 } };
const edit = () => ({
  keep: [{ start: 2, end: 10 }, { start: 20, end: 30 }],
  captions: [
    { start: 2.5, end: 5, text: "続けようと思わない" },
    { start: 12, end: 14, text: "ここは切られる" },
    { start: 9, end: 21, text: "カットをまたぐ字幕" },
  ],
  overlays: [{ id: "q", component: "Quadrant", layout: "side", start: 22, end: 28, props: {} }],
  chapters: [{ at: 2, title: "はじめ" }, { at: 20, title: "次" }],
});
const check = (overrides = {}, extra = {}) =>
  runChecks({ project, style, source, edit: { ...edit(), ...overrides }, components: ["Quadrant", "BigTelop"], exists: () => true, ...extra });
const failed = (report) => report.gates.filter((gate) => !gate.ok).map((gate) => gate.id);

test("source times map to output frames through the cuts", () => {
  const timeline = buildTimeline(edit(), source, 30);
  assert.equal(timeline.totalFrames, 18 * 30);
  assert.equal(toOutFrame(timeline, 2), 0);
  assert.equal(toOutFrame(timeline, 15), null);
  assert.equal(toOutFrame(timeline, 20), 240);
  assert.deepEqual(mapRange(timeline, 9, 21), [{ from: 210, to: 270 }]);
});

test("captions inside a cut disappear; captions across a cut stay whole", () => {
  const timeline = buildTimeline(edit(), source, 30);
  const captions = resolveCaptions(timeline, edit());
  assert.equal(captions.length, 2);
  assert.deepEqual(captions.map((caption) => caption.text), ["続けようと思わない", "カットをまたぐ字幕"]);
  assert.deepEqual(resolveOverlays(timeline, edit())[0], { index: 0, id: "q", component: "Quadrant", layout: "side", captions: "show", props: {}, from: 300, to: 480 });
  assert.deepEqual(resolveChapters(timeline, edit()).map((chapter) => chapter.seconds), [0, 8]);
});

test("without a recording the timeline is virtual and still holds the overlays", () => {
  const timeline = buildTimeline(edit(), { ingested: false }, 30);
  assert.equal(timeline.virtual, true);
  assert.equal(toOutFrame(timeline, 22), 660);
});

test("timestamps read the way YouTube expects", () => {
  assert.equal(formatTimestamp(0), "0:00");
  assert.equal(formatTimestamp(83.9), "1:23");
  assert.equal(formatTimestamp(3723), "1:02:03");
});

test("emphasis markers survive wrapping", () => {
  assert.deepEqual(parseEmphasis("続けるより、*戻ってくる*"), [{ text: "続けるより、", em: false }, { text: "戻ってくる", em: true }]);
  assert.equal(visualUnits("AIに"), 2.1);
  const lines = wrapCaption("散歩は続けようと思わないほうが、*結果として長く続きます*。三か月やってみて分かった", 24);
  assert.equal(lines.length, 2);
  assert.ok(lines.flat().some((run) => run.em && run.text.includes("続きます")));
  assert.equal(lines.flat().map((run) => run.text).join(""), "散歩は続けようと思わないほうが、結果として長く続きます。三か月やってみて分かった");
  assert.equal(wrapCaption("一行目\n二行目", 24).length, 2);
  assert.equal(captionMaxUnits(project.video, style), 25);
});

test("a clean plan passes", () => {
  const report = check();
  assert.equal(report.verdict, "pass", JSON.stringify(failed(report)));
  assert.equal(report.duration_sec, 18);
});

test("gates catch what harms the viewer", () => {
  assert.deepEqual(failed(check({ keep: [{ start: 2, end: 10 }, { start: 8, end: 30 }], captions: [] })), ["keep.ranges"]);
  assert.deepEqual(failed(check({ captions: [{ start: 2, end: 4, text: "あ" }, { start: 3, end: 5, text: "い" }] })), ["captions.overlap"]);
  assert.deepEqual(failed(check({ captions: [{ start: 2, end: 9, text: "あ".repeat(80) }] })), ["captions.lines"]);
  assert.deepEqual(failed(check({ captions: [{ start: 2, end: 2.2, text: "一瞬だけ出る字幕" }] })), ["captions.speed"]);
  assert.deepEqual(failed(check({ overlays: [{ id: "x", component: "Nope", start: 3, end: 6 }] })), ["overlays"]);
  assert.deepEqual(failed(check({ overlays: [{ id: "x", component: "BigTelop", start: 12, end: 22 }] })), ["overlays"]);
  assert.deepEqual(failed(check({ bgm: { file: "bgm/a.mp3", license: {} } })), ["bgm.license"]);
  assert.deepEqual(failed(check({ keep: "all" })), ["edit.shape"]);
});

test("two diagrams cannot own the screen at once", () => {
  const overlays = [
    { id: "a", component: "Quadrant", layout: "side", start: 3, end: 8 },
    { id: "b", component: "Quadrant", layout: "full", start: 6, end: 9 },
  ];
  assert.deepEqual(failed(check({ overlays })), ["overlays"]);
  overlays[1].layout = "over";
  assert.deepEqual(failed(check({ overlays })), []);
});

test("taste is advice, never a gate", () => {
  const report = check({ overlays: [] }, { silences: [{ start: 4, end: 7 }], script: "（ここに一言）" });
  assert.equal(report.verdict, "pass");
  const ids = report.advisories.map((advice) => advice.id);
  assert.ok(ids.includes("keep.quiet"));
  assert.ok(ids.includes("script.placeholder"));
  assert.ok(ids.includes("chapters"));
});

test("the final check needs a matching file and sane audio; the person's viewing is advice", () => {
  const chapters = [{ at: 2, title: "一" }, { at: 20, title: "二" }, { at: 29.9, title: "三" }];
  const final = { fingerprint: "f", duration: 18, width: 1920, height: 1080, has_audio: true, loudness: { integrated: -14.1, true_peak: -2 } };
  const run = (extra, overrides = {}) => failed(check({ chapters: [], ...overrides }, { stage: "final", fingerprint: "f", final, review: "- 本人の通し視聴: 済", ...extra }));
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ review: "- 本人の通し視聴: 未" }), []);
  const unwatched = check({ chapters: [] }, { stage: "final", fingerprint: "f", final, review: "- 本人の通し視聴: 未" });
  assert.ok(unwatched.advisories.some((advice) => advice.id === "final.watched"));
  assert.deepEqual(run({ fingerprint: "changed" }), ["final.file"]);
  assert.deepEqual(run({ final: { ...final, loudness: { integrated: -30, true_peak: -12 } } }), ["final.audio"]);
  assert.deepEqual(run({ final: null }), ["final.file"]);
  assert.deepEqual(run({}, { chapters }), ["chapters"]);
});

test("draft: long silences are removed, short ones stay", () => {
  const keep = keepFromSilences([{ start: 0, end: 0.6 }, { start: 5, end: 5.4 }, { start: 10, end: 13 }, { start: 23, end: 24 }], 24);
  assert.deepEqual(keep, [{ start: 0.45, end: 10.15 }, { start: 12.85, end: 23.15 }]);
});

test("draft: transcript text becomes captions that fit and do not overlap", () => {
  const text = "散歩は続けようと思わないほうが、結果として長く続きます。三か月やってみて分かったことを、今日は順番に話します。";
  assert.ok(splitForCaptions(text, 25).every((piece) => visualUnits(piece) <= 37.5));
  const captions = captionsFromTranscript({ segments: [{ start: 1, end: 9, text }] }, 25);
  assert.ok(captions.length >= 2);
  captions.forEach((caption, index) => {
    assert.ok(caption.end > caption.start);
    assert.ok(!/[、。]$/.test(caption.text));
    if (index > 0) assert.ok(caption.start >= captions[index - 1].end);
  });
  assert.equal(failed(check({ captions, keep: [{ start: 0, end: 30 }] })).length, 0);
});

test("transcripts from whisper, whisper.cpp and SRT normalise to the same shape", () => {
  assert.deepEqual(normalizeTranscript({ segments: [{ start: 0, end: 1.2345, text: " こんにちは ", words: [{ word: "こん", start: 0, end: 0.5 }] }] }), [
    { start: 0, end: 1.235, text: "こんにちは", words: [{ start: 0, end: 0.5, text: "こん" }] },
  ]);
  assert.deepEqual(normalizeTranscript({ transcription: [{ offsets: { from: 500, to: 2500 }, text: " はい" }] }), [{ start: 0.5, end: 2.5, text: "はい" }]);
  assert.deepEqual(parseSubtitles("1\n00:00:01,500 --> 00:00:03,000\n続けるより\n\n2\n00:01:00,000 --> 00:01:02,250\n戻ってくる\n"), [
    { start: 1.5, end: 3, text: "続けるより" },
    { start: 60, end: 62.25, text: "戻ってくる" },
  ]);
  assert.throws(() => normalizeTranscript({}), /読めません/);
});

test("review sparse comparisons and lists without blocking export", () => {
  const review = (component, props, start = 22) => check({
    overlays: [{ id: "example", component, layout: "full", start, end: start + 4, props }],
  }, { components: [component] });
  const bare = { left: { title: "直通", lines: [" "] }, right: { title: "各停" } };
  const result = review("Compare", bare);
  assert.equal(result.verdict, "pass");
  assert.match(result.advisories.find((a) => a.id === "picture.headings").message, /example/);
  const details = { left: { ...bare.left, lines: ["乗車20分"] }, right: { ...bare.right, lines: ["乗車25分"] } };
  assert.ok(!review("Compare", details).advisories.some((a) => a.id === "picture.headings"));
  const list = review("KeyPoints", { points: ["待ち時間", "乗車時間"] });
  assert.equal(list.verdict, "pass");
  assert.ok(list.advisories.some((a) => a.id === "picture.list"));
  assert.ok(!review("KeyPoints", {}, 12).advisories.some((a) => a.id === "picture.list"));
});
