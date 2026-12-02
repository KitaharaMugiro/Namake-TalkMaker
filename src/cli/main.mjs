#!/usr/bin/env node
// namake — makes the job folder (or ZIP) for one talk episode, and reports on it.
//
// stdout is one JSON envelope: { ok, command, result } or { ok: false, error }.
// Add --human for a summary a person can read.
// Exit codes: 0 ok, 2 usage or input, 3 environment, 4 internal.

import { GENERATOR } from "../core/version.mjs";
import { directionCandidates } from "../core/candidates.mjs";
import { InputError, checkRequest, displayPath, generateJob, readRequestFile } from "../host/generate.mjs";
import { doctor, jobStatus } from "../host/inspect.mjs";

const HELP = `namake ${GENERATOR.version}

  namake generate <request.json> [--out=jobs] [--zip] [--recording=<収録ファイル>] [--force]
      ジョブのフォルダ（--zip なら <slug>.zip）を作る。収録ファイルはコピーせず、パスだけ覚えさせる
  namake validate <request.json>     入力を検査するだけ（何も書かない）
  namake candidates [--seed=N] [--count=3]
      デザインの方向性のたたき台を出す（入力には入らない。選ばなくても生成できる）
  namake status <ジョブのフォルダ>    どこまで進んだか・次にやること
  namake doctor                      必要な道具がそろっているか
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

const integer = (value, name) => {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new InputError(`--${name} は整数にしてください。`);
  return number;
};

function human(command, result) {
  if (command === "generate" && result.kind === "zip") {
    return [
      `ジョブのZIPを作りました: ${displayPath(result.archive)}`,
      `  「${result.title}」（${result.files}ファイル、${(result.bytes / 1024 / 1024).toFixed(1)} MB）`,
      "",
      "次にやること:",
      "  ZIP を展開し、制作エージェントにそのフォルダを開かせて「AGENTS.md を読んで進めて」と頼む",
      "  収録したら、ファイルのパスをエージェントに渡す",
    ].join("\n");
  }
  if (command === "generate") {
    const lines = [`ジョブを作りました: ${displayPath(result.job_dir)}`, `  「${result.title}」（${result.files_written}ファイル）`];
    if (result.files_kept.length > 0) lines.push(`  残したファイル: ${result.files_kept.length}件（台本・編集計画など）`);
    if (result.recording) lines.push(`  収録ファイル: ${result.recording}（コピーせず、パスだけ覚えています）`);
    lines.push("", "次にやること:", `  cd ${displayPath(result.job_dir)}`, "  npm install", "  制作エージェントにこのフォルダを開かせ、AGENTS.md を読んで進めるよう頼む");
    return lines.join("\n");
  }
  if (command === "validate") return `入力に問題はありません: 「${result.title}」（${result.slug}）`;
  if (command === "candidates") {
    return [result.message, `（seed ${result.seed}。同じ seed で同じ候補が出ます）`, ...result.candidates.map((candidate, index) => `\n${index + 1}. ${candidate.name}\n${result.formatted[index]}`)].join("\n");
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
      emit(generateJob({
        request: readRequestFile(positional[0]),
        outDir: typeof flags.out === "string" ? flags.out : "jobs",
        force: Boolean(flags.force),
        zip: Boolean(flags.zip),
        recording: typeof flags.recording === "string" ? flags.recording : undefined,
      }));
    } else if (command === "validate") {
      if (!positional[0]) throw new InputError("request.json を指定してください: namake validate <request.json>");
      const request = checkRequest(readRequestFile(positional[0]));
      emit({ title: request.title, slug: request.slug, request });
    } else if (command === "candidates") {
      try {
        emit(directionCandidates({ seed: integer(flags.seed, "seed"), count: integer(flags.count, "count") }));
      } catch (error) {
        if (error instanceof RangeError) throw new InputError(error.message);
        throw error;
      }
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
