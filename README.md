# Namake-TalkMaker

顔出しの一人語り動画を作るためのハーネスです。動画1本ぶんの**制作ジョブ**（フォルダ）を作り、その中で制作エージェント（Claude Code など）が、収録した素材からカット・字幕・図解・書き出しまでを進めます。

本人がやるのは、**喋ること**と**見て決めること**だけ、という分担を前提にしています。

- **バージョン**: 0.1.0（最初の版）
- 設計は [Shin-MotionMaker](https://github.com/kokuren333/Shin-MotionMaker)（Apache-2.0）の考え方を参考にしています。コードは流用していません。

**見た目の見本**（字幕と図解をブラウザで再生）: https://kitaharamugiro.github.io/Namake-TalkMaker/

## 流れ

```
request.json ──namake generate──▶ jobs/<slug>/   ← 1本ぶんの制作フォルダ
                                    │
   収録の前   台本を確かめる → トークメモ → 図解の当たり
   収録       本人が喋って recording/ に置く
   収録の後   取り込み → 文字起こし → 下書き → 編集計画 → プレビュー
              → 完成版 → 本人が通しで見る → 公開メモ
```

- 編集の正本は `plan/edit.json` の1ファイルです。カット・字幕・図解・チャプターを「素材の秒」で書くので、カットを変えても字幕や図が言葉からずれません。
- 合否を決める検査は、客観的に判定できて、外すと見る人か本人に実害が出るものだけです（読めない字幕、映らない図、記録のないBGM、本人が見ていない完成版など）。面白さやテンポは助言として出し、合否に入れません。

## 使い方

必要なもの：Node.js 22 以上、ffmpeg。文字起こしには mlx-whisper などが要ります（無ければ、CapCut などで作った字幕を取り込めます）。

```sh
# 1. 自分のチャンネルの軸を書く（最初に一度だけ）
cp -r channel-template channel      # channel/CHANNEL.md と style.json を自分用に書き換える

# 2. 1本ぶんの入力を書く（examples/sample/ が書き方の例。自分のものは requests/ に置く）
# 3. ジョブを作る
node src/cli/main.mjs generate requests/ep001/request.json --out=jobs --human

# 4. ジョブの中で
cd jobs/ep001
npm install
npm run doctor
npm run status      # どこまで進んだか、次に誰が何をするか
```

あとは制作エージェントにそのフォルダを開かせ、「AGENTS.md を読んで進めて」と頼みます。収録の仕方とコマンドは、ジョブの `README.md` にあります。

### request.json

自由記述が中心です。必須は `title` と `slug` だけです。

| 項目 | 内容 |
| --- | --- |
| `title` | 動画のタイトル（仮でよい） |
| `slug` | フォルダ名（半角。例: `ep001-sanpo`） |
| `title_candidates` | タイトルの別案 |
| `theme` | 何の話か、一言 |
| `takeaway` | 見た人が持ち帰るもの |
| `target` | 誰に向けて（無ければチャンネルの軸に従う） |
| `script` / `script_file` | 台本（本文、または request からの相対パス）。無くてもよい |
| `stories` | 本人の具体的な出来事（`"..."` か `{ "label", "note" }`） |
| `instructions` | 動画全体への指示 |
| `length_target_min` | 目安の長さ（分。既定 8） |
| `video` | `{ "width": 1920, "height": 1080, "fps": 30 }` |
| `audio.cleanup` | `off`・`light`（既定）・`denoise` |
| `transcribe.glossary` | 聞き取りを助ける固有名詞 |

### コマンド（リポジトリのルート）

```sh
node src/cli/main.mjs generate <request.json> [--out=jobs] [--force]
node src/cli/main.mjs status <ジョブのフォルダ>
node src/cli/main.mjs doctor
node src/cli/main.mjs version
```

標準出力は JSON の封筒1個（`{ ok, command, result }`）です。`--human` で人が読む形になります。終了コードは 0（成功）、2（使い方・入力の誤り）、3（道具の不足）、4（内部エラー）。`npm link` すると `namake` で呼べます。

`--force` は既存のジョブのハーネス部分（スクリプト・部品・AGENTS.md）だけを更新し、台本・編集計画・収録素材・確認の記録は残します。

## リポジトリの中身

| 場所 | 何か |
| --- | --- |
| `channel-template/` | チャンネルの軸（`CHANNEL.md`）と見た目の設定（`style.json`）のひな形。`channel/` に写して使う。ジョブを作るたびに `channel/` の写しが入る |
| `job-template/` | ジョブのひな形。`AGENTS.md`（制作エージェントへの指示）、スクリプト、図解の部品 |
| `src/` | ジョブを作るコアと CLI（依存なし） |
| `examples/` | 入力の書き方の例（架空の内容） |
| `tests/` / `tools/e2e.mjs` | テスト / 合成した素材での通し確認 |
| `tools/build-site.mjs` / `tools/site/` | 見た目の見本ページ。`main` への push で GitHub Pages に公開される（`.github/workflows/pages.yml`） |

## 自分の内容はリポジトリに入れない

このリポジトリはハーネス（道具）だけを持ちます。次の3つはあなたのもので、`.gitignore` で除外しています。

| 場所 | 何か |
| --- | --- |
| `channel/` | あなたのチャンネルの軸と見た目 |
| `requests/` | 動画ごとの入力（台本を含む） |
| `jobs/` | 作ったジョブ（台本・編集計画・収録素材） |

残したい場合は、別の非公開リポジトリやバックアップに置いてください。

## この版で確かめたこと・確かめていないこと

**確かめたこと**（Linux、Node 22、ffmpeg 6.1、Remotion 4.0.548）

- ジョブの生成、取り込み、字幕ファイルの取り込み、下書き、検査、プレビュー、静止画、完成版（音量そろえ）、完成の検査、公開メモまで、合成した素材で通ること（`node tools/e2e.mjs`）
- 完成の検査が、本人の確認が無いとき・完成後に編集計画が変わったとき・チャプターの間隔が足りないときに、不合格になること

**確かめていないこと**

- **Mac での実行**、および **iPhone・Mac で実際に撮った素材**での取り込み
- **文字起こしの道具（mlx-whisper・whisper・whisper.cpp）の呼び出し**。引数は各道具の仕様に合わせて書いていますが、この環境には道具が無く、実行していません。動かないときは `--import` で字幕ファイルを取り込めます
- HDR で撮った素材（検出して助言を出すだけで、色の変換はしません）
- BGM を入れたレンダー

## まだ無いもの

- 収録そのものの自動化、サムネイル画像の生成、YouTube へのアップロード
- GUI と MCP サーバー（参考にした Shin-MotionMaker にはあります）

## 利用条件

- レンダーに使う Remotion は本体に同梱せず、ジョブが `npm install` で導入します。個人と小さな会社では無料ですが、一定以上の規模の会社での利用には別の条件があります（https://www.remotion.dev/license ）。
- 同梱フォント Noto Sans JP は SIL Open Font License 1.1 です（`job-assets/fonts/OFL.txt`）。
