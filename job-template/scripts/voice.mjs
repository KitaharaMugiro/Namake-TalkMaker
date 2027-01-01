// Work on the recording once. The 16 kHz ASR copy never feeds the soundtrack.
import fs from "node:fs";
import { measureLoudness, rel, run } from "./lib.mjs";

export const cleanupModes = ["off", "light", "denoise"];

export function voiceFilters(mode, contrast) {
  if (mode === "off") return "aresample=48000";
  // A dark microphone needs more lift than a bright one. Bound the correction
  // even for a low note or noise that happens to dominate the sample.
  const amount = Math.max(0, Math.min(1, (-contrast - 9) / 18));
  const cut = (-1 - 4 * amount).toFixed(1);
  const lift = (1.5 + 12 * amount).toFixed(1);
  return [
    "aresample=48000", "aformat=sample_fmts=fltp", "highpass=f=70",
    // afftdn delays audio by 25 ms. Pad and trim so video cuts stay aligned.
    ...(mode === "denoise" ? ["apad=pad_len=1200", "afftdn=nr=4:nf=-60", "atrim=start_sample=1200", "asetpts=PTS-0.025/TB"] : []),
    "equalizer=f=510:t=q:w=1:g=" + cut,
    "highshelf=f=1560:t=q:w=0.8:g=" + lift,
    "equalizer=f=11400:t=q:w=0.7:g=" + (-6 * amount).toFixed(1),
    "deesser=i=0.22:m=0.45:f=0.5",
    "acompressor=threshold=0.012:ratio=2.5:attack=6:release=100:makeup=5",
    "alimiter=limit=0.84:attack=5:release=80:level=false:latency=true",
  ].join(",");
}

export async function voiceProfile(recording, mode) {
  if (!cleanupModes.includes(mode)) throw new Error("--cleanup は off、light、denoise のいずれかを指定してください。");
  if (mode === "off") return { filter: voiceFilters(mode, 0), contrast: null };
  const graph = [
    "[0:a:0]aresample=48000,asplit=2[lo][hi]",
    "[lo]highpass=f=360,lowpass=f=720,lowpass=f=720,volumedetect@body[body]",
    "[hi]highpass=f=2000,highpass=f=2000,lowpass=f=5000,volumedetect@clarity[clarity]",
  ].join(";");
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-t", "90", "-i", recording,
    "-filter_complex", graph, "-map", "[body]", "-map", "[clarity]", "-f", "null", "-"]);
  const level = (id) => Number(stderr.split("\n").find(line => line.includes("volumedetect@" + id) && line.includes("mean_volume:"))?.match(/mean_volume: ([-.\d]+)/)?.[1]);
  const body = level("body"), clarity = level("clarity");
  const contrast = Number.isFinite(clarity - body) && body > -75 && clarity > -90 ? +(clarity - body).toFixed(1) : null;
  return { filter: voiceFilters(mode, contrast ?? 0), contrast };
}

// Compare the same spoken phrase before and after ingestion at equal loudness.
export async function compareVoice(recording, target, start) {
  const dest = rel("output/voice-comparison.wav");
  const samples = ["before", "after"].map(name => rel("work/voice-" + name + ".wav"));
  if (fs.existsSync(dest)) fs.unlinkSync(dest);
  for (const [index, file] of [recording, target].entries()) {
    await run("ffmpeg", ["-v", "error", "-y", "-ss", String(start), "-i", file,
      "-map", "0:a:0", "-t", "7", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", samples[index]]);
  }
  const levels = await Promise.all(samples.map(measureLoudness));
  if (levels.some(m => m.integrated === null || m.true_peak === null)) return null;
  const ref = Math.min(-23, ...levels.map(m => m.integrated - m.true_peak - 2));
  const gain = levels.map(m => (ref - m.integrated).toFixed(2));
  await run("ffmpeg", ["-v", "error", "-y", "-i", samples[0], "-i", samples[1], "-filter_complex",
    "[0:a]volume=" + gain[0] + "dB,apad=pad_dur=0.6[a];[1:a]volume=" + gain[1] +
    "dB[b];[a][b]concat=n=2:v=0:a=1[out]", "-map", "[out]", "-c:a", "pcm_s16le", dest]);
  return { file: "output/voice-comparison.wav", start, reference_lufs: +ref.toFixed(2) };
}
