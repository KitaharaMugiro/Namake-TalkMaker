// npm run ingest -- <recording file>
//
// The recording is passed as a path and stays where it is (it is never copied
// or changed). Without a path, the one file in recording/ is used, or the path
// remembered in work/recording.json (namake generate --recording=...).
//
// Turns a recording into the files the rest of the job works on:
//   public/source.mp4   the recording at the project size and a constant
//                       frame rate (H.264 + AAC), so cuts land on exact frames
//   work/audio.wav      16 kHz mono, for transcription
//   work/silences.json  quiet stretches, as candidates for cuts
//   work/source.json    what was measured
//
// The recording itself is never changed.

import fs from "node:fs";
import path from "node:path";
import { compareVoice, voiceProfile } from "./voice.mjs";
import {
  MEDIA_EXTENSIONS, fail, ffprobe, measureLoudness, parseArgs, prepare, readJson, rel, root, run, writeJson,
} from "./lib.mjs";

const HDR_TRANSFERS = ["arib-std-b67", "smpte2084"];

function findRecording(positional) {
  if (positional[0]) {
    const file = path.resolve(process.cwd(), positional[0]);
    if (!fs.existsSync(file)) throw new Error(`${positional[0]} がありません。`);
    return file;
  }
  const remembered = readJson("work/recording.json", null);
  const dir = rel("recording");
  const candidates = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => MEDIA_EXTENSIONS.includes(path.extname(name).toLowerCase()))
    : [];
  if (candidates.length === 0 && remembered?.path) {
    if (!fs.existsSync(remembered.path)) throw new Error(`work/recording.json の収録ファイルが見つかりません: ${remembered.path}。npm run ingest -- <パス> で指定し直してください。`);
    return remembered.path;
  }
  if (candidates.length === 0) {
    throw new Error("収録ファイルのパスを指定してください: npm run ingest -- <収録ファイルのパス>（recording/ に置いた場合は指定不要）");
  }
  if (candidates.length > 1) {
    throw new Error(`recording/ に収録ファイルが複数あります（${candidates.join("、")}）。npm run ingest -- recording/<ファイル> で1つ選んでください。`);
  }
  return path.join(dir, candidates[0]);
}

function parseSilences(stderr) {
  const silences = [];
  let start = null;
  for (const line of stderr.split("\n")) {
    const begin = line.match(/silence_start: (-?[\d.]+)/);
    const finish = line.match(/silence_end: ([\d.]+)/);
    if (begin) start = Math.max(0, Number(begin[1]));
    if (finish && start !== null) {
      silences.push({ start: Math.round(start * 1000) / 1000, end: Math.round(Number(finish[1]) * 1000) / 1000 });
      start = null;
    }
  }
  return silences;
}

async function main() {
  const { flags, positional } = parseArgs();
  prepare();
  const project = readJson("project.json");
  const { width, height, fps } = project.video;
  const recording = findRecording(positional);
  const inside = path.relative(root, recording);
  const relativeRecording = inside.startsWith("..") || path.isAbsolute(inside) ? recording : inside.split(path.sep).join("/");
  console.error(`取り込み: ${relativeRecording}`);

  const probe = await ffprobe(recording);
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  const audio = probe.streams.find((stream) => stream.codec_type === "audio");
  if (!video) throw new Error("映像が入っていないファイルです。");
  if (!audio) throw new Error("音声が入っていないファイルです。マイクの設定を確かめて録り直してください。");

  const rotation = Math.abs(Number(video.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ?? 0));
  const portrait = rotation === 90 || rotation === 270 ? video.width > video.height : video.height > video.width;
  const advisories = [];
  if (HDR_TRANSFERS.includes(video.color_transfer)) {
    advisories.push("HDR で撮られた素材です。色が白っぽく見えることがあります。iPhone の「設定 > カメラ > ビデオ撮影 > HDRビデオ」をオフにして撮ると確実です。");
  }
  if (portrait) advisories.push("縦向きの素材です。横長の画面では左右に余白ができます。");
  if (Math.min(video.width, video.height) < 1080 && height >= 1080) {
    advisories.push(`素材の解像度が ${video.width}x${video.height} です。1080p より粗く見えます。iPhone を連係カメラにすると改善します。`);
  }

  const cleanupName = typeof flags.cleanup === "string" ? flags.cleanup : (project.audio?.cleanup ?? "light");
  const profile = await voiceProfile(recording, cleanupName);

  const target = rel("public", "source.mp4");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  console.error("映像をそろえています（サイズ・フレームレート）…");
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-i", recording,
    "-map", "0:v:0", "-map", "0:a:0",
    "-vf", `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p`,
    "-af", profile.filter,
    "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-g", String(fps),
    "-c:a", "aac", "-b:a", "192k", "-ac", "2",
    "-movflags", "+faststart", target,
  ]);

  console.error("文字起こし用の音声と無音区間を出しています…");
  const noise = typeof flags.noise === "string" ? flags.noise : "-35dB";
  const { stderr } = await run("ffmpeg", [
    "-hide_banner", "-nostats", "-y", "-i", target, "-vn",
    "-af", `silencedetect=noise=${noise}:d=0.5`,
    "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", rel("work", "audio.wav"),
  ]);
  const silences = parseSilences(stderr);
  writeJson("work/silences.json", silences);

  const normalized = await ffprobe(target);
  const stream = normalized.streams.find((entry) => entry.codec_type === "video");
  const duration = Math.round(Number(normalized.format.duration) * 1000) / 1000;
  const loudness = await measureLoudness(target);
  if (loudness.integrated !== null && loudness.integrated < -35) {
    advisories.push(`声がかなり小さく録れています（${loudness.integrated} LUFS）。仕上げで持ち上げますが、ノイズも一緒に上がります。マイクを口に近づけると改善します。`);
  }

  const lead = silences.find(s => s.start < 0.15);
  const start = Math.max(0, Math.min(duration - 7, (lead?.end ?? 0) - 0.15));
  const comparison = await compareVoice(recording, target, +start.toFixed(3));
  if (!comparison) advisories.push("比較区間の声を測れませんでした。発話がある箇所で原音と補正後の音を聴き比べてください。");
  const source = {
    ingested: true,
    recording: relativeRecording,
    file: "source.mp4",
    duration,
    fps,
    width: stream.width,
    height: stream.height,
    frames: Math.round(duration * fps),
    original: {
      width: video.width,
      height: video.height,
      codec: video.codec_name,
      frame_rate: video.avg_frame_rate,
      color_transfer: video.color_transfer ?? null,
      duration: Math.round(Number(probe.format.duration) * 1000) / 1000,
    },
    audio_cleanup: cleanupName,
    voice: { ...profile, comparison },
    loudness,
    silence_count: silences.length,
    advisories,
  };
  writeJson("work/source.json", source);

  console.log(JSON.stringify(source, null, 2));
  if (comparison) console.error("output/voice-comparison.wav で原音と取り込み後の声を順に聴き、こもりや語尾を確認してください。");
  console.error(`\n取り込みました（${duration}秒）。次は npm run transcribe です。`);
  for (const note of advisories) console.error(`助言: ${note}`);
}

main().catch(fail);
