// npm run draft [-- --gap=1.0 --pad=0.15 --force]
//
// Writes a first plan/edit.json from the transcript and the silences:
//   keep      everything except silences longer than --gap seconds
//   captions  the transcript, split into pieces that fit the screen
//
// This is the floor, not the edit. It removes dead air and gets captions on
// screen so a preview exists within minutes of recording. Choosing which take
// to keep, fixing misheard words, and placing diagrams are the editor's work.

import fs from "node:fs";
import { loadDefaultJapaneseParser } from "budoux";
import { captionMaxUnits, visualUnits } from "../lib/captions.mjs";
import { fail, parseArgs, prepare, readJson, rel, writeJson } from "./lib.mjs";

const round = (value) => Math.round(value * 100) / 100;
const parser = loadDefaultJapaneseParser();

/** Ranges to keep: the recording minus its long silences. */
export function keepFromSilences(silences, duration, { gap = 1.0, pad = 0.15, minKeep = 0.3 } = {}) {
  const cuts = [];
  for (const silence of silences) {
    const leading = silence.start <= 0.05;
    const trailing = silence.end >= duration - 0.05;
    if (!leading && !trailing && silence.end - silence.start < gap) continue;
    const from = leading ? 0 : silence.start + pad;
    const to = trailing ? duration : silence.end - pad;
    if (to - from > 0.05) cuts.push({ from, to });
  }
  const keep = [];
  let cursor = 0;
  for (const cut of cuts.sort((a, b) => a.from - b.from)) {
    if (cut.from - cursor >= minKeep) keep.push({ start: round(cursor), end: round(cut.from) });
    cursor = Math.max(cursor, cut.to);
  }
  if (duration - cursor >= minKeep) keep.push({ start: round(cursor), end: round(duration) });
  return keep;
}

/** A time for every character boundary of a segment's text. */
function characterTimes(segment) {
  const chars = [...segment.text];
  const times = new Array(chars.length + 1);
  const words = segment.words ?? [];
  const wordText = words.map((word) => word.text).join("");
  if (words.length > 0 && [...wordText].length === chars.length) {
    let index = 0;
    for (const word of words) {
      const length = [...word.text].length;
      for (let i = 0; i < length; i += 1) {
        times[index + i] = word.start + ((word.end - word.start) * i) / length;
      }
      index += length;
    }
    times[chars.length] = words[words.length - 1].end;
  } else {
    for (let i = 0; i <= chars.length; i += 1) {
      times[i] = segment.start + ((segment.end - segment.start) * i) / Math.max(1, chars.length);
    }
  }
  return times;
}

/** Split text into caption-sized pieces, at punctuation first, then at phrases. */
export function splitForCaptions(text, maxUnits) {
  const limit = maxUnits * 1.5; // up to two reasonably even lines
  const pieces = [];
  for (const sentence of text.split(/(?<=[。！？!?、])/)) {
    if (sentence === "") continue;
    const last = pieces[pieces.length - 1];
    if (last !== undefined && visualUnits(last + sentence) <= maxUnits) {
      pieces[pieces.length - 1] = last + sentence;
      continue;
    }
    if (visualUnits(sentence) <= limit) {
      pieces.push(sentence);
      continue;
    }
    const count = Math.ceil(visualUnits(sentence) / limit);
    const target = visualUnits(sentence) / count;
    let buffer = "";
    for (const chunk of parser.parse(sentence)) {
      if (buffer && visualUnits(buffer + chunk) > target * 1.15) {
        pieces.push(buffer);
        buffer = "";
      }
      buffer += chunk;
    }
    if (buffer) pieces.push(buffer);
  }
  return pieces;
}

export function captionsFromTranscript(transcript, maxUnits) {
  const captions = [];
  for (const segment of transcript.segments) {
    const times = characterTimes(segment);
    let offset = 0;
    for (const piece of splitForCaptions(segment.text, maxUnits)) {
      const length = [...piece].length;
      const start = times[offset];
      const end = times[offset + length];
      offset += length;
      const text = piece.replace(/[、。\s]+$/u, "").trim();
      if (text === "" || !(end > start)) continue;
      const previous = captions[captions.length - 1];
      // A caption too short to read joins the one before it when that fits.
      if (previous && end - start < 0.6 && start - previous.end < 0.3 && visualUnits(previous.text + text) <= maxUnits * 1.5) {
        previous.text += text;
        previous.end = round(end);
        continue;
      }
      captions.push({ start: round(start), end: round(end), text });
    }
  }
  // Rounding must not make neighbours overlap.
  captions.forEach((caption, index) => {
    const next = captions[index + 1];
    if (next && caption.end > next.start) caption.end = next.start;
  });
  return captions.filter((caption) => caption.end > caption.start);
}

function main() {
  const { flags } = parseArgs();
  prepare();
  const project = readJson("project.json");
  const style = readJson("channel/style.json", {});
  const source = readJson("work/source.json");
  if (!source.ingested) throw new Error("収録素材がまだ取り込まれていません。先に npm run ingest を実行してください。");
  const transcript = readJson("work/transcript.json", null);
  if (!transcript) throw new Error("work/transcript.json がありません。先に npm run transcribe を実行してください。");
  const silences = readJson("work/silences.json", []);

  const existing = readJson("plan/edit.json", {});
  const hasWork = (existing.keep?.length ?? 0) > 0 || (existing.captions?.length ?? 0) > 0;
  if (hasWork && !flags.force) {
    throw new Error("plan/edit.json にはすでに編集が入っています。下書きで上書きするなら npm run draft -- --force（元は plan/edit.backup-N.json に残します。図解・チャプター・BGM は引き継ぎます）。");
  }
  if (hasWork) {
    let n = 1;
    while (fs.existsSync(rel("plan", `edit.backup-${n}.json`))) n += 1;
    fs.copyFileSync(rel("plan", "edit.json"), rel("plan", `edit.backup-${n}.json`));
    console.error(`元の編集計画を plan/edit.backup-${n}.json に残しました。`);
  }

  const gap = Number(flags.gap ?? 1.0);
  const pad = Number(flags.pad ?? 0.15);
  const keep = keepFromSilences(silences, source.duration, { gap, pad });
  const captions = captionsFromTranscript(transcript, captionMaxUnits(project.video, style));
  const edit = {
    version: 1,
    keep,
    captions,
    overlays: existing.overlays ?? [],
    chapters: existing.chapters ?? [],
    bgm: existing.bgm ?? null,
  };
  writeJson("plan/edit.json", edit);

  const kept = keep.reduce((sum, range) => sum + (range.end - range.start), 0);
  console.log(JSON.stringify({
    keep_ranges: keep.length,
    kept_seconds: round(kept),
    removed_seconds: round(source.duration - kept),
    captions: captions.length,
  }, null, 2));
  console.error("\n下書きを plan/edit.json に書きました。npm run validate のあと npm run preview で確かめられます。");
}

if (process.argv[1]?.endsWith("draft-edit.mjs")) {
  try {
    main();
  } catch (error) {
    fail(error);
  }
}
