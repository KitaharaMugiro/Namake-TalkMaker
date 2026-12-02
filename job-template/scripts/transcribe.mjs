// npm run transcribe [-- --engine=mlx|whisper|whisper.cpp] [--model=...]
// npm run transcribe -- --import=path/to/transcript.(json|srt|vtt)
//
// Writes work/transcript.json: { engine, segments: [{ start, end, text, words? }] }
// Times are seconds in the ingested recording.
//
// No transcription engine is installed by this job. The script uses the first
// one it finds, or imports a transcript made elsewhere (CapCut, Descript, …).

import fs from "node:fs";
import path from "node:path";
import {
  commandExists, fail, parseArgs, prepare, readJson, rel, runInherit, writeJson,
} from "./lib.mjs";

const ENGINES = {
  mlx: { command: "mlx_whisper", model: "mlx-community/whisper-large-v3-turbo" },
  whisper: { command: "whisper", model: "turbo" },
  "whisper.cpp": { command: "whisper-cli", model: null },
};

const round = (value) => Math.round(Number(value) * 1000) / 1000;

function clock(text) {
  const match = text.trim().match(/^(?:(\d+):)?(\d+):(\d+)[.,](\d+)$/);
  if (!match) throw new Error(`時刻を読めません: ${text}`);
  const [, hours = "0", minutes, seconds, fraction] = match;
  return round(Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction}`));
}

export function parseSubtitles(text) {
  const segments = [];
  const blocks = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((line) => line.trim() !== "");
    const index = lines.findIndex((line) => line.includes("-->"));
    if (index < 0) continue;
    const [from, to] = lines[index].split("-->");
    const body = lines.slice(index + 1).join("").replace(/<[^>]+>/g, "").trim();
    if (!body) continue;
    segments.push({ start: clock(from), end: clock(to.trim().split(/\s+/)[0]), text: body });
  }
  return segments;
}

export function normalizeTranscript(data) {
  // whisper.cpp: { transcription: [{ offsets: { from, to } (ms), text }] }
  if (Array.isArray(data?.transcription)) {
    return data.transcription
      .map((entry) => ({
        start: round(entry.offsets.from / 1000),
        end: round(entry.offsets.to / 1000),
        text: String(entry.text).trim(),
      }))
      .filter((segment) => segment.text !== "" && segment.end > segment.start);
  }
  // openai-whisper, mlx-whisper, and this job's own format: { segments: [...] }
  if (Array.isArray(data?.segments)) {
    return data.segments
      .map((entry) => {
        const segment = { start: round(entry.start), end: round(entry.end), text: String(entry.text).trim() };
        if (Array.isArray(entry.words) && entry.words.length > 0) {
          segment.words = entry.words
            .map((word) => ({ start: round(word.start), end: round(word.end), text: String(word.word ?? word.text ?? "").trim() }))
            .filter((word) => word.text !== "" && Number.isFinite(word.start) && Number.isFinite(word.end));
        }
        return segment;
      })
      .filter((segment) => segment.text !== "" && segment.end > segment.start);
  }
  throw new Error("文字起こしの形を読めません（segments か transcription の配列が必要です）。");
}

function importTranscript(file) {
  const absolute = path.resolve(process.cwd(), file);
  if (!fs.existsSync(absolute)) throw new Error(`${file} がありません。`);
  const text = fs.readFileSync(absolute, "utf8");
  const extension = path.extname(absolute).toLowerCase();
  const segments = extension === ".json" ? normalizeTranscript(JSON.parse(text)) : parseSubtitles(text);
  return { engine: `import:${path.basename(absolute)}`, segments };
}

async function runEngine(name, flags, project) {
  const engine = ENGINES[name];
  const audio = rel("work", "audio.wav");
  if (!fs.existsSync(audio)) throw new Error("work/audio.wav がありません。先に npm run ingest を実行してください。");
  const outDir = rel("work", "whisper");
  fs.mkdirSync(outDir, { recursive: true });
  const model = typeof flags.model === "string" ? flags.model : (project.transcribe?.model ?? engine.model);
  const glossary = (project.transcribe?.glossary ?? []).join("、");
  let args;
  if (name === "mlx") {
    args = [audio, "--model", model, "--language", "ja", "--output-format", "json", "--output-dir", outDir, "--word-timestamps", "True"];
    if (glossary) args.push("--initial-prompt", glossary);
  } else if (name === "whisper") {
    args = [audio, "--model", model, "--language", "ja", "--output_format", "json", "--output_dir", outDir, "--word_timestamps", "True"];
    if (glossary) args.push("--initial_prompt", glossary);
  } else {
    const modelFile = typeof flags.model === "string" ? flags.model : process.env.WHISPER_CPP_MODEL;
    if (!modelFile) throw new Error("whisper.cpp にはモデルのファイルが要ります。環境変数 WHISPER_CPP_MODEL か --model=<ggml のパス> で指定してください。");
    args = ["-m", modelFile, "-l", "ja", "-f", audio, "-oj", "-of", path.join(outDir, "audio")];
    if (glossary) args.push("--prompt", glossary);
  }
  console.error(`文字起こし中（${engine.command}）… 初回はモデルのダウンロードで時間がかかります。`);
  const code = await runInherit(engine.command, args);
  if (code !== 0) throw new Error(`${engine.command} が失敗しました（終了コード ${code}）。別の道具で作った字幕を --import=<ファイル> で取り込むこともできます。`);
  const output = path.join(outDir, "audio.json");
  if (!fs.existsSync(output)) throw new Error(`${engine.command} の出力（work/whisper/audio.json）が見つかりません。`);
  return { engine: `${name}:${model ?? "custom"}`, segments: normalizeTranscript(JSON.parse(fs.readFileSync(output, "utf8"))) };
}

async function main() {
  const { flags } = parseArgs();
  prepare();
  const project = readJson("project.json");
  let result;
  if (typeof flags.import === "string") {
    result = importTranscript(flags.import);
  } else {
    const wanted = typeof flags.engine === "string" ? flags.engine : null;
    if (wanted && !(wanted in ENGINES)) throw new Error(`--engine は ${Object.keys(ENGINES).join("・")} のどれかです。`);
    const name = wanted ?? Object.keys(ENGINES).find((key) => commandExists(ENGINES[key].command));
    if (!name) {
      throw new Error(
        "文字起こしの道具が見つかりません。Mac なら `pip install mlx-whisper`（Apple シリコン向け）が手軽です。" +
          "CapCut などで作った字幕（SRT）を npm run transcribe -- --import=<ファイル> で取り込むこともできます。",
      );
    }
    if (!commandExists(ENGINES[name].command)) throw new Error(`${ENGINES[name].command} が見つかりません。`);
    result = await runEngine(name, flags, project);
  }
  if (result.segments.length === 0) throw new Error("文字起こしが空でした。音声が入っているか確かめてください。");
  const transcript = { engine: result.engine, language: "ja", segments: result.segments.map((segment, id) => ({ id, ...segment })) };
  writeJson("work/transcript.json", transcript);
  const chars = transcript.segments.reduce((sum, segment) => sum + segment.text.length, 0);
  const hasWords = transcript.segments.some((segment) => segment.words);
  console.log(JSON.stringify({ engine: transcript.engine, segments: transcript.segments.length, characters: chars, word_timestamps: hasWords }, null, 2));
  console.error("\n文字起こしを work/transcript.json に保存しました。次は npm run draft（編集計画の下書き）です。");
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("transcribe.mjs")) {
  main().catch(fail);
}
