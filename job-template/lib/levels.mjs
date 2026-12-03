// Where the sound is, and where a cut may go.
//
// work/levels.json holds the loudness of the ingested recording every 10 ms,
// on the SAME clock as the video frames (npm run ingest aligns the two). All
// cut decisions read it: the draft, the cut checks, and the joined audio.
//
// The rules encoded here, and why:
//   - A pause is SHORTENED, never deleted. What stays is the end of the last
//     word (its quiet decay), a beat of rest, and the breath before the next
//     word. Deleting the whole pause is what makes a talk sound chopped.
//   - "Sound" is measured against this recording's own floor and speech
//     level, not a fixed dB value, so quiet endings ("…なんですけど") and
//     breaths count as sound.
//   - A cut edge must sit in quiet. An edge inside sound is reported.
//
// This file is pure (no Node, no DOM).

export const LEVEL_FLOOR_DB = -120;

const round2 = (value) => Math.round(value * 100) / 100;

function percentile(sorted, p) {
  if (sorted.length === 0) return LEVEL_FLOOR_DB;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)))];
}

/**
 * Loudness every `hop` seconds from mono samples in -1..1 (RMS, dBFS).
 * Values are rounded to one decimal and clamped at LEVEL_FLOOR_DB.
 */
export function levelsFromSamples(samples, sampleRate, hop = 0.01) {
  const size = Math.max(1, Math.round(sampleRate * hop));
  const count = Math.floor(samples.length / size);
  const db = new Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    const base = i * size;
    for (let j = 0; j < size; j += 1) {
      const value = samples[base + j];
      sum += value * value;
    }
    const level = sum > 0 ? 10 * Math.log10(sum / size) : LEVEL_FLOOR_DB;
    db[i] = Math.max(LEVEL_FLOOR_DB, Math.round(level * 10) / 10);
  }
  return { hop, db };
}

/**
 * What this recording's quiet and speech look like.
 *   floor      level of the room when nobody speaks
 *   speech     level of ordinary speech
 *   threshold  above this, a frame is sound (speech, a soft ending, a breath)
 *   gated      the microphone muted the pauses to digital silence (voice
 *              isolation, a noise gate). Pauses are then dead, not quiet.
 */
export function profileLevels(levels) {
  const sorted = [...levels.db].sort((a, b) => a - b);
  const dead = sorted.filter((value) => value <= -100).length / Math.max(1, sorted.length);
  const audible = sorted.filter((value) => value > -100);
  const speech = percentile(audible.length > 0 ? audible : sorted, 85);
  const floor = Math.max(-75, Math.min(percentile(sorted, 10), speech - 20));
  const threshold = floor + Math.min(15, Math.max(6, (speech - floor) * 0.25));
  return {
    floor: round2(floor),
    speech: round2(speech),
    threshold: round2(threshold),
    gated: dead >= 0.05,
    dead_fraction: round2(dead),
  };
}

/** Stretches of sound as { start, end } in seconds. */
export function soundRegions(levels, profile = profileLevels(levels), { bridge = 0.15, minLength = 0.04 } = {}) {
  const { hop, db } = levels;
  const raw = [];
  let from = null;
  for (let i = 0; i <= db.length; i += 1) {
    const on = i < db.length && db[i] >= profile.threshold;
    if (on && from === null) from = i;
    if (!on && from !== null) {
      raw.push({ from, to: i });
      from = null;
    }
  }
  // A very short blip is kept only when it is clearly loud (a "t", a click of
  // the tongue that belongs to a word); otherwise it is room noise.
  const solid = raw.filter((region) => {
    if ((region.to - region.from) * hop >= minLength) return true;
    let peak = LEVEL_FLOOR_DB;
    for (let i = region.from; i < region.to; i += 1) peak = Math.max(peak, db[i]);
    return peak >= profile.threshold + 15;
  });
  const merged = [];
  for (const region of solid) {
    const last = merged[merged.length - 1];
    if (last && (region.from - last.to) * hop < bridge) last.to = region.to;
    else merged.push({ ...region });
  }
  return merged.map((region) => ({ start: round2(region.from * hop), end: round2(region.to * hop) }));
}

/** Pauses between stretches of sound (and before the first, after the last). */
export function pausesFromRegions(regions, duration) {
  const pauses = [];
  let cursor = 0;
  for (const region of regions) {
    if (region.start - cursor > 0.005) pauses.push({ start: round2(cursor), end: region.start });
    cursor = region.end;
  }
  if (duration - cursor > 0.005) pauses.push({ start: round2(cursor), end: round2(duration) });
  return pauses;
}

/** How much of a pause of `length` seconds stays after shortening. */
export function restFor(length, { gap = 1.2, rest = 0.6, restMax = 1.0 } = {}) {
  if (length < gap) return length;
  return Math.min(length, restMax, rest + (length - gap) * 0.15);
}

/**
 * Ranges to keep: the recording with its long pauses shortened.
 *
 *   gap      pauses shorter than this are left alone
 *   rest     what stays of a pause that is just over `gap`
 *   restMax  what stays of a very long pause (a change of topic keeps a beat)
 *   tail     at least this much stays after the last sound (the word's decay)
 *   lead     at least this much stays before the next sound (the breath)
 */
export function keepFromLevels(levels, duration, options = {}) {
  const { gap = 1.2, rest = 0.6, restMax = 1.0, tail = 0.3, lead = 0.25, minKeep = 0.3 } = options;
  const regions = soundRegions(levels, options.profile ?? profileLevels(levels));
  if (regions.length === 0) return [{ start: 0, end: round2(duration) }];
  const cuts = [];
  for (const pause of pausesFromRegions(regions, duration)) {
    const length = pause.end - pause.start;
    const leading = pause.start <= 0.005;
    const trailing = pause.end >= duration - 0.005;
    if (leading) {
      if (length > lead + 0.1) cuts.push({ from: 0, to: pause.end - Math.max(lead, 0.3) });
      continue;
    }
    if (trailing) {
      if (length > 0.6) cuts.push({ from: pause.start + 0.5, to: duration });
      continue;
    }
    if (length < gap) continue;
    const stay = Math.max(restFor(length, { gap, rest, restMax }), tail + lead);
    if (length - stay < 0.1) continue;
    // The tail gets the larger share: a word's ending is longer than a breath.
    const after = Math.max(tail, stay * 0.55);
    const before = stay - after;
    cuts.push({ from: pause.start + after, to: pause.end - before });
  }
  const keep = [];
  let cursor = 0;
  for (const cut of cuts) {
    if (cut.from - cursor >= minKeep) keep.push({ start: round2(cursor), end: round2(cut.from) });
    cursor = Math.max(cursor, cut.to);
  }
  if (duration - cursor >= minKeep) keep.push({ start: round2(cursor), end: round2(duration) });
  return keep;
}

function peakBetween(levels, from, to) {
  const { hop, db } = levels;
  let peak = LEVEL_FLOOR_DB;
  const first = Math.max(0, Math.floor(from / hop));
  const last = Math.min(db.length, Math.ceil(to / hop));
  for (let i = first; i < last; i += 1) peak = Math.max(peak, db[i]);
  return peak;
}

/**
 * Every joint of the timeline (where one kept range ends and the next
 * begins), with what the sound is doing there.
 *
 *   in_sound  "end" / "start" / "both" when an edge sits inside sound
 *   tail      seconds of quiet kept after the last sound before the cut
 *   lead      seconds of quiet kept before the first sound after the cut
 *   rest      tail + lead: the pause the viewer hears
 *   removed   seconds taken out
 */
export function inspectCuts(timeline, levels, profile = profileLevels(levels)) {
  const regions = soundRegions(levels, profile);
  const fps = timeline.fps;
  const loud = profile.threshold + 6;
  const joints = [];
  for (let i = 0; i < timeline.segments.length - 1; i += 1) {
    const left = timeline.segments[i];
    const right = timeline.segments[i + 1];
    const end = (left.srcStartFrame + left.frames) / fps;
    const start = right.srcStartFrame / fps;
    const endLoud = peakBetween(levels, end - 0.04, end + 0.04) >= loud;
    const startLoud = peakBetween(levels, start - 0.04, start + 0.04) >= loud;
    const before = [...regions].reverse().find((region) => region.start < end);
    const after = regions.find((region) => region.end > start);
    const tail = before ? Math.max(0, end - before.end) : end;
    const lead = after ? Math.max(0, after.start - start) : 0;
    joints.push({
      index: i,
      end: round2(end),
      start: round2(start),
      out: round2(right.outStartFrame / fps),
      removed: round2(start - end),
      tail: round2(tail),
      lead: round2(lead),
      rest: round2(tail + lead),
      in_sound: endLoud && startLoud ? "both" : endLoud ? "end" : startLoud ? "start" : null,
      allowed: Boolean(left.cutInSound || right.cutInSound),
    });
  }
  return joints;
}

/**
 * Compare two loudness curves on the same hop: the best time offset of
 * `actual` against `expected` (positive: actual is late) and how alike they
 * are at that offset (0..1). Used to prove that a rendered file carries the
 * audio the plan asked for, at the right time.
 */
export function matchLevels(expected, actual, { maxOffset = 1.0 } = {}) {
  const hop = expected.hop;
  const a = expected.db.map((value) => Math.max(-70, value));
  const b = actual.db.map((value) => Math.max(-70, value));
  const reach = Math.round(maxOffset / hop);
  const correlation = (shift, from, to) => {
    let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let i = from; i < to; i += 1) {
      const j = i + shift;
      if (j < 0 || j >= b.length) continue;
      const x = a[i], y = b[j];
      n += 1; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y;
    }
    if (n < 20) return 0;
    const cov = sab / n - (sa / n) * (sb / n);
    const va = saa / n - (sa / n) ** 2;
    const vb = sbb / n - (sb / n) ** 2;
    return va > 1e-9 && vb > 1e-9 ? cov / Math.sqrt(va * vb) : 0;
  };
  const best = (from, to) => {
    let top = { shift: 0, value: -1 };
    for (let shift = -reach; shift <= reach; shift += 1) {
      const value = correlation(shift, from, to);
      if (value > top.value) top = { shift, value };
    }
    return top;
  };
  const whole = best(0, a.length);
  // Drift shows up as windows that disagree with each other.
  const windowSize = Math.round(20 / hop);
  let worstOffset = whole.shift * hop;
  let worstCorrelation = whole.value;
  let worstAt = 0;
  for (let from = 0; from + windowSize / 2 < a.length; from += windowSize) {
    const to = Math.min(a.length, from + windowSize);
    const local = best(from, to);
    if (local.value <= 0) continue; // a silent window says nothing
    if (Math.abs(local.shift * hop) > Math.abs(worstOffset)) {
      worstOffset = local.shift * hop;
      worstAt = round2(from * hop);
    }
    worstCorrelation = Math.min(worstCorrelation, local.value);
  }
  return {
    offset: round2(whole.shift * hop),
    correlation: round2(whole.value),
    worst_offset: round2(worstOffset),
    worst_correlation: round2(worstCorrelation),
    worst_at: worstAt,
  };
}
