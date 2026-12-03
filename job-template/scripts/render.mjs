// npm run studio
// npm run preview [-- --from=<秒> --to=<秒>]     half size, fast -> output/preview.mp4
// npm run still -- --at=<完成動画の秒> | --src=<素材の秒> | --frame=<N>  [--full]
// npm run build                                   full size -> output/final.mp4
//
// build also brings the audio to -14 LUFS (YouTube's reference level) and
// writes reports/final.json, which `npm run validate -- --final` reads.
//
// How a render is put together:
//   - The sound is public/cut-audio.wav, built from the plan with a short
//     crossfade at every joint (scripts/audio.mjs). The composition plays it
//     and mutes the video's own track.
//   - The picture is rendered in pieces of CHUNK_SECONDS, each in its own
//     process, and joined without re-encoding. A long talk rendered in one
//     process runs the browser out of memory.
//   - build then measures the finished file's sound against the plan's and
//     records the result; validate --final fails when they do not line up.
//
// Set NAMAKE_BROWSER to a Chrome / chrome-headless-shell executable to stop
// Remotion from downloading its own.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { runChecks } from "../lib/checks.mjs";
import { matchLevels } from "../lib/levels.mjs";
import { buildTimeline, toOutFrame } from "../lib/timeline.mjs";
import { buildCutAudio, measureLevels } from "./audio.mjs";
import {
  exists, fail, ffprobe, fingerprint, measureLoudness, overlayComponents, parseArgs, prepare, readJson,
  readText, rel, root, run, runInherit, writeJson,
} from "./lib.mjs";

const require = createRequire(import.meta.url);
const ENTRY = "src/index.ts";
const COMPOSITION = "Main";
const TARGET_LUFS = -14;
const CHUNK_SECONDS = 60;
// Decoded source frames kept in memory per render process.
const VIDEO_CACHE_BYTES = String(400 * 1024 * 1024);

function remotionBinary() {
  let packageFile;
  try {
    packageFile = require.resolve("@remotion/cli/package.json");
  } catch {
    throw new Error("ジョブの依存が入っていません。このフォルダで npm install を実行してください。");
  }
  const meta = JSON.parse(fs.readFileSync(packageFile, "utf8"));
  const bin = typeof meta.bin === "string" ? meta.bin : meta.bin.remotion;
  return path.resolve(path.dirname(packageFile), bin);
}

function remotion(args) {
  const extra = process.env.NAMAKE_BROWSER ? [`--browser-executable=${process.env.NAMAKE_BROWSER}`] : [];
  return runInherit(process.execPath, [remotionBinary(), ...args, ...extra], { cwd: root });
}

function timeline() {
  const project = readJson("project.json");
  return buildTimeline(readJson("plan/edit.json"), readJson("work/source.json"), project.video.fps);
}

/** The joined audio must exist (and match the plan) before anything is bundled. */
async function prepareAudio(tl) {
  const source = readJson("work/source.json");
  if (!source.ingested) return null;
  if (!exists("work/levels.json")) {
    throw new Error("work/levels.json がありません。npm run ingest をやり直してください（古い版で取り込んだジョブは、音と映像の時刻がそろっていないことがあります）。");
  }
  const result = await buildCutAudio(tl, readJson("project.json"));
  if (result.rebuilt) console.error(`音をつなぎ直しました（${tl.segments.length - 1}か所の継ぎ目${result.room_tone ? "、環境音あり" : ""}）。`);
  return result;
}

/**
 * Render frames [from, to] to `output`: picture in chunks, sound in one pass,
 * joined without re-encoding the picture.
 */
async function renderMovie(tl, output, { from = 0, to = tl.totalFrames - 1, scale = null, crf }) {
  const dir = rel("output", ".parts");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const step = Math.max(1, Math.round(CHUNK_SECONDS * tl.fps));
  const parts = [];
  for (let start = from; start <= to; start += step) {
    const end = Math.min(to, start + step - 1);
    const part = path.join(dir, `v${String(parts.length).padStart(3, "0")}.mp4`);
    console.error(`映像 ${parts.length + 1}/${Math.ceil((to - from + 1) / step)}（${(start / tl.fps).toFixed(0)}〜${((end + 1) / tl.fps).toFixed(0)}秒）`);
    const args = [
      "render", ENTRY, COMPOSITION, part, `--frames=${start}-${end}`, "--muted", `--crf=${crf}`,
      `--offthreadvideo-cache-size-in-bytes=${VIDEO_CACHE_BYTES}`, "--overwrite", "--log=error",
    ];
    if (scale) args.push(`--scale=${scale}`);
    if ((await remotion(args)) !== 0) throw new Error("映像のレンダーに失敗しました。");
    parts.push(part);
  }
  // The sound: without music it is the joined audio itself; with music the
  // composition mixes the two, so it is rendered.
  let sound = rel("public", "cut-audio.wav");
  let soundSeek = ["-ss", String(from / tl.fps), "-t", String((to - from + 1) / tl.fps)];
  if (readJson("plan/edit.json").bgm?.file || !exists("public/cut-audio.wav")) {
    sound = path.join(dir, "sound.wav");
    soundSeek = [];
    const soundArgs = [
      "render", ENTRY, COMPOSITION, sound, `--frames=${from}-${to}`, "--codec=wav",
      `--offthreadvideo-cache-size-in-bytes=${VIDEO_CACHE_BYTES}`, "--overwrite", "--log=error",
    ];
    if ((await remotion(soundArgs)) !== 0) throw new Error("音のレンダーに失敗しました。");
  }
  const list = path.join(dir, "list.txt");
  fs.writeFileSync(list, parts.map((part) => `file '${part.replaceAll("'", "'\\''")}'`).join("\n"));
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, ...soundSeek, "-i", sound,
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", rel(output),
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
}

async function preview(flags) {
  const tl = timeline();
  await prepareAudio(tl);
  let from = 0;
  let to = tl.totalFrames - 1;
  if (flags.from !== undefined || flags.to !== undefined) {
    from = Math.max(0, Math.round(Number(flags.from ?? 0) * tl.fps));
    to = Math.min(tl.totalFrames - 1, Math.round(Number(flags.to ?? tl.totalFrames / tl.fps) * tl.fps));
    if (!(to > from)) throw new Error("--from と --to は完成動画の秒で、from < to にしてください。");
  }
  await renderMovie(tl, "output/preview.mp4", { from, to, scale: 0.5, crf: 30 });
  console.error("\noutput/preview.mp4 を書き出しました。音と一緒に通しで見て確かめてください。");
}

async function still(flags) {
  const tl = timeline();
  await prepareAudio(tl);
  let frame;
  if (flags.frame !== undefined) frame = Number(flags.frame);
  else if (flags.at !== undefined) frame = Math.round(Number(flags.at) * tl.fps);
  else if (flags.src !== undefined) {
    frame = toOutFrame(tl, Number(flags.src));
    if (frame === null) throw new Error(`素材の${flags.src}秒はカットされた区間です。`);
  } else throw new Error("--at=<完成動画の秒>・--src=<素材の秒>・--frame=<N> のどれかを指定してください。");
  if (!Number.isInteger(frame) || frame < 0 || frame >= tl.totalFrames) {
    throw new Error(`フレーム ${frame} は範囲外です（0〜${tl.totalFrames - 1}）。`);
  }
  const output = `output/stills/f${String(frame).padStart(6, "0")}.png`;
  const args = ["still", ENTRY, COMPOSITION, output, `--frame=${frame}`, "--overwrite"];
  if (!flags.full) args.push("--scale=0.5");
  const code = await remotion(args);
  if (code !== 0) throw new Error("静止画のレンダーに失敗しました。");
  console.log(output);
}

async function build() {
  const project = readJson("project.json");
  const source = readJson("work/source.json");
  if (!source.ingested) throw new Error("収録素材がまだ取り込まれていません。完成版は収録のあとに作ります（図解だけ確かめるなら npm run preview）。");
  const checks = runChecks({
    stage: "plan",
    project,
    style: readJson("channel/style.json", {}),
    edit: readJson("plan/edit.json"),
    source,
    transcript: readJson("work/transcript.json", null),
    silences: readJson("work/silences.json", null),
    levels: readJson("work/levels.json", null),
    script: readText("plan/script.md"),
    components: overlayComponents(),
    exists,
  });
  if (checks.verdict !== "pass") {
    throw new Error("編集計画の検査が不合格です。npm run validate で内容を確かめて直してから build してください。");
  }
  const stamp = fingerprint();
  const rendered = "output/render.mp4";
  const tl = timeline();
  await prepareAudio(tl);
  await renderMovie(tl, rendered, { crf: 18 });

  console.error("音量をそろえています（-14 LUFS）…");
  const measured = await measureLoudness(rel(rendered));
  const final = rel("output", "final.mp4");
  if (measured.integrated === null) {
    throw new Error("レンダーした動画の音が無音です。収録素材に声が入っているか確かめてください。");
  }
  const filter =
    `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11:measured_I=${measured.integrated}:measured_TP=${measured.true_peak}` +
    `:measured_LRA=${measured.range}:measured_thresh=${measured.threshold}:offset=${measured.offset}:linear=true`;
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-i", rel(rendered),
    "-c:v", "copy", "-af", filter, "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart", final,
  ]);
  fs.rmSync(rel(rendered), { force: true });

  const probe = await ffprobe(final);
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  const report = {
    file: "output/final.mp4",
    built_at: new Date().toISOString(),
    fingerprint: stamp,
    duration: Math.round(Number(probe.format.duration) * 100) / 100,
    width: video.width,
    height: video.height,
    has_audio: probe.streams.some((stream) => stream.codec_type === "audio"),
    loudness: await measureLoudness(final),
    loudness_before: measured,
    // The finished sound against the plan's joined audio: where it sits in
    // time and how alike it is. validate --final reads this.
    audio_match: matchLevels(await measureLevels(rel("public", "cut-audio.wav")), await measureLevels(final)),
  };
  writeJson("reports/final.json", report);
  console.log(JSON.stringify(report, null, 2));
  console.error("\noutput/final.mp4 を書き出しました。本人が通しで見てから、npm run validate -- --final で確かめます。");
}

async function main() {
  const mode = process.argv[2];
  const { flags } = parseArgs(process.argv.slice(3));
  prepare();
  if (mode === "studio") {
    await prepareAudio(timeline());
    process.exitCode = await remotion(["studio", ENTRY]);
  }
  else if (mode === "preview") await preview(flags);
  else if (mode === "still") await still(flags);
  else if (mode === "build") await build();
  else throw new Error("studio・preview・still・build のどれかを指定してください。");
}

main().catch(fail);
