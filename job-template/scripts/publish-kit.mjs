// npm run publish-kit
//
// publish/chapters.txt  chapter timestamps of the finished video, recomputed
//                       from plan/edit.json every time (paste into the
//                       description; never edit by hand)
// publish/youtube.md    title, description and thumbnail checks — created once
//                       as a form to fill in, never overwritten

import { buildTimeline, formatTimestamp, resolveChapters } from "../lib/timeline.mjs";
import { exists, fail, prepare, readJson, writeText } from "./lib.mjs";

function main() {
  prepare();
  const project = readJson("project.json");
  const edit = readJson("plan/edit.json");
  const timeline = buildTimeline(edit, readJson("work/source.json"), project.video.fps);
  const chapters = resolveChapters(timeline, edit);
  const lines = chapters.map((chapter) => `${formatTimestamp(chapter.seconds)} ${chapter.title}`);
  writeText("publish/chapters.txt", lines.length > 0 ? `${lines.join("\n")}\n` : "");

  if (!exists("publish/youtube.md")) {
    const candidates = [project.title, ...(project.title_candidates ?? [])]
      .filter((title, index, all) => title && all.indexOf(title) === index)
      .map((title) => `- ${title}`)
      .join("\n");
    writeText(
      "publish/youtube.md",
      [
        `# 公開メモ：${project.title}`,
        "",
        "## タイトル",
        "",
        "決めたもの:",
        "",
        "候補:",
        candidates,
        "",
        "## サムネイル",
        "",
        "公開タイトルの全文を使い、顔全体を隠す。手順は AGENTS.md に従う。",
        "",
        "## 概要欄",
        "",
        "（最初の2行が検索結果と再生ページに出る。動画の一言と、誰に向けた話か）",
        "",
        "チャプターは publish/chapters.txt を貼る。",
        "",
        "## 公開前に本人が確かめること",
        "",
        "- [ ] 実名・社名・社内の事情で、出して困るものが入っていない",
        "- [ ] BGM や画像を使った場合、利用条件を満たしている",
        "",
      ].join("\n"),
    );
  }
  console.log(lines.length > 0 ? lines.join("\n") : "（チャプターはまだありません）");
  console.error("\npublish/chapters.txt を更新しました。タイトル・概要欄は publish/youtube.md に書きます。");
}

try {
  main();
} catch (error) {
  fail(error);
}
