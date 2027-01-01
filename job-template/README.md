# 1本ぶんの制作フォルダ

このフォルダは、一人語りの動画1本を作るためのものです。単体で完結していて、ここだけあれば制作できます。

- 制作エージェント（Claude Code など）には、このフォルダを開いて **`AGENTS.md` を読んで進める**よう頼みます。
- いまどこまで進んだか、次に誰が何をするかは `npm run status` で出ます。

## 最初に一度だけ

```sh
npm install
npm run doctor
```

`doctor` が、足りない道具（ffmpeg、文字起こし）を教えます。自動では何も入れません。

## 収録（本人がやること）

1. **カメラ**：iPhone を Mac のカメラとして使う（連係カメラ）と、内蔵カメラよりずっときれいに撮れます。iPhone は横向き、背面カメラを自分に向け、目線の高さに。三脚が無ければ本を積んで立てかけるだけで十分です。
2. **光**：窓の光が顔の正面から当たる位置に座る。これが一番効きます。
3. **録る**：QuickTime Player の「新規ムービー収録」か OBS。カメラとマイクを選んで録画。
4. **喋る**：`plan/talk-memo.md` を画面のカメラのすぐ下に出して、それだけ見ながら喋る。台本は読み上げない。噛んだら止めずに、その文の頭から言い直す（編集で直せます）。
5. **渡す**：できたファイルのパスを制作エージェントに伝える（例：`~/Movies/収録 2026-12-02.mov`）。ファイルは動かさなくて構いません。`recording/` に入れても使えます。

iPhone 単体のカメラアプリで撮る場合は、「設定 > カメラ > ビデオ撮影 > HDRビデオ」をオフにしておくと色が安定します。

## 収録のあと（エージェントがやること）

```sh
npm run ingest -- <収録ファイルのパス>   # 素材をそろえる（サイズ・フレームレート・音声・無音区間）
npm run transcribe    # 文字起こし
npm run draft         # 編集計画の下書き（無音を抜く・字幕を置く）
npm run validate      # 検査（合否と助言）
npm run preview       # 半分のサイズで書き出し → output/preview.mp4
npm run still -- --at=12.5   # 完成動画の12.5秒の静止画
npm run build         # 完成版 → output/final.mp4（音量を -14 LUFS にそろえる）
npm run validate -- --final  # 完成の検査
npm run publish-kit   # チャプターと公開メモ
```

- `npm run studio` で、ブラウザで動かしながら図解を作れます。
- 文字起こしの道具が無いときは、CapCut などで作った字幕を `npm run transcribe -- --import=<SRTファイル>` で取り込めます。
- 部分だけ確かめるときは `npm run preview -- --from=30 --to=50`（完成動画の秒）。

## 声とサムネイルの確認

取り込み時に声のこもりを抑えます。`output/voice-comparison.wav` で原音と補正後の声を聴き比べます。声の下処理を「そのまま」にした場合は補正しません。

公開タイトルを `publish/title.txt` に保存し、`npm run thumbnail` で全文を使ったサムネイルを作ります。収録映像を背景にする場合は `AGENTS.md` の手順に従い、顔全体が隠れていることを目で確認します。

## 本人が最後にやること

`output/final.mp4` を最後まで見て、`reports/review.md` の「本人の通し視聴」を「済」に書き換える。完成の検査の合否には入りませんが、書くまでは `npm run status` に「本人が通しで見る」が残り、検査も強い助言を出し続けます。

## フォルダの中身

| 場所 | 何か |
| --- | --- |
| `AGENTS.md` | 制作エージェントへの指示 |
| `brief.md` / `project.json` / `request.json` | この動画の目的と設定（設定の正本は `project.json`、入力の原本は `request.json`） |
| `channel/` | チャンネルの軸と見た目の設定（このジョブ用の写し） |
| `plan/script.md` | 台本 |
| `plan/talk-memo.md` | 収録中に見るメモ |
| `plan/edit.json` | 編集計画（カット・字幕・図解・チャプター）。編集の正本 |
| `recording/` | 収録したファイルを置いてもよい場所（git には入りません）。パスを渡すだけでも構いません |
| `design/` | デザインシステム（決まり `DESIGN.md`、値 `tokens.json`、部品ごとの仕様） |
| `kit/` / `overlays/` | 図解の部品 / この動画専用の図解 |
| `output/` | preview.mp4、final.mp4、静止画 |
| `reports/` | 検査結果、本人の確認、納品メモ |
| `publish/` | タイトル・概要欄・チャプター |

## 利用条件

- レンダーには Remotion を使います。Remotion は個人と小さな会社では無料ですが、一定以上の規模の会社での利用には別の条件があります（https://www.remotion.dev/license ）。
- 同梱フォント（Noto Sans JP、Inter Tight）は SIL Open Font License 1.1 です（`public/fonts/OFL-*.txt`）。
