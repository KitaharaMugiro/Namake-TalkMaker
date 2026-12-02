// Builds the files of one episode's job folder from a request.
// Pure: the caller reads the template and writes (or downloads) the result.
// The same code runs in the CLI, the MCP server and the browser form.

import { GENERATOR } from "./version.mjs";
import { zipFiles } from "./zip.mjs";

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const orNone = (text, none = "（指定なし）") => (text.trim() === "" ? none : text.trim());

export function projectJson(request) {
  return {
    schema_version: "0.2",
    generator: GENERATOR,
    title: request.title,
    slug: request.slug,
    title_candidates: request.title_candidates,
    length_target_min: request.length_target_min,
    video: request.video,
    audio: request.audio,
    transcribe: request.transcribe,
  };
}

/** The request as the job keeps it: everything the person wrote, as written. */
export function requestJson(request) {
  return { ...request };
}

export function briefMarkdown(request) {
  const stories = request.stories.length
    ? request.stories.map((story) => `- **${story.label.trim()}**${story.note.trim() ? `：${story.note.trim()}` : ""}`).join("\n")
    : "（まだありません。台本が考え方の説明だけになっていたら、本人に具体的な出来事を聞いてください）";
  const candidates = request.title_candidates.length ? request.title_candidates.map((title) => `- ${title.trim()}`).join("\n") : "（なし）";
  return `# 今回の動画：${request.title}

ここに書かれた自由記述は、本人がフォームに書いたそのままです。たたき台の候補から写した文が入っていることもあります。どれも固定の規則ではなく、判断の拠り所です。

## 動画全体への優先指示

${orNone(request.instructions)}

## 理解ゴール（見た人が持ち帰るもの）

${orNone(request.takeaway)}

## 見る人の前提知識

${orNone(request.prior_knowledge)}

## 誰に向けて

${orNone(request.target, "（指定なし。channel/CHANNEL.md の「誰に向けて」に従う）")}

## 差別化メモ（似た動画と何を変えるか・避けるもの）

${orNone(request.differentiation)}

## デザインの方向性

${orNone(request.design, "（指定なし。channel/style.json とチャンネルの軸から決める）")}

## 何の話か（一言）

${orNone(request.theme)}

## 本人の具体的な話（この動画の中身）

${stories}

## タイトルの候補

${candidates}

## 目安の長さ

${request.length_target_min}分（目安であり、合否ではありません）

## 素材

- 台本: plan/script.md
- チャンネルの軸: channel/CHANNEL.md
- 見た目の設定: channel/style.json
- 収録素材: 本人がファイルのパスを別途渡す（\`npm run ingest -- <パス>\`）。\`recording/\` に置かれていればそれを使う
- 入力の原本: request.json
`;
}

const EMPTY_SCRIPT = `# 台本

（台本はまだありません。喋りたいことの箇条書きだけでも構いません。
 何も書かずに先に喋って録り、文字起こしから組み立てることもできます）
`;

const EMPTY_MEMO = `# トークメモ

（まだ書かれていません）
`;

/** A job path: relative, "/"-separated, no empty, "." or ".." parts, no backslash or drive. */
export function isSafeJobPath(path) {
  if (typeof path !== "string" || path === "" || path.length > 240) return false;
  if (path.startsWith("/") || path.includes("\\") || /^[A-Za-z]:/.test(path)) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F:*?"<>|]/.test(path)) return false;
  return path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/**
 * @param {object} input
 * @param {object} input.request   a normalized request
 * @param {Map<string, Uint8Array|string>} input.template  files of job-template/
 * @param {Map<string, Uint8Array|string>} input.channel   files of channel/
 * @param {Map<string, Uint8Array|string>} input.fonts     files of job-assets/fonts/
 * @returns {Map<string, Uint8Array|string>} path (with "/") -> content
 */
export function buildJobFiles({ request, template, channel, fonts }) {
  const files = new Map();
  const put = (path, content) => {
    if (!isSafeJobPath(path)) throw new Error(`ジョブに入れられないパスです: ${path}`);
    files.set(path, content);
  };
  for (const [path, content] of template) put(path === "gitignore" ? ".gitignore" : path, content);
  for (const [path, content] of channel) put(`channel/${path}`, content);
  for (const [path, content] of fonts) put(`public/fonts/${path}`, content);

  put("project.json", json(projectJson(request)));
  put("request.json", json(requestJson(request)));
  put("brief.md", briefMarkdown(request));
  put("plan/script.md", request.script.trim() === "" ? EMPTY_SCRIPT : `${request.script.trim()}\n`);
  put("plan/talk-memo.md", EMPTY_MEMO);
  put("work/source.json", json({ ingested: false }));
  put("plan/edit.json", json({ version: 1, keep: [], captions: [], overlays: [], chapters: [], bgm: null }));
  return files;
}

/**
 * The job as one ZIP, with every file under a folder named after the slug,
 * so unzipping it anywhere gives one job folder.
 * @returns {{ filename: string, root: string, bytes: Uint8Array, files: number }}
 */
export function buildJobZip(input) {
  const files = buildJobFiles(input);
  const root = input.request.slug;
  const bytes = zipFiles([...files].map(([path, content]) => [`${root}/${path}`, content]));
  return { filename: `${root}.zip`, root, bytes, files: files.size };
}
