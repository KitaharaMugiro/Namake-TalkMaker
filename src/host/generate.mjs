// The Node side of generation: reads the template from this repo, then writes
// a job folder or a job ZIP. Shared by the CLI and the MCP server.
// Deterministic work only: generate, validate, keep it safe. Scenes and
// direction are made later, inside the job, by the production agent.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildJobFiles, buildJobZip } from "../core/job.mjs";
import { normalizeRequest } from "../core/request.mjs";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKIP = new Set(["node_modules", "output", "work", ".DS_Store", "package-lock.json"]);

export function readTree(dir) {
  const files = new Map();
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (SKIP.has(entry.name)) continue;
      const absolute = path.join(current, entry.name);
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(absolute, relative);
      else if (entry.isFile()) files.set(relative, fs.readFileSync(absolute));
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return files;
}

// Your own channel/ wins. Until it exists, the blank template is used.
export function channelDir() {
  const own = path.join(repoRoot, "channel");
  return fs.existsSync(path.join(own, "CHANNEL.md")) ? own : path.join(repoRoot, "channel-template");
}

export function templateSources() {
  return {
    template: readTree(path.join(repoRoot, "job-template")),
    channel: readTree(channelDir()),
    fonts: readTree(path.join(repoRoot, "job-assets", "fonts")),
  };
}

export class InputError extends Error {
  constructor(message, details = []) {
    super(message);
    this.details = details;
  }
}

/** Check a request object. Throws InputError with every problem at once. */
export function checkRequest(raw) {
  const result = normalizeRequest(raw);
  if (!result.ok) throw new InputError("request に直すところがあります。", result.errors);
  return result.value;
}

/** Read a request file. `script_file` is read relative to the request. */
export function readRequestFile(requestPath) {
  const absolute = path.resolve(requestPath);
  if (!fs.existsSync(absolute)) throw new InputError(`${requestPath} がありません。`);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(absolute, "utf8"));
  } catch (error) {
    throw new InputError(`${requestPath} を JSON として読めません: ${error.message}`);
  }
  if (raw && typeof raw === "object" && typeof raw.script_file === "string") {
    const scriptPath = path.resolve(path.dirname(absolute), raw.script_file);
    if (!fs.existsSync(scriptPath)) throw new InputError(`script_file の ${raw.script_file} がありません。`);
    if (typeof raw.script === "string" && raw.script.trim() !== "") {
      throw new InputError("script と script_file の両方があります。どちらか片方にしてください。");
    }
    raw = { ...raw, script: fs.readFileSync(scriptPath, "utf8") };
    delete raw.script_file;
  }
  return raw;
}

export const loadRequest = (requestPath) => checkRequest(readRequestFile(requestPath));

// With --force, what a person or the editor wrote in the job is never replaced.
const KEEP_IF_PRESENT = [/^plan\//, /^reports\//, /^publish\//, /^overlays\//, /^recording\//, /^work\//, /^channel\//, /^brief\.md$/, /^project\.json$/, /^request\.json$/];

/** The recording stays where it is; the job only remembers its path. */
function recordingFile(recording) {
  if (recording === undefined || recording === null || recording === "") return null;
  if (typeof recording !== "string") throw new InputError("recording は収録ファイルのパス（文字列）にしてください。");
  const absolute = path.resolve(recording);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) throw new InputError(`収録ファイルがありません: ${recording}`);
  return absolute;
}

/**
 * @param {object} options
 * @param {object} options.request   a raw request object (already read)
 * @param {string} options.outDir
 * @param {boolean} [options.force]
 * @param {boolean} [options.zip]    write <slug>.zip instead of a folder
 * @param {string} [options.recording]  path of the recorded video (not copied)
 */
export function generateJob({ request: raw, outDir, force = false, zip = false, recording }) {
  const request = checkRequest(raw);
  const recordingPath = recordingFile(recording);
  const sources = templateSources();
  fs.mkdirSync(path.resolve(outDir), { recursive: true });

  if (zip) {
    if (recordingPath) throw new InputError("ZIP には収録のパスを入れません。ZIP を展開したジョブの中で npm run ingest -- <パス> を使ってください。");
    const archive = path.resolve(outDir, `${request.slug}.zip`);
    if (fs.existsSync(archive) && !force) throw new InputError(`${displayPath(archive)} はすでにあります。上書きするなら --force。`);
    const built = buildJobZip({ request, ...sources });
    fs.writeFileSync(archive, built.bytes);
    return { kind: "zip", archive, slug: request.slug, title: request.title, files: built.files, bytes: built.bytes.length };
  }

  const jobDir = path.resolve(outDir, request.slug);
  if (fs.existsSync(jobDir) && fs.readdirSync(jobDir).length > 0 && !force) {
    throw new InputError(`${displayPath(jobDir)} はすでにあります。作り直すなら --force（収録素材と編集計画は残し、ハーネスのファイルだけ更新します）。`);
  }
  const files = buildJobFiles({ request, ...sources });
  const written = [];
  const kept = [];
  for (const [relative, content] of files) {
    const target = path.join(jobDir, ...relative.split("/"));
    if (!target.startsWith(jobDir + path.sep)) throw new Error(`ジョブの外に書こうとしました: ${relative}`);
    if (force && fs.existsSync(target) && KEEP_IF_PRESENT.some((pattern) => pattern.test(relative))) {
      kept.push(relative);
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    written.push(relative);
  }
  if (recordingPath) {
    fs.mkdirSync(path.join(jobDir, "work"), { recursive: true });
    fs.writeFileSync(path.join(jobDir, "work", "recording.json"), `${JSON.stringify({ path: recordingPath }, null, 2)}\n`);
  }
  return { kind: "folder", job_dir: jobDir, slug: request.slug, title: request.title, files_written: written.length, files_kept: kept, recording: recordingPath };
}

export const displayPath = (absolute) => path.relative(process.cwd(), absolute) || absolute;
