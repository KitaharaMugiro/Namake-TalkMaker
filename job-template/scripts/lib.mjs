// Shared helpers for the job scripts: paths, JSON, child processes, ffmpeg.
// Child processes are started without a shell, with array arguments, so paths
// with spaces or Japanese characters work.

import { fontFaces } from "../lib/fonts.mjs";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const rel = (...parts) => path.join(root, ...parts);

export const MEDIA_EXTENSIONS = [".mov", ".mp4", ".m4v", ".mkv", ".webm"];

export function exists(relative) {
  return fs.existsSync(rel(relative));
}

export function readJson(relative, fallback = undefined) {
  const file = rel(relative);
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`${relative} がありません。`);
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${relative} を JSON として読めません: ${error.message}`);
  }
}

export function readText(relative, fallback = null) {
  const file = rel(relative);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : fallback;
}

export function writeJson(relative, value) {
  const file = rel(relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeText(relative, value) {
  const file = rel(relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
}

/** Files that must exist for Remotion to bundle, even before a recording. */
export function prepare() {
  if (!exists("work/source.json")) writeJson("work/source.json", { ingested: false });
  for (const dir of ["output", "reports", "work", "recording"]) {
    fs.mkdirSync(rel(dir), { recursive: true });
  }
  restoreFonts();
}

// Font files are not committed with a job (they are large and identical in
// every job). After a fresh clone they are copied back from the repository
// the job lives in.
function restoreFonts() {
  const style = readJson("channel/style.json", {});
  for (const { file } of fontFaces(style)) {
    if (exists(`public/${file}`)) continue;
    const shared = rel("..", "..", "job-assets", "fonts", path.basename(file));
    if (!fs.existsSync(shared)) {
      throw new Error(`フォント public/${file} がありません。リポジトリのルートで namake generate <request.json> --force を実行すると戻ります。`);
    }
    fs.mkdirSync(path.dirname(rel("public", file)), { recursive: true });
    fs.copyFileSync(shared, rel("public", file));
  }
}

/** `--key=value` and `--flag` after the script name; everything else is positional. */
export function parseArgs(argv = process.argv.slice(2)) {
  const flags = {};
  const positional = [];
  for (const arg of argv) {
    if (arg.startsWith("--")) {
      const [key, ...rest] = arg.slice(2).split("=");
      flags[key] = rest.length > 0 ? rest.join("=") : true;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

export function commandExists(command) {
  const probe = process.platform === "win32" ? "where" : "which";
  return spawnSync(probe, [command], { stdio: "ignore" }).status === 0;
}

/** Run a command and capture its output. Rejects on a non-zero exit. */
export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, ...options, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
      if (options.echo) process.stderr.write(chunk);
    });
    child.on("error", (error) => {
      reject(
        error.code === "ENOENT"
          ? new Error(`${command} が見つかりません。npm run doctor で必要なものを確かめてください。`)
          : error,
      );
    });
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} が失敗しました（終了コード ${code}）。\n${stderr.trim().split("\n").slice(-12).join("\n")}`));
    });
  });
}

/** Run a command with its output shown as it happens. Resolves to the exit code. */
export function runInherit(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

export async function ffprobe(file) {
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file,
  ]);
  return JSON.parse(stdout);
}

/** Integrated loudness and true peak of a file's audio (EBU R128, via loudnorm). */
export async function measureLoudness(file) {
  const { stderr } = await run("ffmpeg", [
    "-hide_banner", "-nostats", "-i", file, "-vn",
    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-",
  ]);
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("音量を測れませんでした。");
  const json = JSON.parse(stderr.slice(start, end + 1));
  const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);
  return {
    integrated: number(json.input_i),
    true_peak: number(json.input_tp),
    range: number(json.input_lra),
    threshold: number(json.input_thresh),
    offset: number(json.target_offset),
  };
}

/**
 * Identity of everything that decides what the final video looks like.
 * `npm run build` stores it; `validate --final` fails when it no longer
 * matches, so an edited plan cannot ship with a stale final.mp4.
 */
export function fingerprint() {
  const hash = crypto.createHash("sha256");
  const files = ["plan/edit.json", "project.json", "channel/style.json", "work/source.json"];
  for (const dir of ["overlays", "kit", "src"]) {
    const base = rel(dir);
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base, { recursive: true }).sort()) {
      const relative = path.join(dir, String(entry));
      if (fs.statSync(rel(relative)).isFile()) files.push(relative);
    }
  }
  for (const relative of files) {
    hash.update(relative.split(path.sep).join("/"));
    hash.update("\0");
    if (exists(relative)) hash.update(fs.readFileSync(rel(relative)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

/** Component names an overlay may use: the kit plus this episode's own. */
export function overlayComponents() {
  const names = new Set(readJson("kit/manifest.json", { components: [] }).components);
  const source = readText("overlays/index.tsx", "");
  const block = source.match(/episodeRegistry[^=]*=\s*\{([\s\S]*?)\}/);
  if (block) {
    for (const match of block[1].matchAll(/(?:^|[,\s])([A-Za-z_]\w*)\s*(?=[,:}\n]|$)/g)) {
      names.add(match[1]);
    }
  }
  return [...names];
}

export function fail(error) {
  console.error(`\n× ${error.message ?? error}`);
  process.exitCode = process.exitCode || 1;
}
