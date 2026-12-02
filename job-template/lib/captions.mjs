// Caption text: emphasis markers and line breaking.
//
// A caption is plain text. `*like this*` marks words to emphasise, and "\n"
// forces a line break. Lines are broken at Japanese phrase boundaries with
// BudouX, so a line never ends in the middle of a word.
//
// Pure, and shared by the renderer and the checks: the line count the check
// reports is the line count that is drawn.

import { loadDefaultJapaneseParser } from "budoux";

let parser;
const phrases = (text) => {
  parser ??= loadDefaultJapaneseParser();
  return parser.parse(text);
};

/** "続けるより、*戻ってくる*" -> [{text:"続けるより、",em:false},{text:"戻ってくる",em:true}] */
export function parseEmphasis(text) {
  const runs = [];
  let em = false;
  let buffer = "";
  for (const char of String(text)) {
    if (char === "*") {
      if (buffer) runs.push({ text: buffer, em });
      buffer = "";
      em = !em;
    } else {
      buffer += char;
    }
  }
  if (buffer) runs.push({ text: buffer, em });
  return runs;
}

export function plainText(text) {
  return String(text).replaceAll("*", "");
}

/** Width in full-width characters. Half-width characters count as about half. */
export function visualUnits(text) {
  let units = 0;
  for (const char of String(text)) {
    units += char.codePointAt(0) < 0x2000 ? 0.55 : 1;
  }
  return Math.round(units * 100) / 100;
}

function hardSplit(chunk, maxUnits) {
  const parts = [];
  let buffer = "";
  for (const char of chunk) {
    if (buffer && visualUnits(buffer + char) > maxUnits) {
      parts.push(buffer);
      buffer = "";
    }
    buffer += char;
  }
  if (buffer) parts.push(buffer);
  return parts;
}

function wrapParagraph(paragraph, maxUnits) {
  if (visualUnits(paragraph) <= maxUnits) return [paragraph];
  const chunks = phrases(paragraph).flatMap((chunk) =>
    visualUnits(chunk) > maxUnits ? hardSplit(chunk, maxUnits) : [chunk],
  );
  // Two lines, as even as the phrase boundaries allow.
  let best = null;
  for (let split = 1; split < chunks.length; split += 1) {
    const first = chunks.slice(0, split).join("");
    const second = chunks.slice(split).join("");
    if (visualUnits(first) > maxUnits || visualUnits(second) > maxUnits) continue;
    const difference = Math.abs(visualUnits(first) - visualUnits(second));
    if (!best || difference < best.difference) best = { difference, lines: [first, second] };
  }
  if (best) return best.lines;
  // It does not fit in two lines: fill greedily and let the checks report it.
  const lines = [];
  let buffer = "";
  for (const chunk of chunks) {
    if (buffer && visualUnits(buffer + chunk) > maxUnits) {
      lines.push(buffer);
      buffer = "";
    }
    buffer += chunk;
  }
  if (buffer) lines.push(buffer);
  return lines;
}

/**
 * Break a caption into lines of emphasis runs.
 * Returns [[{text, em}, ...], ...] — one array of runs per line.
 */
export function wrapCaption(text, maxUnits) {
  const runs = parseEmphasis(String(text).replace(/\r\n?/g, "\n"));
  const chars = [];
  for (const run of runs) for (const char of run.text) chars.push({ char, em: run.em });

  const lines = [];
  let cursor = 0;
  const plain = chars.map((entry) => entry.char).join("");
  for (const paragraph of plain.split("\n")) {
    const length = [...paragraph].length;
    const flags = chars.slice(cursor, cursor + length);
    cursor += length + 1;
    if (paragraph.trim() === "") continue;
    let offset = 0;
    for (const line of wrapParagraph(paragraph, maxUnits)) {
      const lineLength = [...line].length;
      const lineRuns = [];
      for (const entry of flags.slice(offset, offset + lineLength)) {
        const last = lineRuns[lineRuns.length - 1];
        if (last && last.em === entry.em) last.text += entry.char;
        else lineRuns.push({ text: entry.char, em: entry.em });
      }
      offset += lineLength;
      lines.push(lineRuns);
    }
  }
  return lines;
}

/** Full-width characters that fit on one caption line for this video and style. */
export function captionMaxUnits(video, style) {
  const scale = video.height / 1080;
  const fontSize = (style?.caption?.font_size ?? 60) * scale;
  const width = video.width * (style?.caption?.width ?? 0.8);
  return Math.max(6, Math.floor(width / fontSize));
}
