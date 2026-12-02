// Builds the files of one episode's job folder from a request.
// Pure: the caller reads the template and writes the result.

import { GENERATOR } from "./version.mjs";

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const orNone = (text) => (text.trim() === "" ? "（指定なし）" : text.trim());

export function projectJson(request) {
  return {
    schema_version: "0.1",
    generator: GENERATOR,
    title: request.title,
    slug: request.slug,
    title_candidates: request.title_candidates,
    theme: request.theme,
    takeaway: request.takeaway,
    target: request.target,
    length_target_min: request.length_target_min,
    video: request.video,
    audio: request.audio,
    transcribe: request.transcribe,
  };
}

export function briefMarkdown(request) {
  const stories = request.stories.length
    ? request.stories.map((story) => `- **${story.label}**${story.note ? `：${story.note}` : ""}`).join("\n")
    : "（まだありません。台本が考え方の説明だけになっていたら、本人に具体的な出来事を聞いてください）";
  const candidates = request.title_candidates.length
    ? request.title_candidates.map((title) => `- ${title}`).join("\n")
    : "（なし）";
  return `# 今回の動画：${request.title}

## 動画全体への優先指示

${orNone(request.instructions)}

## 何の話か（一言）

${orNone(request.theme)}

## 見た人が持ち帰るもの

${orNone(request.takeaway)}

## 誰に向けて

${request.target.trim() === "" ? "（指定なし。channel/CHANNEL.md の「誰に向けて」に従う）" : request.target.trim()}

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
- 収録素材: recording/（本人が置く）
`;
}

const EMPTY_SCRIPT = `# 台本

（台本はまだありません。喋りたいことの箇条書きだけでも構いません。
 何も書かずに先に喋って録り、文字起こしから組み立てることもできます）
`;

const EMPTY_MEMO = `# トークメモ

（まだ書かれていません）
`;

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
  for (const [path, content] of template) {
    files.set(path === "gitignore" ? ".gitignore" : path, content);
  }
  for (const [path, content] of channel) files.set(`channel/${path}`, content);
  for (const [path, content] of fonts) files.set(`public/fonts/${path}`, content);

  files.set("project.json", json(projectJson(request)));
  files.set("brief.md", briefMarkdown(request));
  files.set("plan/script.md", request.script.trim() === "" ? EMPTY_SCRIPT : `${request.script.trim()}\n`);
  files.set("plan/talk-memo.md", EMPTY_MEMO);
  files.set("work/source.json", json({ ingested: false }));
  files.set("plan/edit.json", json({ version: 1, keep: [], captions: [], overlays: [], chapters: [], bgm: null }));
  return files;
}
