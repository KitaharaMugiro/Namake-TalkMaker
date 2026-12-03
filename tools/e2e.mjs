// node tools/e2e.mjs [--keep] [--no-render]
//
// Runs one job from start to finish with a synthetic recording (a test
// pattern with bursts of tone standing in for speech):
//   generate (with --recording) -> npm install -> ingest -> import transcript -> draft
//   -> add overlays and chapters -> validate -> preview -> stills -> build
//   -> validate --final
//
// Development only. Needs ffmpeg and network access for npm install.
// Set NAMAKE_BROWSER when Remotion cannot download its own browser.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const work = path.join(repo, ".e2e");
const job = path.join(work, "e2e-talk");
const flags = new Set(process.argv.slice(2));

function sh(command, args, cwd = job, { allowFail = false } = {}) {
  console.error(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0 && !allowFail) throw new Error(`${command} ${args.join(" ")} failed (${result.status})`);
  return result.status;
}
const npm = (...args) => sh("npm", ["run", "-s", ...args]);
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(job, file), "utf8"));
const writeJson = (file, value) => fs.writeFileSync(path.join(job, file), `${JSON.stringify(value, null, 2)}\n`);

if (!flags.has("--keep")) fs.rmSync(job, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });

const request = {
  title: "通し確認用の動画",
  slug: "e2e-talk",
  theme: "ハーネスの通し確認",
  stories: ["雨の日に休んだら、次の日も行けた"],
  script: "# 台本\n\n散歩は続けようと思わないほうが続きます。",
  length_target_min: 1,
};
fs.writeFileSync(path.join(work, "request.json"), JSON.stringify(request, null, 2));

// The recording lives outside the job; the job only gets its path.
// 24 s at 29.97 fps and 1280x720: ingest has to change the size and the rate.
// The audio track starts 0.25 s after the video, as phone and webcam
// recordings often do: ingest has to put both on one clock, or every cut
// lands a quarter of a second early.
const take = path.join(work, "take1.mp4");
const tone = path.join(work, "tone.m4a");
sh("ffmpeg", [
  "-hide_banner", "-loglevel", "error", "-y",
  "-f", "lavfi", "-i", "sine=frequency=220:duration=23.75",
  "-af", "volume=0.25,volume=enable='between(t,0,0.6)+between(t,6,8.5)+between(t,15,17)+between(t,23.4,24)':volume=0",
  "-c:a", "aac", tone,
], work);
sh("ffmpeg", [
  "-hide_banner", "-loglevel", "error", "-y",
  "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30000/1001:duration=24",
  "-itsoffset", "0.25", "-i", tone,
  "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "copy",
  take,
], work);
sh("node", [path.join(repo, "src/cli/main.mjs"), "generate", path.join(work, "request.json"), `--out=${work}`, `--recording=${take}`, "--force", "--human"], repo);
if (!fs.existsSync(path.join(job, "node_modules"))) sh("npm", ["install", "--no-audit", "--no-fund"]);

npm("ingest");
{
  const ingested = readJson("work/source.json");
  if (Math.abs(ingested.sync.recording_audio_start - 0.25) > 0.03) throw new Error(`ingest did not see the late audio track (${ingested.sync.recording_audio_start})`);
  if (Math.abs(ingested.sync.offset) > 0.02) throw new Error(`ingested audio is off the recording's clock by ${ingested.sync.offset}s`);
  // The tone comes back on at 8.5 s of the audio track = 8.75 s of the video.
  const { hop, db } = readJson("work/levels.json");
  const onset = db.findIndex((value, index) => index * hop > 7 && value > -40) * hop;
  if (Math.abs(onset - 8.75) > 0.03) throw new Error(`levels are not on the video clock: the tone returns at ${onset}s, expected 8.75s`);
}
writeJson("work/whisper-fixture.json", {
  segments: [
    { start: 0.7, end: 5.9, text: "散歩は続けようと思わないほうが、結果として長く続きます。三か月やってみて分かったことを、今日は順番に話します。" },
    { start: 8.6, end: 14.9, text: "最初の一週間は毎朝歩きました。雨の日に一度休んだら、そこで終わると思っていました。" },
    { start: 17.1, end: 23.3, text: "でも次の日、何もなかったように歩けました。続けるより、戻ってくる。" },
  ],
});
npm("transcribe", "--", "--import=work/whisper-fixture.json");
npm("draft", "--", "--force");

const edit = readJson("plan/edit.json");
edit.captions[0].text = edit.captions[0].text.replace("思わないほうが", "*思わないほうが*");
edit.overlays = [
  { id: "quadrant", component: "Quadrant", layout: "side", start: 1.5, end: 5.5, props: {
    title: "どう続けるか", x: ["一人でやる", "誰かとやる"], y: ["毎日", "気が向いたら"],
    items: [
      { label: "日課の人", sub: "毎朝ひとりで", x: -0.55, y: -0.55 },
      { label: "部活", sub: "決まった曜日に", x: 0.55, y: -0.7 },
      { label: "朝ラン", sub: "仲間と毎朝", x: 0.55, y: -0.25 },
      { label: "誘われたら", sub: "友達次第", x: 0.55, y: 0.55 },
      { label: "自分", x: -0.55, y: 0.55, me: true },
    ] } },
  { id: "strike", component: "StrikeList", layout: "full", start: 9, end: 14.5, props: {
    title: "やめたものを*消していく*", items: ["ジョギング", "筋トレ", "早起き", "散歩"], keep: "散歩" } },
  { id: "telop", component: "BigTelop", layout: "over", captions: "hide", start: 20.5, end: 23.2, props: { text: "続けるより、\n*戻ってくる*" } },
];
edit.chapters = [
  { at: edit.keep[0].start, title: "三日坊主だった話" },
  { at: 8.6, title: "雨の日に休んだ" },
  { at: 17.1, title: "戻ってくればいい" },
];
writeJson("plan/edit.json", edit);

npm("validate");
npm("cuts");
npm("status");
npm("typecheck");
if (!flags.has("--no-render")) {
  npm("preview");
  for (const at of ["0.5", "3.5", "9", "11.2", "17.5"]) npm("still", "--", `--at=${at}`);
  npm("build");
  const review = path.join(job, "reports", "review.md");
  fs.writeFileSync(review, fs.readFileSync(review, "utf8").replace("本人の通し視聴: 未", "本人の通し視聴: 済"));
  // Chapters closer than 10 s also fail it; this fixture is too short for three.
  const withChapters = sh("npm", ["run", "-s", "validate", "--", "--final"], job, { allowFail: true });
  if (withChapters === 0) throw new Error("validate --final passed although the chapters are too close");
  edit.chapters = [];
  writeJson("plan/edit.json", edit);
  const stale = sh("npm", ["run", "-s", "validate", "--", "--final"], job, { allowFail: true });
  if (stale === 0) throw new Error("validate --final passed although the plan changed after the build");
  npm("build");
  npm("validate", "--", "--final");
  {
    // The finished sound is the plan's sound, at the plan's time.
    const match = readJson("reports/final.json").audio_match;
    if (Math.abs(match.offset) > 0.02 || match.correlation < 0.9) throw new Error(`final audio does not match the plan: ${JSON.stringify(match)}`);
  }
  // Whether the person watched it is advice, not a gate: it passes, and says so.
  fs.writeFileSync(review, fs.readFileSync(review, "utf8").replace("本人の通し視聴: 済", "本人の通し視聴: 未"));
  const unwatched = spawnSync("node", ["scripts/validate.mjs", "--final", "--json"], { cwd: job, encoding: "utf8" });
  if (unwatched.status !== 0) throw new Error("validate --final failed only because the person has not watched it");
  if (!unwatched.stdout.includes("final.watched")) throw new Error("validate --final did not mention that the person has not watched it");
  npm("publish-kit");
}
console.error("\ne2e: ok");
