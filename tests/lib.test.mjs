import assert from "node:assert/strict";
import { test } from "node:test";
import { captionMaxUnits, parseEmphasis, visualUnits, wrapCaption } from "../job-template/lib/captions.mjs";
import { runChecks } from "../job-template/lib/checks.mjs";
import {
  buildTimeline, formatTimestamp, mapRange, resolveCaptions, resolveChapters, resolveOverlays, toOutFrame,
} from "../job-template/lib/timeline.mjs";
import {
  inspectCuts, keepFromLevels, levelsFromSamples, matchLevels, profileLevels, restFor, soundRegions,
} from "../job-template/lib/levels.mjs";
import { joinAudio } from "../job-template/scripts/audio.mjs";
import { captionsFromTranscript, splitForCaptions } from "../job-template/scripts/draft-edit.mjs";
import { normalizeTranscript, parseSubtitles } from "../job-template/scripts/transcribe.mjs";

const source = { ingested: true, duration: 60, sync: { offset: 0, worst_offset: 0, correlation: 1 } };
// Loudness every 10 ms: speech (-25 dB) inside the given ranges, room (-60 dB) elsewhere.
const levelsWith = (ranges, seconds = 60) => ({
  hop: 0.01,
  db: Array.from({ length: seconds * 100 }, (_, i) => (ranges.some(([from, to]) => i / 100 >= from && i / 100 < to) ? -25 : -60)),
});
const levels = levelsWith([[2.3, 9.6], [20.3, 29.6]]);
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
  runChecks({ project, style, source, levels, edit: { ...edit(), ...overrides }, components: ["Quadrant", "BigTelop"], exists: () => true, ...extra });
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
  const final = { fingerprint: "f", duration: 18, width: 1920, height: 1080, has_audio: true, loudness: { integrated: -14.1, true_peak: -2 }, audio_match: { offset: 0, worst_offset: 0.01, correlation: 0.97 } };
  const run = (extra, overrides = {}) => failed(check({ chapters: [], ...overrides }, { stage: "final", fingerprint: "f", final, review: "- 本人の通し視聴: 済", ...extra }));
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ review: "- 本人の通し視聴: 未" }), []);
  const unwatched = check({ chapters: [] }, { stage: "final", fingerprint: "f", final, review: "- 本人の通し視聴: 未" });
  assert.ok(unwatched.advisories.some((advice) => advice.id === "final.watched"));
  assert.deepEqual(run({ fingerprint: "changed" }), ["final.file"]);
  assert.deepEqual(run({ final: { ...final, loudness: { integrated: -30, true_peak: -12 } } }), ["final.audio"]);
  assert.deepEqual(run({ final: null }), ["final.file"]);
  // Sound that is late, drifts, or is not the plan's sound fails: this is what chops words.
  assert.deepEqual(run({ final: { ...final, audio_match: { offset: 0.19, worst_offset: 0.19, correlation: 0.97 } } }), ["final.sync"]);
  assert.deepEqual(run({ final: { ...final, audio_match: { offset: 0, worst_offset: 0.4, worst_at: 200, correlation: 0.9 } } }), ["final.sync"]);
  assert.deepEqual(run({ final: { ...final, audio_match: { offset: 0, worst_offset: 0, correlation: 0.3 } } }), ["final.sync"]);
  assert.deepEqual(run({ final: { ...final, audio_match: undefined } }), ["final.sync"]);
  assert.deepEqual(run({}, { chapters }), ["chapters"]);
});

test("draft: long pauses are shortened, not deleted; the word's end and the breath stay", () => {
  // Sound at 1-5, 5.6-10, 13-20 of 24 s: pauses of 0.6 s (stays) and 3 s (shortened).
  const recorded = levelsWith([[1, 5], [5.6, 10], [13, 20]], 24);
  const keep = keepFromLevels(recorded, 24);
  assert.equal(keep.length, 2);
  assert.ok(keep[0].start >= 0.6 && keep[0].start <= 0.75, "a short run-up before the first word");
  assert.ok(keep[0].end - 10 >= 0.3, "the end of the word keeps its tail");
  assert.ok(13 - keep[1].start >= 0.25, "the breath before the next word stays");
  const rest = keep[0].end - 10 + (13 - keep[1].start);
  assert.ok(rest >= 0.6 && rest <= 1.0, `the pause that remains is a natural one (${rest})`);
  assert.ok(keep[1].end >= 20.4 && keep[1].end <= 20.6);
  assert.equal(restFor(0.8), 0.8);
  assert.ok(restFor(10) <= 1.0);
});

test("sound is judged against the recording's own levels: quiet endings count", () => {
  // A word that decays to -45 dB in a room at -60 dB is still sound.
  const recorded = levelsWith([[1, 3]], 6);
  for (let i = 300; i < 340; i += 1) recorded.db[i] = -45;
  const profile = profileLevels(recorded);
  assert.ok(profile.threshold < -45 && profile.threshold > -60);
  assert.deepEqual(soundRegions(recorded, profile), [{ start: 1, end: 3.4 }]);
  assert.equal(profile.gated, false);
  const gated = levelsWith([[1, 3]], 6);
  gated.db = gated.db.map((value) => (value === -60 ? -120 : value));
  assert.equal(profileLevels(gated).gated, true);
});

test("a cut inside sound fails; a deliberate one can be allowed; an old ingest fails", () => {
  // The first range ends at 9.5 s while speech runs to 9.6 s.
  const keep = [{ start: 2, end: 9.5 }, { start: 20, end: 30 }];
  assert.deepEqual(failed(check({ keep })), ["keep.cuts"]);
  keep[0].allow_cut_in_sound = true;
  assert.deepEqual(failed(check({ keep })), []);
  assert.deepEqual(failed(check({}, { levels: null })), ["keep.cuts"]);
  assert.deepEqual(failed(check({}, { source: { ingested: true, duration: 60 } })), ["keep.cuts"]);
  const joints = inspectCuts(buildTimeline(edit(), source, 30), levels);
  assert.equal(joints.length, 1);
  assert.equal(joints[0].in_sound, null);
  assert.ok(Math.abs(joints[0].tail - 0.4) < 0.02 && Math.abs(joints[0].lead - 0.3) < 0.02);
  // Squeezing the pause to nothing is advice, not a failure.
  const tight = check({ keep: [{ start: 2, end: 9.7 }, { start: 20.2, end: 30 }] });
  assert.equal(tight.verdict, "pass");
  assert.ok(tight.advisories.some((advice) => advice.id === "keep.tight"));
});

test("two loudness curves: a shift in time is measured", () => {
  const expected = levelsWith([[1, 2], [3, 3.5], [6, 9], [12, 12.4], [15, 19]], 24);
  const late = { hop: 0.01, db: [...Array(19).fill(-60), ...expected.db].slice(0, expected.db.length) };
  assert.deepEqual(matchLevels(expected, expected).offset, 0);
  const match = matchLevels(expected, late);
  assert.equal(match.offset, 0.19);
  assert.ok(match.correlation > 0.95);
});

test("joined audio has the timeline's exact length and takes nothing from the cut", () => {
  const rate = 3000;
  const sourceSamples = new Float32Array(rate * 6);
  for (let i = 0; i < sourceSamples.length; i += 1) sourceSamples[i] = i / rate < 2 ? 0.25 : i / rate < 4 ? 0.9 : 0.5;
  const timeline = buildTimeline({ keep: [{ start: 0, end: 1.5 }, { start: 4.5, end: 6 }] }, { ingested: true, duration: 6 }, 30);
  const joined = joinAudio(sourceSamples, 1, rate, timeline, { crossfade: 0.03 });
  assert.equal(joined.length, rate * 3);
  assert.ok(Math.abs(joined[rate * 1] - 0.25) < 1e-6);
  assert.ok(Math.abs(joined[rate * 2] - 0.5) < 1e-6);
  assert.ok(joined.every((value) => value < 0.8), "nothing of the removed middle (0.9) is heard");
  assert.equal(joined[0], 0);
  const toned = joinAudio(new Float32Array(rate * 6), 1, rate, timeline, { roomTone: 0.001 });
  const rms = Math.sqrt(toned.reduce((sum, value) => sum + value * value, 0) / toned.length);
  assert.ok(rms > 0.0003 && rms < 0.003, `room tone is present and very quiet (${rms})`);
  assert.equal(levelsFromSamples(new Float32Array(300), rate).db[0], -120);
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
