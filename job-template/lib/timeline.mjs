// Time model of a talk job.
//
// Every time in plan/edit.json is a SOURCE time: seconds from the start of the
// ingested recording, the same clock the transcript uses. The output video is
// what is left after the cuts, so a source time is mapped to an output frame
// through the keep ranges. Re-cutting never moves a caption away from the
// words it belongs to.
//
// This file is pure (no Node, no DOM). The Remotion composition and the
// check scripts both import it, so they cannot disagree about where a cut is.

export const LAYOUTS = ["over", "side", "full", "solo"];

const round3 = (value) => Math.round(value * 1000) / 1000;

/** Sorted copy of the keep ranges, with the ones that are unusable dropped. */
export function normalizeKeep(keep, sourceDuration) {
  const ranges = [];
  for (const range of Array.isArray(keep) ? keep : []) {
    const start = Math.max(0, Number(range?.start));
    const end = Math.min(sourceDuration, Number(range?.end));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    ranges.push({ start, end, note: range.note, cutInSound: range.allow_cut_in_sound === true });
  }
  ranges.sort((a, b) => a.start - b.start);
  return ranges;
}

function latestEnd(edit) {
  let end = 0;
  for (const list of [edit?.captions, edit?.overlays]) {
    for (const item of Array.isArray(list) ? list : []) {
      if (Number.isFinite(Number(item?.end))) end = Math.max(end, Number(item.end));
    }
  }
  return end;
}

/**
 * Build the output timeline.
 *
 * Before a recording is ingested there is no source, so the timeline is
 * "virtual": one identity segment long enough to hold every caption and
 * overlay. That lets diagrams be designed and previewed before recording.
 */
export function buildTimeline(edit, source, fps) {
  const ingested = Boolean(source?.ingested) && Number(source?.duration) > 0;
  const virtual = !ingested;
  const sourceDuration = ingested
    ? Number(source.duration)
    : Math.max(10, Math.ceil(latestEnd(edit) + 1));
  let keep = virtual ? [] : normalizeKeep(edit?.keep, sourceDuration);
  if (keep.length === 0) keep = [{ start: 0, end: sourceDuration }];

  const segments = [];
  let outStartFrame = 0;
  let previousEndFrame = 0;
  for (const range of keep) {
    // A range that starts before the previous one ended would play the same
    // frames twice; clamp it here and let the checks report the overlap.
    const srcStartFrame = Math.max(previousEndFrame, Math.round(range.start * fps));
    const srcEndFrame = Math.round(range.end * fps);
    const frames = srcEndFrame - srcStartFrame;
    if (frames < 1) continue;
    segments.push({
      srcStart: range.start,
      srcEnd: range.end,
      srcStartFrame,
      frames,
      outStartFrame,
      note: range.note,
      cutInSound: range.cutInSound === true,
    });
    outStartFrame += frames;
    previousEndFrame = srcEndFrame;
  }
  if (segments.length === 0) {
    const frames = Math.max(1, Math.round(sourceDuration * fps));
    segments.push({ srcStart: 0, srcEnd: sourceDuration, srcStartFrame: 0, frames, outStartFrame: 0 });
    outStartFrame = frames;
  }
  return { fps, virtual, sourceDuration, segments, totalFrames: outStartFrame };
}

/** Output frame of a source time, or null when that moment was cut. */
export function toOutFrame(timeline, seconds) {
  const frame = Math.round(seconds * timeline.fps);
  for (const segment of timeline.segments) {
    const offset = frame - segment.srcStartFrame;
    if (offset >= 0 && offset <= segment.frames) return segment.outStartFrame + offset;
  }
  return null;
}

/** Output seconds of a source time, or null when that moment was cut. */
export function toOutSeconds(timeline, seconds) {
  const frame = toOutFrame(timeline, seconds);
  return frame === null ? null : round3(frame / timeline.fps);
}

/**
 * The parts of a source range that survive the cuts, as output frame ranges.
 * Pieces that touch in the output (the cut removed what was between them) are
 * merged, so a caption that spans a jump cut stays one caption.
 */
export function mapRange(timeline, start, end) {
  const startFrame = Math.round(start * timeline.fps);
  const endFrame = Math.round(end * timeline.fps);
  const pieces = [];
  for (const segment of timeline.segments) {
    const from = Math.max(startFrame, segment.srcStartFrame);
    const to = Math.min(endFrame, segment.srcStartFrame + segment.frames);
    if (to <= from) continue;
    const piece = {
      from: segment.outStartFrame + (from - segment.srcStartFrame),
      to: segment.outStartFrame + (to - segment.srcStartFrame),
    };
    const last = pieces[pieces.length - 1];
    if (last && last.to === piece.from) last.to = piece.to;
    else pieces.push(piece);
  }
  return pieces;
}

/** First surviving frame to last surviving frame of a source range. */
export function spanRange(timeline, start, end) {
  const pieces = mapRange(timeline, start, end);
  if (pieces.length === 0) return null;
  return { from: pieces[0].from, to: pieces[pieces.length - 1].to };
}

/** Captions as output frame ranges. Captions inside a cut simply disappear. */
export function resolveCaptions(timeline, edit) {
  const resolved = [];
  const captions = Array.isArray(edit?.captions) ? edit.captions : [];
  captions.forEach((caption, index) => {
    if (typeof caption?.text !== "string" || caption.text.trim() === "") return;
    for (const piece of mapRange(timeline, Number(caption.start), Number(caption.end))) {
      resolved.push({ index, from: piece.from, to: piece.to, text: caption.text });
    }
  });
  resolved.sort((a, b) => a.from - b.from);
  return resolved;
}

/** Overlays as output frame ranges. An overlay whose range was cut is dropped. */
export function resolveOverlays(timeline, edit) {
  const resolved = [];
  const overlays = Array.isArray(edit?.overlays) ? edit.overlays : [];
  overlays.forEach((overlay, index) => {
    const span = spanRange(timeline, Number(overlay?.start), Number(overlay?.end));
    if (!span) return;
    resolved.push({
      index,
      id: overlay.id ?? `overlay-${index + 1}`,
      component: overlay.component,
      layout: LAYOUTS.includes(overlay.layout) ? overlay.layout : "over",
      captions: overlay.captions === "hide" ? "hide" : "show",
      props: overlay.props ?? {},
      from: span.from,
      to: span.to,
    });
  });
  resolved.sort((a, b) => a.from - b.from);
  return resolved;
}

/** Chapters as output frames. A chapter whose moment was cut is dropped. */
export function resolveChapters(timeline, edit) {
  const resolved = [];
  const chapters = Array.isArray(edit?.chapters) ? edit.chapters : [];
  chapters.forEach((chapter, index) => {
    const frame = toOutFrame(timeline, Number(chapter?.at));
    if (frame === null || typeof chapter?.title !== "string") return;
    resolved.push({ index, frame, seconds: round3(frame / timeline.fps), title: chapter.title });
  });
  resolved.sort((a, b) => a.frame - b.frame);
  return resolved;
}

/** 83.4 -> "1:23". YouTube reads this form in a description as a chapter. */
export function formatTimestamp(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${rest}`;
  return `${minutes}:${rest}`;
}
