// npm run status [-- --json]
//
// Where this episode is, and the one thing to do next. The state is read from
// the files; nothing here is stored.

import fs from "node:fs";
import { exists, fail, fingerprint, parseArgs, readJson, readText, rel } from "./lib.mjs";

function main() {
  const { flags } = parseArgs();
  const project = readJson("project.json");
  const source = readJson("work/source.json", { ingested: false });
  const edit = readJson("plan/edit.json", {});
  const final = readJson("reports/final.json", null);
  const review = readText("reports/review.md", "");
  const memo = readText("plan/talk-memo.md", "");
  const remembered = readJson("work/recording.json", null);
  const recordings = fs.existsSync(rel("recording"))
    ? fs.readdirSync(rel("recording")).filter((name) => !name.startsWith(".") && name !== "README.md")
    : [];

  const steps = [
    { id: "memo", who: "エージェント", title: "トークメモを作る", done: memo.trim().length > 0 && !memo.includes("（まだ書かれていません）"), next: "plan/script.md から plan/talk-memo.md を作る" },
    { id: "record", who: "本人", title: "収録する", done: recordings.length > 0 || Boolean(remembered?.path) || source.ingested, next: "トークメモを見ながら録り、収録ファイルのパスをエージェントに渡す（README.md の「収録」）" },
    { id: "ingest", who: "エージェント", title: "素材を取り込む", done: Boolean(source.ingested), next: "npm run ingest -- <本人から渡された収録ファイルのパス>" },
    { id: "transcribe", who: "エージェント", title: "文字起こし", done: exists("work/transcript.json"), next: "npm run transcribe" },
    { id: "edit", who: "エージェント", title: "編集計画（カット・字幕・図解）", done: (edit.keep?.length ?? 0) > 0, next: "npm run draft で下書きを作り、plan/edit.json を仕上げる" },
    { id: "preview", who: "エージェント", title: "プレビューで確かめる", done: exists("output/preview.mp4"), next: "npm run validate → npm run preview" },
    { id: "build", who: "エージェント", title: "完成版を書き出す", done: Boolean(final) && final.fingerprint === fingerprint(), next: "npm run build" },
    { id: "watch", who: "本人", title: "本人が通しで見る", done: /本人の通し視聴\s*[:：]\s*済/.test(review), next: "output/final.mp4 を最後まで見て、reports/review.md に記録する" },
    { id: "publish", who: "エージェント", title: "公開の準備", done: exists("publish/youtube.md"), next: "npm run publish-kit のあと、タイトルと概要欄を決め、サムネイルで顔全体を隠す" },
  ];
  const next = steps.find((step) => !step.done) ?? null;
  const result = { title: project.title, slug: project.slug, steps: steps.map(({ id, who, title, done }) => ({ id, who, title, done })), next };

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`「${project.title}」`);
  for (const step of steps) console.log(`  ${step.done ? "○" : "・"} ${step.title}（${step.who}）`);
  console.log(next ? `\n次にやること（${next.who}）: ${next.next}` : "\nすべて済んでいます。公開できます。");
}

try {
  main();
} catch (error) {
  fail(error);
}
