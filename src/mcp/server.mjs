#!/usr/bin/env node
// namake-mcp — the same generation as the CLI and the form, over MCP (stdio).
//
//   node src/mcp/server.mjs [--root=<dir>]
//
// Every path an agent passes is resolved inside --root (default: the current
// directory); anything that leaves it is refused. The recording path is the
// one exception: it is only checked to exist and remembered, never read or
// copied. Results are one JSON envelope, the same shape as the CLI's.

import fs from "node:fs";
import path from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { CANDIDATE_MESSAGE, directionCandidates } from "../core/candidates.mjs";
import { GENERATOR } from "../core/version.mjs";
import { InputError, checkRequest, generateJob, readRequestFile } from "../host/generate.mjs";
import { doctor, jobStatus } from "../host/inspect.mjs";

const REQUEST_HELP = "request か request_path のどちらか一方。request はフォームと同じ項目のオブジェクト（必須は title と slug だけ。創造に関わる項目はすべて自由記述）。";
const requestProperties = {
  request: { type: "object", description: `${REQUEST_HELP} 項目: title, slug, title_candidates, theme, takeaway（理解ゴール）, prior_knowledge, target, differentiation（差別化メモ）, design（デザインの方向性）, instructions（動画全体への指示）, script, stories, length_target_min, video, audio, transcribe` },
  request_path: { type: "string", description: `${REQUEST_HELP} request.json のパス（root からの相対）。script_file を使える。` },
};

export const TOOLS = [
  {
    name: "direction_candidates",
    description: `デザインの方向性のたたき台を出す。${CANDIDATE_MESSAGE} 使うときは、本人が選んだ文を design などの自由記述に写す。`,
    inputSchema: { type: "object", properties: { seed: { type: "integer", minimum: 0 }, count: { type: "integer", minimum: 1, maximum: 12 } }, additionalProperties: false },
  },
  {
    name: "validate_request",
    description: "入力を検査するだけで、何も書かない。検査するのは形と安全（型・長さ・slug・制御文字）だけで、文章の良し悪しは判定しない。",
    inputSchema: { type: "object", properties: requestProperties, additionalProperties: false },
  },
  {
    name: "generate_job",
    description: "1本ぶんの制作ジョブを作る。zip:true なら <slug>.zip を1つ書く。recording を渡すと、収録ファイルをコピーせずパスだけジョブに覚えさせる（フォルダのときだけ）。場面や演出はここでは作らない。生成したジョブの中で制作エージェントが AGENTS.md に従って作る。",
    inputSchema: {
      type: "object",
      properties: {
        ...requestProperties,
        out: { type: "string", description: "出力先のフォルダ（root からの相対。既定 jobs）" },
        zip: { type: "boolean", description: "ZIP で書く（既定 false）" },
        force: { type: "boolean", description: "既存のジョブのハーネス部分だけ更新する。台本・編集計画・収録・確認の記録は残す" },
        recording: { type: "string", description: "収録した動画ファイルのパス（絶対パス可）。コピーしない" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "job_status",
    description: "ジョブがどこまで進んだか、次に誰が何をするか。",
    inputSchema: { type: "object", properties: { job: { type: "string", description: "ジョブのフォルダ（root からの相対）" } }, required: ["job"], additionalProperties: false },
  },
  {
    name: "doctor",
    description: "このマシンに必要な道具（Node、ffmpeg、文字起こし）がそろっているか。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

/** Resolve a path inside root. Symlinks that lead outside are refused too. */
export function insideRoot(root, relative, { mustExist = false } = {}) {
  if (typeof relative !== "string" || relative === "") throw new InputError("パスを指定してください。");
  const resolved = path.resolve(root, relative);
  const escapes = (target) => {
    const rel = path.relative(root, target);
    return rel.startsWith("..") || path.isAbsolute(rel);
  };
  if (escapes(resolved)) throw new InputError(`root（${root}）の外は使えません: ${relative}`);
  // Check the deepest existing ancestor through realpath.
  let probe = resolved;
  while (!fs.existsSync(probe) && probe !== root) probe = path.dirname(probe);
  if (escapes(fs.realpathSync(probe))) throw new InputError(`root の外へ出るリンクは使えません: ${relative}`);
  if (mustExist && !fs.existsSync(resolved)) throw new InputError(`${relative} がありません。`);
  return resolved;
}

function requestFrom(root, args) {
  const hasObject = args.request !== undefined;
  const hasPath = args.request_path !== undefined;
  if (hasObject === hasPath) throw new InputError("request か request_path のどちらか一方を渡してください。");
  return hasObject ? args.request : readRequestFile(insideRoot(root, args.request_path, { mustExist: true }));
}

const shown = (root, absolute) => path.relative(root, absolute).split(path.sep).join("/") || ".";

export function callTool(root, name, args = {}) {
  if (name === "direction_candidates") {
    try {
      return directionCandidates({ seed: args.seed, count: args.count });
    } catch (error) {
      if (error instanceof RangeError) throw new InputError(error.message);
      throw error;
    }
  }
  if (name === "validate_request") {
    const request = checkRequest(requestFrom(root, args));
    return { valid: true, title: request.title, slug: request.slug, request };
  }
  if (name === "generate_job") {
    const result = generateJob({
      request: requestFrom(root, args),
      outDir: insideRoot(root, args.out ?? "jobs"),
      zip: Boolean(args.zip),
      force: Boolean(args.force),
      recording: args.recording === undefined ? undefined : path.resolve(root, args.recording),
    });
    if (result.kind === "zip") return { ...result, archive: shown(root, result.archive) };
    return { ...result, job_dir: shown(root, result.job_dir), next: "このフォルダで npm install を実行し、AGENTS.md を読んで制作を進める" };
  }
  if (name === "job_status") return jobStatus(insideRoot(root, args.job, { mustExist: true }));
  if (name === "doctor") return doctor();
  throw new InputError(`知らないツールです: ${name}`);
}

export function envelope(root, name, args) {
  try {
    return { ok: true, command: name, result: callTool(root, name, args) };
  } catch (error) {
    const input = error instanceof InputError;
    return { ok: false, command: name, error: { code: input ? "input" : "internal", message: error.message, details: error.details ?? [] } };
  }
}

export function createServer(root) {
  const server = new Server(
    { name: "namake-talkmaker", version: GENERATOR.version },
    {
      capabilities: { tools: {} },
      instructions: "入口が決定論で担うのは、生成・検証・安全だけです。方向性の候補はたたき台で、選ばなくても生成できます。場面や演出は、生成したジョブの中で制作エージェントがファイルを直接編集して作ります。",
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const result = envelope(root, request.params.name, request.params.arguments ?? {});
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: !result.ok };
  });
  return server;
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname);
if (isMain) {
  const rootArg = process.argv.slice(2).find((arg) => arg.startsWith("--root="));
  const root = fs.realpathSync(path.resolve(rootArg ? rootArg.slice(7) : process.cwd()));
  await createServer(root).connect(new StdioServerTransport());
}
