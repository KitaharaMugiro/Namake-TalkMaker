// Read-only reports for the CLI and the MCP server: the tools on this
// machine, and where a job is.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { InputError } from "./generate.mjs";

const which = (command) => spawnSync(process.platform === "win32" ? "where" : "which", [command], { stdio: "ignore" }).status === 0;

export function doctor() {
  const whisper = ["mlx_whisper", "whisper", "whisper-cli"].filter(which);
  const checks = [
    { name: "Node.js 22 以上", ok: Number(process.versions.node.split(".")[0]) >= 22, detail: process.version, fix: "https://nodejs.org から入れる" },
    { name: "ffmpeg", ok: which("ffmpeg"), fix: "Mac: brew install ffmpeg" },
    { name: "ffprobe", ok: which("ffprobe"), fix: "ffmpeg に同梱" },
    { name: "文字起こし（無くても字幕の取り込みで代用可）", ok: whisper.length > 0, optional: true, detail: whisper.join("、"), fix: "Mac: pip install mlx-whisper" },
  ];
  return { ok: checks.every((check) => check.ok || check.optional), checks };
}

export function jobStatus(jobDir) {
  const dir = path.resolve(jobDir ?? "");
  if (!jobDir || !fs.existsSync(path.join(dir, "project.json")) || !fs.existsSync(path.join(dir, "scripts", "status.mjs"))) {
    throw new InputError(`${jobDir ?? "（未指定）"} はジョブのフォルダではありません（project.json がありません）。`);
  }
  const child = spawnSync(process.execPath, [path.join(dir, "scripts", "status.mjs"), "--json"], { cwd: dir, encoding: "utf8" });
  if (child.status !== 0) throw new Error(child.stderr.trim() || "status を取得できませんでした。");
  return JSON.parse(child.stdout);
}
