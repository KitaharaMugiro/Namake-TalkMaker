import { createHash } from "node:crypto";
import fs from "node:fs";
import { exists, readJson, readText, rel, writeJson, writeText } from "./lib.mjs";

const image = "publish/thumbnail.jpg";
const caption = "publish/thumbnail.txt";
const record = "work/thumbnail.json";
const digest = () => createHash("sha256").update(fs.readFileSync(rel(image))).digest("hex");

export function titleLines(title, at) {
  if (!title.trim() || /[\r\n]/.test(title)) throw new Error("公開タイトルを publish/title.txt に1行で保存してください。");
  const units = [...new Intl.Segmenter("ja").segment(title)].map(part => part.segment);
  if (units.length === 1) return [title];
  const index = at === undefined ? Math.ceil(units.length / 2) : Number(at);
  if (!Number.isInteger(index) || index < 1 || index >= units.length) throw new Error("--break にはタイトルの途中で改行する位置を指定してください。");
  return [units.slice(0, index).join(""), units.slice(index).join("")];
}

export async function makeThumbnail(flags, render) {
  const title = readText("publish/title.txt", "").replace(/\r?\n$/, "");
  if (flags.check) {
    const saved = readJson(record, {});
    if (!title.trim() || saved.title !== title || !exists(image) || saved.sha256 !== digest() ||
        readText(caption, "").replace(/\r?\n/g, "") !== title) {
      throw new Error("公開タイトルとサムネイルを照合できません。タイトルを確認し、画像を作り直してください。");
    }
    console.log("タイトル全文と画像の記録が一致しました。顔が隠れているかは画像を開いて確認してください。");
    return;
  }
  const lines = titleLines(title, flags.break);
  const source = readJson("work/source.json");
  const frame = flags.at === undefined ? null : Math.round(Number(flags.at) * source.fps);
  if (frame !== null && (!source.ingested || !Number.isInteger(frame) || frame < 0 || frame >= source.frames)) {
    throw new Error("--at には取り込んだ素材の範囲内の秒数を指定してください。");
  }
  writeJson("work/cover-input.json", { lines, frame });
  const code = await render(["still", "cover/index.tsx", "TitleCover", "work/cover.jpg",
    "--props=work/cover-input.json", "--image-format=jpeg", "--jpeg-quality=95", "--overwrite"]);
  if (code !== 0) throw new Error("サムネイルを書き出せませんでした。");
  fs.renameSync(rel("work/cover.jpg"), rel(image));
  writeText(caption, lines.join("\n") + "\n");
  writeJson(record, { title, frame, sha256: digest() });
  console.log("publish/thumbnail.jpg を開き、顔全体が隠れてタイトル全文が読めることを確認してください。");
}
