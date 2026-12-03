// Audio on the video's clock.
//
// Two things here exist because getting them wrong chops words:
//
// 1. ONE CLOCK. A recording's audio track often starts a little after its
//    video (0.2 s is common) and may have holes. Decoding it "as is" packs the
//    samples together, so every time measured on the audio (the transcript,
//    the pauses) is early against the video frames, and every cut made from
//    those times lands inside a word. All decoding here goes through
//    ALIGN_FILTER, which pads the start and fills holes with silence so that
//    sample N is at N / rate seconds of the video.
//
// 2. JOINED AUDIO. The audio of the cut video is built here, sample-accurate,
//    with a short crossfade at every joint (public/cut-audio.wav). The
//    composition plays this file and mutes the video's own track, so what is
//    heard does not depend on how a renderer seeks inside a compressed track.

import fs from "node:fs";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { levelsFromSamples, profileLevels } from "../lib/levels.mjs";
import { rel, root } from "./lib.mjs";

export const ALIGN_FILTER = "aresample=async=1:first_pts=0";
export const RATE = 48000;
export const CROSSFADE_SECONDS = 0.03;

/** Decode a file's audio to mono or stereo float samples on the video clock. */
export function decodePcm(file, { channels = 1, rate = RATE, filter = ALIGN_FILTER } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-i", file, "-vn",
      "-af", filter, "-ac", String(channels), "-ar", String(rate), "-f", "f32le", "-",
    ], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    let stderr = "";
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => reject(error.code === "ENOENT" ? new Error("ffmpeg が見つかりません。npm run doctor で確かめてください。") : error));
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`音声を読めませんでした。\n${stderr.trim().split("\n").slice(-6).join("\n")}`));
      const buffer = Buffer.concat(chunks);
      const samples = new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.length / 4));
      resolve({ samples, channels, rate });
    });
  });
}

/** Loudness curve of a file's audio (mono mix), on the video clock. */
export async function measureLevels(file, options = {}) {
  const { samples, rate } = await decodePcm(file, { channels: 1, rate: 16000, ...options });
  return levelsFromSamples(samples, rate, 0.01);
}

function writeWav(file, samples, channels, rate) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
}

// Deterministic noise (the same plan always gives the same file).
function noiseSource(seed) {
  let state = seed >>> 0;
  let low = 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = state / 2147483648 - 1;
    low += (white - low) * 0.06; // soft low-pass: sounds like a room, not hiss
    return low;
  };
}

/**
 * Join the kept ranges of `source` (interleaved samples) into one track.
 * At every joint the outgoing audio keeps playing for half a crossfade past
 * its cut while the incoming audio fades in from half a crossfade before its
 * own start, so the track length is exactly the timeline's and nothing clicks.
 * `roomTone` (linear RMS, 0 for none) adds a steady, very quiet floor under
 * everything: for recordings whose pauses are digital silence.
 */
export function joinAudio(source, channels, rate, timeline, { crossfade = CROSSFADE_SECONDS, roomTone = 0 } = {}) {
  const fps = timeline.fps;
  const at = (frame) => Math.round((frame * rate) / fps);
  const total = at(timeline.totalFrames);
  const out = new Float32Array(total * channels);
  const frames = Math.floor(source.length / channels);
  const half = Math.round((crossfade * rate) / 2);
  const read = (index, channel) => (index >= 0 && index < frames ? source[index * channels + channel] : 0);

  timeline.segments.forEach((segment, order) => {
    const srcStart = at(segment.srcStartFrame);
    const outStart = at(segment.outStartFrame);
    const length = at(segment.outStartFrame + segment.frames) - outStart;
    const first = order === 0;
    const last = order === timeline.segments.length - 1;
    const from = first ? 0 : -half;
    const to = last ? length : length + half;
    for (let i = from; i < to; i += 1) {
      const position = outStart + i;
      if (position < 0 || position >= total) continue;
      let gain = 1;
      if (i < half) gain = first ? Math.min(1, i / half) : Math.sin(((i + half) / (2 * half)) * (Math.PI / 2));
      const remaining = length - i;
      if (remaining <= half) {
        const fade = last ? Math.min(1, remaining / half) : Math.cos(((half - remaining) / (2 * half)) * (Math.PI / 2));
        gain = Math.min(gain, fade);
      }
      for (let c = 0; c < channels; c += 1) out[position * channels + c] += read(srcStart + i, c) * gain;
    }
  });

  if (roomTone > 0) {
    const noise = noiseSource(0x4e414d41);
    // The low-pass above leaves about 0.18 RMS of the white input.
    const scale = roomTone / 0.18;
    for (let i = 0; i < total; i += 1) {
      const value = noise() * scale;
      for (let c = 0; c < channels; c += 1) out[i * channels + c] += value;
    }
  }
  return out;
}

/** How loud the room tone is for this job, as linear RMS (0 for none). */
export function roomToneLevel(project, profile) {
  const setting = project.audio?.room_tone ?? "auto";
  if (setting === "off") return 0;
  if (setting === "auto" && !profile.gated) return 0;
  return 10 ** ((profile.speech - 45) / 20);
}

/**
 * Write public/cut-audio.wav for the current plan. Skipped when the plan's
 * cuts have not changed since the last time.
 */
export async function buildCutAudio(timeline, project, { force = false } = {}) {
  const target = rel("public", "cut-audio.wav");
  const meta = rel("work", "cut-audio.json");
  const levels = JSON.parse(fs.readFileSync(rel("work", "levels.json"), "utf8"));
  const profile = profileLevels(levels);
  const roomTone = roomToneLevel(project, profile);
  const sourceFile = rel("public", "source.mp4");
  const stat = fs.statSync(sourceFile);
  const key = crypto.createHash("sha256").update(JSON.stringify({
    segments: timeline.segments.map((segment) => [segment.srcStartFrame, segment.frames]),
    fps: timeline.fps, roomTone, crossfade: CROSSFADE_SECONDS, source: [stat.size, stat.mtimeMs],
  })).digest("hex");
  if (!force && fs.existsSync(target) && fs.existsSync(meta) && JSON.parse(fs.readFileSync(meta, "utf8")).key === key) {
    return { file: "public/cut-audio.wav", rebuilt: false, room_tone: roomTone > 0 };
  }
  const { samples } = await decodePcm(sourceFile, { channels: 2 });
  const joined = joinAudio(samples, 2, RATE, timeline, { roomTone });
  writeWav(target, joined, 2, RATE);
  fs.writeFileSync(meta, `${JSON.stringify({ key, room_tone: roomTone > 0, joints: timeline.segments.length - 1 }, null, 2)}\n`);
  return { file: "public/cut-audio.wav", rebuilt: true, room_tone: roomTone > 0 };
}
