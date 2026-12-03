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
//   work/levels.json    loudness every 10 ms (what every cut decision reads)
//   work/silences.json  the pauses, derived from the levels
//   work/source.json    what was measured
//
// Audio and video are put on ONE clock here (see scripts/audio.mjs): the
// audio track of a recording often starts later than its video, and times
// measured on an unaligned track make every cut land inside a word. The
// result is checked against the recording before anything else is written.
//
// The recording itself is never changed.

import fs from "node:fs";
import path from "node:path";
import { matchLevels, pausesFromRegions, profileLevels, soundRegions } from "../lib/levels.mjs";
import { ALIGN_FILTER, measureLevels } from "./audio.mjs";
import {
  MEDIA_EXTENSIONS, fail, ffprobe, measureLoudness, parseArgs, prepare, readJson, rel, root, run, writeJson,
} from "./lib.mjs";

const HDR_TRANSFERS = ["arib-std-b67", "smpte2084"];
const CLEANUP = {
  off: null,
  light: "highpass=f=70",
  denoise: "highpass=f=70,afftdn=nf=-25",
};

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
  if (!(cleanupName in CLEANUP)) throw new Error(`--cleanup は ${Object.keys(CLEANUP).join("・")} のどれかです。`);
  const audioFilters = [ALIGN_FILTER, CLEANUP[cleanupName], "aresample=48000"].filter(Boolean).join(",");

  const target = rel("public", "source.mp4");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  console.error("映像をそろえています（サイズ・フレームレート）…");
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-i", recording,
    "-map", "0:v:0", "-map", "0:a:0",
    "-vf", `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p`,
    "-af", audioFilters,
    "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-g", String(fps),
    "-c:a", "aac", "-b:a", "192k", "-ac", "2",
    "-movflags", "+faststart", target,
  ]);

  console.error("文字起こし用の音声を出し、音の大きさを測っています…");
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-i", target, "-vn",
    "-af", ALIGN_FILTER, "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", rel("work", "audio.wav"),
  ]);
  const levels = await measureLevels(target);
  const profile = profileLevels(levels);
  const silences = pausesFromRegions(soundRegions(levels, profile), levels.db.length * levels.hop)
    .filter((pause) => pause.end - pause.start >= 0.5);

  // Proof that the ingested audio sits where the recording's audio sits
  // against the picture. A recording that fails here would be cut mid-word.
  const reference = await measureLevels(recording);
  const match = matchLevels(reference, levels, { maxOffset: 1.0 });
  const audioStart = Number(audio.start_time ?? 0) - Number(video.start_time ?? 0);
  const sync = {
    recording_audio_start: Math.round(audioStart * 1000) / 1000,
    offset: match.offset,
    worst_offset: match.worst_offset,
    correlation: match.correlation,
  };
  if (Math.abs(match.offset) > 0.04 || Math.abs(match.worst_offset) > 0.06) {
    throw new Error(`取り込んだ音が、収録の音と時刻でずれています（全体 ${match.offset}秒、最大 ${match.worst_offset}秒・${match.worst_at}秒付近）。このまま編集すると言葉の途中で切れます。収録ファイルが壊れていないか（分割・結合して受け渡していないか）確かめてください。`);
  }
  writeJson("work/levels.json", levels);
  writeJson("work/silences.json", silences);

  const normalized = await ffprobe(target);
  const stream = normalized.streams.find((entry) => entry.codec_type === "video");
  const duration = Math.round(Number(normalized.format.duration) * 1000) / 1000;
  const loudness = await measureLoudness(target);
  if (profile.gated) {
    advisories.push(`間の部分が完全な無音になっている素材です（マイクの「声を分離」やノイズゲート。全体の${Math.round(profile.dead_fraction * 100)}%）。言葉の間が真っ暗に聞こえるので、仕上げでごく小さな環境音を敷きます（project.json の audio.room_tone を "off" にすると敷きません）。`);
  }
  if (Math.abs(audioStart) > 0.05) {
    advisories.push(`収録の音声は映像より${audioStart.toFixed(2)}秒${audioStart > 0 ? "遅れて" : "早く"}始まっています。取り込みでそろえました（そろえないと、すべてのカットが言葉に食い込みます）。`);
  }
  if (loudness.integrated !== null && loudness.integrated < -35) {
    advisories.push(`声がかなり小さく録れています（${loudness.integrated} LUFS）。仕上げで持ち上げますが、ノイズも一緒に上がります。マイクを口に近づけると改善します。`);
  }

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
    loudness,
    sync,
    sound: profile,
    silence_count: silences.length,
    advisories,
  };
  writeJson("work/source.json", source);

  console.log(JSON.stringify(source, null, 2));
  console.error(`\n取り込みました（${duration}秒）。次は npm run transcribe です。`);
  for (const note of advisories) console.error(`助言: ${note}`);
}

main().catch(fail);
