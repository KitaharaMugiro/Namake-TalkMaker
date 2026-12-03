// npm run cuts [-- --json] [--wave=<完成動画の秒>]
//
// Every joint of the current plan, with what the sound is doing there:
//   完成    where the joint is in the finished video
//   素材    the source seconds it jumps from and to
//   抜いた  seconds taken out
//   余韻    quiet kept after the last sound before the cut
//   息      quiet kept before the first sound after the cut
//   間      what the viewer hears as the pause (余韻 + 息)
//   ×       an edge that sits inside sound (the cut gate fails on these)
//
// --wave=<秒> prints the loudness around one joint, 20 ms per column, so an
// edge can be moved to where the sound has actually ended.
//
// An agent cannot listen. This table and the cut gate are how it checks the
// cuts; a person still has to watch the result with sound.

import { inspectCuts, profileLevels } from "../lib/levels.mjs";
import { buildTimeline, formatTimestamp } from "../lib/timeline.mjs";
import { fail, parseArgs, prepare, readJson } from "./lib.mjs";

const BARS = " ▁▂▃▄▅▆▇█";

function strip(levels, profile, from, to) {
  let line = "";
  for (let t = from; t < to; t += 0.02) {
    const index = Math.round(t / levels.hop);
    const value = Math.max(levels.db[index] ?? -120, levels.db[index + 1] ?? -120);
    const span = Math.max(1, profile.speech + 6 - profile.threshold);
    const height = value < profile.threshold ? 0 : Math.min(8, 1 + Math.floor(((value - profile.threshold) / span) * 8));
    line += BARS[height];
  }
  return line;
}

function main() {
  const { flags } = parseArgs();
  prepare();
  const project = readJson("project.json");
  const source = readJson("work/source.json");
  if (!source.ingested) throw new Error("収録素材がまだ取り込まれていません。");
  const levels = readJson("work/levels.json", null);
  if (!levels) throw new Error("work/levels.json がありません。npm run ingest をやり直してください。");
  const timeline = buildTimeline(readJson("plan/edit.json"), source, project.video.fps);
  const profile = profileLevels(levels);
  const joints = inspectCuts(timeline, levels, profile);

  if (flags.json) {
    console.log(JSON.stringify({ profile, joints }, null, 2));
    return;
  }
  if (flags.wave !== undefined) {
    const target = Number(flags.wave);
    const joint = [...joints].sort((a, b) => Math.abs(a.out - target) - Math.abs(b.out - target))[0];
    if (!joint) throw new Error("継ぎ目がありません。");
    console.log(`継ぎ目 ${formatTimestamp(joint.out)}：素材の ${joint.end}秒 で切り、${joint.start}秒 から再開（1文字=0.02秒、空白は無音）`);
    console.log(`切る前  ${(joint.end - 1.2).toFixed(2)}秒 |${strip(levels, profile, joint.end - 1.2, joint.end)}|✂ ${strip(levels, profile, joint.end, joint.end + 0.6)}`);
    console.log(`再開    ${(joint.start - 0.6).toFixed(2)}秒  ${strip(levels, profile, joint.start - 0.6, joint.start)} ✂|${strip(levels, profile, joint.start, joint.start + 1.2)}|`);
    return;
  }
  console.log(`この収録の音: 声 ${profile.speech}dB／静かなとき ${profile.floor}dB／これ以上を「音」とみなす ${profile.threshold}dB${profile.gated ? "／間は完全な無音（環境音を敷きます）" : ""}`);
  console.log("完成     素材（切る→再開）      抜いた  余韻   息    間");
  for (const joint of joints) {
    const mark = joint.in_sound ? (joint.allowed ? " △音の中（許可あり）" : ` ×音の中（${joint.in_sound === "both" ? "前後" : joint.in_sound === "end" ? "切る側" : "再開側"}）`) : joint.rest < 0.3 ? " ・間が短い" : "";
    console.log(
      `${formatTimestamp(joint.out).padStart(6)}   ${joint.end.toFixed(2).padStart(7)} → ${joint.start.toFixed(2).padStart(7)}   ${joint.removed.toFixed(2).padStart(6)}  ${joint.tail.toFixed(2)}  ${joint.lead.toFixed(2)}  ${joint.rest.toFixed(2)}${mark}`,
    );
  }
  const bad = joints.filter((joint) => joint.in_sound && !joint.allowed).length;
  console.log(`\n継ぎ目 ${joints.length}か所、うち音の中 ${bad}か所。`);
  if (bad > 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  fail(error);
}
