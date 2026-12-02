// Reads the template from this repo and writes a job folder.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildJobFiles } from "../core/job.mjs";
import { normalizeRequest } from "../core/request.mjs";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKIP = new Set(["node_modules", "output", "work", ".DS_Store", "package-lock.json"]);

function readTree(dir) {
  const files = new Map();
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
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
function channelDir() {
  const own = path.join(repoRoot, "channel");
  return fs.existsSync(path.join(own, "CHANNEL.md")) ? own : path.join(repoRoot, "channel-template");
}

export class InputError extends Error {
  constructor(message, details = []) {
    super(message);
    this.details = details;
  }
}

/** Load a request file. `script_file` is read relative to the request. */
export function loadRequest(requestPath) {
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
  const result = normalizeRequest(raw);
  if (!result.ok) throw new InputError("request に直すところがあります。", result.errors);
  return result.value;
}

export function generateJob({ requestPath, outDir, force = false }) {
  const request = loadRequest(requestPath);
  const jobDir = path.resolve(outDir, request.slug);
  if (fs.existsSync(jobDir) && fs.readdirSync(jobDir).length > 0) {
    if (!force) {
      throw new InputError(`${path.relative(process.cwd(), jobDir) || jobDir} はすでにあります。作り直すなら --force（収録素材と編集計画は残し、ハーネスのファイルだけ更新します）。`);
    }
  }
  const files = buildJobFiles({
    request,
    template: readTree(path.join(repoRoot, "job-template")),
    channel: readTree(channelDir()),
    fonts: readTree(path.join(repoRoot, "job-assets", "fonts")),
  });
  // With --force, what a person or the editor wrote in the job is never replaced.
  const KEEP_IF_PRESENT = [/^plan\//, /^reports\//, /^publish\//, /^overlays\//, /^recording\//, /^channel\//, /^brief\.md$/, /^project\.json$/];
  const written = [];
  const kept = [];
  for (const [relative, content] of files) {
    const target = path.join(jobDir, ...relative.split("/"));
    if (force && fs.existsSync(target) && KEEP_IF_PRESENT.some((pattern) => pattern.test(relative))) {
      kept.push(relative);
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    written.push(relative);
  }
  return { job_dir: jobDir, slug: request.slug, title: request.title, files_written: written.length, files_kept: kept };
}
