// npm run studio
// npm run preview [-- --from=<秒> --to=<秒>]     half size, fast -> output/preview.mp4
// npm run still -- --at=<完成動画の秒> | --src=<素材の秒> | --frame=<N>  [--full]
// npm run build                                   full size -> output/final.mp4
//
// build also brings the audio to -14 LUFS (YouTube's reference level) and
// writes reports/final.json, which `npm run validate -- --final` reads.
//
// Set NAMAKE_BROWSER to a Chrome / chrome-headless-shell executable to stop
// Remotion from downloading its own.

import fs from "node:fs";
import { makeThumbnail } from "./thumbnail.mjs";
import path from "node:path";
import { createRequire } from "node:module";
import { runChecks } from "../lib/checks.mjs";
import { buildTimeline, toOutFrame } from "../lib/timeline.mjs";
import {
  exists, fail, ffprobe, fingerprint, measureLoudness, overlayComponents, parseArgs, prepare, readJson,
  readText, rel, root, run, runInherit, writeJson,
} from "./lib.mjs";

const require = createRequire(import.meta.url);
const ENTRY = "src/index.ts";
const COMPOSITION = "Main";
const TARGET_LUFS = -14;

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

async function preview(flags) {
  const tl = timeline();
  const args = ["render", ENTRY, COMPOSITION, "output/preview.mp4", "--scale=0.5", "--crf=30", "--overwrite"];
  if (flags.from !== undefined || flags.to !== undefined) {
    const from = Math.max(0, Math.round(Number(flags.from ?? 0) * tl.fps));
    const to = Math.min(tl.totalFrames - 1, Math.round(Number(flags.to ?? tl.totalFrames / tl.fps) * tl.fps));
    if (!(to > from)) throw new Error("--from と --to は完成動画の秒で、from < to にしてください。");
    args.push(`--frames=${from}-${to}`);
  }
  const code = await remotion(args);
  if (code !== 0) throw new Error("プレビューのレンダーに失敗しました。");
  console.error("\noutput/preview.mp4 を書き出しました。音と一緒に通しで見て確かめてください。");
}

async function still(flags) {
  const tl = timeline();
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
    script: readText("plan/script.md"),
    components: overlayComponents(),
    exists,
  });
  if (checks.verdict !== "pass") {
    throw new Error("編集計画の検査が不合格です。npm run validate で内容を確かめて直してから build してください。");
  }
  const stamp = fingerprint();
  const rendered = "output/render.mp4";
  const code = await remotion(["render", ENTRY, COMPOSITION, rendered, "--crf=18", "--overwrite"]);
  if (code !== 0) throw new Error("完成版のレンダーに失敗しました。");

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
  };
  writeJson("reports/final.json", report);
  console.log(JSON.stringify(report, null, 2));
  console.error("\noutput/final.mp4 を書き出しました。本人が通しで見てから、npm run validate -- --final で確かめます。");
}

async function main() {
  const mode = process.argv[2];
  const { flags } = parseArgs(process.argv.slice(3));
  prepare();
  if (mode === "studio") process.exitCode = await remotion(["studio", ENTRY]);
  else if (mode === "preview") await preview(flags);
  else if (mode === "still") await still(flags);
  else if (mode === "thumbnail") await makeThumbnail(flags, remotion);
  else if (mode === "build") await build();
  else throw new Error("studio・preview・still・thumbnail・build のどれかを指定してください。");
}

main().catch(fail);
