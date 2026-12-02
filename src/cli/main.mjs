#!/usr/bin/env node
// namake — makes the job folder for one talk episode, and reports on it.
//
// stdout is one JSON envelope: { ok, command, result } or { ok: false, error }.
// Add --human for a summary a person can read.
// Exit codes: 0 ok, 1 a gate failed, 2 usage or input, 3 environment, 4 internal.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { GENERATOR } from "../core/version.mjs";
import { InputError, generateJob } from "../host/generate.mjs";

const HELP = `namake ${GENERATOR.version}

  namake generate <request.json> [--out=jobs] [--force]   ジョブのフォルダを作る
  namake status <ジョブのフォルダ>                          どこまで進んだか・次にやること
  namake doctor                                            必要な道具がそろっているか
  namake version

  --human を付けると、人が読む形で出します。`;

function parse(argv) {
  const flags = {};
  const positional = [];
  for (const arg of argv) {
    if (arg.startsWith("--")) {
      const [key, ...rest] = arg.slice(2).split("=");
      flags[key] = rest.length > 0 ? rest.join("=") : true;
    } else positional.push(arg);
  }
  return { flags, positional };
}

const which = (command) => spawnSync(process.platform === "win32" ? "where" : "which", [command], { stdio: "ignore" }).status === 0;

function doctor() {
  const whisper = ["mlx_whisper", "whisper", "whisper-cli"].filter(which);
  const checks = [
    { name: "Node.js 22 以上", ok: Number(process.versions.node.split(".")[0]) >= 22, detail: process.version, fix: "https://nodejs.org から入れる" },
    { name: "ffmpeg", ok: which("ffmpeg"), fix: "Mac: brew install ffmpeg" },
    { name: "ffprobe", ok: which("ffprobe"), fix: "ffmpeg に同梱" },
    { name: "文字起こし（無くても字幕の取り込みで代用可）", ok: whisper.length > 0, optional: true, detail: whisper.join("、"), fix: "Mac: pip install mlx-whisper" },
  ];
  return { ok: checks.every((check) => check.ok || check.optional), checks };
}

function jobStatus(jobDir) {
  const dir = path.resolve(jobDir ?? "");
  if (!jobDir || !fs.existsSync(path.join(dir, "project.json"))) {
    throw new InputError(`${jobDir ?? "（未指定）"} はジョブのフォルダではありません（project.json がありません）。`);
  }
  const child = spawnSync(process.execPath, [path.join(dir, "scripts", "status.mjs"), "--json"], { cwd: dir, encoding: "utf8" });
  if (child.status !== 0) throw new Error(child.stderr.trim() || "status を取得できませんでした。");
  return JSON.parse(child.stdout);
}

function human(command, result) {
  if (command === "generate") {
    const lines = [
      `ジョブを作りました: ${path.relative(process.cwd(), result.job_dir) || result.job_dir}`,
      `  「${result.title}」（${result.files_written}ファイル）`,
    ];
    if (result.files_kept.length > 0) lines.push(`  残したファイル: ${result.files_kept.length}件（台本・編集計画など）`);
    lines.push("", "次にやること:", `  cd ${path.relative(process.cwd(), result.job_dir) || "."}`, "  npm install", "  制作エージェントにこのフォルダを開かせ、AGENTS.md を読んで進めるよう頼む");
    return lines.join("\n");
  }
  if (command === "status") {
    const lines = [`「${result.title}」`, ...result.steps.map((step) => `  ${step.done ? "○" : "・"} ${step.title}（${step.who}）`)];
    lines.push("", result.next ? `次にやること（${result.next.who}）: ${result.next.next}` : "すべて済んでいます。");
    return lines.join("\n");
  }
  if (command === "doctor") {
    return result.checks
      .map((check) => `${check.ok ? "○" : check.optional ? "△" : "×"} ${check.name}${check.detail ? `  ${check.detail}` : ""}${check.ok ? "" : `  → ${check.fix}`}`)
      .join("\n");
  }
  return typeof result === "string" ? result : JSON.stringify(result, null, 2);
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { flags, positional } = parse(rest);
  const emit = (result) => console.log(flags.human ? human(command, result) : JSON.stringify({ ok: true, command, result }, null, 2));
  try {
    if (!command || command === "help" || flags.help) {
      console.log(HELP);
    } else if (command === "version") {
      emit(flags.human ? `namake ${GENERATOR.version}（テンプレート ${GENERATOR.template}）` : GENERATOR);
    } else if (command === "doctor") {
      const result = doctor();
      emit(result);
      if (!result.ok) process.exitCode = 3;
    } else if (command === "generate") {
      if (!positional[0]) throw new InputError("request.json を指定してください: namake generate <request.json> --out=jobs");
      emit(generateJob({ requestPath: positional[0], outDir: typeof flags.out === "string" ? flags.out : "jobs", force: Boolean(flags.force) }));
    } else if (command === "status") {
      emit(jobStatus(positional[0]));
    } else {
      throw new InputError(`知らないコマンドです: ${command}\n\n${HELP}`);
    }
  } catch (error) {
    const input = error instanceof InputError;
    if (flags.human) {
      console.error(`× ${error.message}`);
      for (const detail of error.details ?? []) console.error(`  - ${detail}`);
    } else {
      console.log(JSON.stringify({ ok: false, command: command ?? null, error: { code: input ? "input" : "internal", message: error.message, details: error.details ?? [] } }, null, 2));
    }
    process.exitCode = input ? 2 : 4;
  }
}

main();
