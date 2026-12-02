// npm run doctor [-- --json]
//
// Checks what this job needs on this machine. Installs nothing.

import { spawnSync } from "node:child_process";
import { commandExists, exists, parseArgs } from "./lib.mjs";

const { flags } = parseArgs();

function version(command, args = ["-version"]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error || result.status !== 0) return null;
  return (result.stdout || result.stderr).split("\n")[0].trim();
}

const whisper = ["mlx_whisper", "whisper", "whisper-cli"].filter(commandExists);
const checks = [
  { name: "Node.js 22 以上", ok: Number(process.versions.node.split(".")[0]) >= 22, detail: process.version, fix: "https://nodejs.org から入れる" },
  { name: "ffmpeg", ok: commandExists("ffmpeg"), detail: version("ffmpeg"), fix: "Mac: brew install ffmpeg" },
  { name: "ffprobe", ok: commandExists("ffprobe"), detail: version("ffprobe"), fix: "ffmpeg に同梱" },
  { name: "ジョブの依存（npm install）", ok: exists("node_modules/remotion"), detail: null, fix: "このフォルダで npm install" },
  { name: "文字起こし（どれか1つ。無くても字幕の取り込みで代用可）", ok: whisper.length > 0, optional: true, detail: whisper.join("、") || null, fix: "Mac: pip install mlx-whisper" },
];
const ok = checks.every((check) => check.ok || check.optional);

if (flags.json) {
  console.log(JSON.stringify({ ok, checks }, null, 2));
} else {
  for (const check of checks) {
    const mark = check.ok ? "○" : check.optional ? "△" : "×";
    console.log(`${mark} ${check.name}${check.detail ? `  ${check.detail}` : ""}${check.ok ? "" : `  → ${check.fix}`}`);
  }
  console.log(ok ? "\n必要なものはそろっています。" : "\n× の項目を入れてからもう一度確かめてください。");
}
if (!ok) process.exitCode = 3;
