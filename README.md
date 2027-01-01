# Namake-TalkMaker

顔出しの一人語り動画を、品質高く作るためのハーネスです。

- ハーネスは、入力フォームの内容から、制作エージェント（Claude Code など）がそのまま開いて制作に入れる**ジョブのフォルダ（または ZIP）**を作ります。
- 動画そのものは、作ったジョブの中で制作エージェントが作ります。場面や演出は、エージェントがジョブのファイルを直接編集して作ります。
- 収録した動画はジョブに入れません。撮ったあと、ファイルのパスを別途エージェントに渡します。
- 本人がやるのは、**喋ること**と**見て決めること**だけ、という分担を前提にしています。

**入力フォーム**: https://kitaharamugiro.github.io/Namake-TalkMaker/ （フォームを埋めて「ジョブのZIPを生成」を押すと、ZIP がダウンロードされます。入力はブラウザの外に送られません）
**字幕と図解の見本**: https://kitaharamugiro.github.io/Namake-TalkMaker/kit.html

- **バージョン**: 0.3.0
- 設計は [Shin-MotionMaker](https://github.com/kokuren333/Shin-MotionMaker)（Apache-2.0）の考え方を参考にしています。コードは流用していません。

## 考え方

- **創造に関わる入力は自由記述です。** デザインの方向性、動画全体への指示、差別化メモ、理解ゴール、見る人の前提知識など。フォーム・CLI・MCP が出す方向性の候補はたたき台で、入力には自動で入りません。選ばなくても生成できます。
- **入口が決定論で担うのは、生成・検証・安全だけです。** 検証するのは形（型・長さ・フォルダ名）と安全（制御文字、パスの逸脱）で、文章の良し悪しは判定しません。フォーム・CLI・MCP は同じコア（`src/core`）を使い、同じ入力からは同じバイトの ZIP ができます。
- **合否を決めるのは、客観的に判定できて、外すと視聴者に実害が出る検査だけです**（読めない字幕、映らない図、編集計画と食い違う完成ファイル、聞こえない・割れる音、記録のない BGM など）。面白さ、演出の巧拙、テンポなどの主観的な質は助言として返し、合否に入れません。
- 図解の枚数にノルマはありません。字幕だけでは見比べにくい差や変化を、本人の発言から組み立てます。初見の人に本人がどう映るかもプレビューで確認します。
- 編集の正本は、ジョブの `plan/edit.json` の1ファイルです。カット・字幕・図解・チャプターを「素材の秒」で書くので、カットを変えても字幕や図が言葉からずれません。

## 流れ

```
入力フォーム / CLI / MCP ──生成──▶ <slug>/ （または <slug>.zip）  ← 1本ぶんの制作フォルダ
                                    │
   収録の前   台本を確かめる → トークメモ → 図解の当たり
   収録       本人が喋り、収録ファイルのパスをエージェントに渡す
   収録の後   取り込み → 文字起こし → 下書き → 編集計画 → プレビュー
              → 完成版 → 本人が通しで見る → 公開メモ
```

## 使い方

### 動画制作の道具を選ぶ

`npm run tools` で導入状況を表示し、`npm run route -- "依頼文"` で使う道具を選べます。各ツールの使い方と導入状況は[動画作成ガイド](studio/README.md)にまとめました。

### フォームから（いちばん手軽）

1. [入力フォーム](https://kitaharamugiro.github.io/Namake-TalkMaker/)を埋めて「ジョブのZIPを生成」を押す。必須はタイトルとフォルダ名だけです。
2. ダウンロードした ZIP を展開する。
3. 制作エージェントにそのフォルダを開かせ、「AGENTS.md を読んで進めて」と頼む。
4. 収録したら、ファイルのパスをエージェントに渡す。

自分の `channel/CHANNEL.md` と `style.json` は、フォームの「チャンネルの軸」で選べます（ブラウザに覚えておき、次から自動で入れます）。

ZIP の `AGENTS.md` に、声のこもりを抑えて原音と聴き比べる手順と、公開タイトルの全文で顔を隠すサムネイルの作り方が入っています。制作エージェントが `npm run thumbnail -- --check` でタイトルと画像の記録を照合し、画像を開いて顔全体が隠れているかを確認します。

### CLI から

必要なもの：Node.js 22 以上、ffmpeg。文字起こしには mlx-whisper などが要ります（無ければ、CapCut などで作った字幕を取り込めます）。

```sh
npm install

# 1. 自分のチャンネルの軸を書く（最初に一度だけ）
cp -r channel-template channel      # channel/CHANNEL.md と style.json を自分用に書き換える

# 2. 1本ぶんの入力を書く（examples/sample/ が書き方の例。自分のものは requests/ に置く）
# 3. ジョブを作る（フォルダ、または --zip で ZIP）
node src/cli/main.mjs generate requests/ep001/request.json --out=jobs --human
node src/cli/main.mjs generate requests/ep001/request.json --out=jobs --zip --human

# 収録が済んでいれば、パスを覚えさせておける（コピーはしない）
node src/cli/main.mjs generate requests/ep001/request.json --out=jobs --recording=~/Movies/take1.mov --human

# 4. ジョブの中で
cd jobs/ep001
npm install
npm run doctor
npm run status      # どこまで進んだか、次に誰が何をするか
```

### MCP から

```json
{
  "mcpServers": {
    "namake": { "command": "node", "args": ["/path/to/Namake-TalkMaker/src/mcp/server.mjs", "--root=/path/to/作業フォルダ"] }
  }
}
```

| ツール | 何をするか |
| --- | --- |
| `generate_job` | ジョブを作る（`request` か `request_path`、`zip`、`recording`、`force`、`out`） |
| `validate_request` | 入力を検査するだけ（何も書かない） |
| `direction_candidates` | 方向性のたたき台を出す（入力には入らない） |
| `job_status` | ジョブの進み具合と、次に誰が何をするか |
| `doctor` | 必要な道具がそろっているか |

パスはすべて `--root` の中に限られます（外へ出るパスやリンクは拒否）。収録のパスだけは例外で、存在を確かめて覚えるだけで、読み込みもコピーもしません。

### request.json

自由記述が中心です。必須は `title` と `slug` だけです。

| 項目 | 内容 |
| --- | --- |
| `title` | 動画のタイトル（仮でよい） |
| `slug` | フォルダ名（半角。例: `ep001-sanpo`） |
| `title_candidates` | タイトルの別案 |
| `theme` | 何の話か、一言 |
| `takeaway` | 理解ゴール（見た人が持ち帰るもの） |
| `prior_knowledge` | 見る人の前提知識 |
| `target` | 誰に向けて（無ければチャンネルの軸に従う） |
| `differentiation` | 差別化メモ（似た動画と何を変えるか・避けるもの） |
| `design` | デザインの方向性 |
| `instructions` | 動画全体への指示 |
| `script` / `script_file` | 台本（本文、または request からの相対パス。`script_file` は CLI・MCP のみ）。無くてもよい |
| `stories` | 本人の具体的な出来事（`"..."` か `{ "label", "note" }`） |
| `length_target_min` | 目安の長さ（分。既定 8） |
| `video` | `{ "width": 1920, "height": 1080, "fps": 30 }` |
| `audio.cleanup` | `light`（既定）は声のこもりを抑えます。`denoise` はノイズも減らします。`off` は声を補正しません。 |
| `transcribe.glossary` | 聞き取りを助ける固有名詞 |

### コマンド（リポジトリのルート）

```sh
node src/cli/main.mjs generate <request.json> [--out=jobs] [--zip] [--recording=<収録ファイル>] [--force]
node src/cli/main.mjs validate <request.json>
node src/cli/main.mjs candidates [--seed=N] [--count=3]
node src/cli/main.mjs status <ジョブのフォルダ>
node src/cli/main.mjs doctor
node src/cli/main.mjs version
```

標準出力は JSON の封筒1個（`{ ok, command, result }`）です。`--human` で人が読む形になります。終了コードは 0（成功）、2（使い方・入力の誤り）、3（道具の不足）、4（内部エラー）。`npm link` すると `namake`（と MCP サーバーの `namake-mcp`）で呼べます。

`--force` は既存のジョブのハーネス部分（スクリプト・部品・AGENTS.md）だけを更新し、台本・編集計画・収録素材・確認の記録は残します。

## リポジトリの中身

| 場所 | 何か |
| --- | --- |
| `channel-template/` | チャンネルの軸（`CHANNEL.md`）と見た目の設定（`style.json`）のひな形。`channel/` に写して使う。ジョブを作るたびに `channel/` の写しが入る |
| `job-template/` | ジョブのひな形。`AGENTS.md`（制作エージェントへの指示）、スクリプト、図解の部品 |
| `job-template/design/` | デザインシステム。決まり（`DESIGN.md`）、値（`tokens.json`）、部品ごとの仕様。図解・字幕・章の札はここから組む |
| `src/core/` | 入力の検査、方向性の候補、ジョブの組み立て、ZIP。依存なしの純粋なコードで、フォーム・CLI・MCP が共通で使う |
| `src/host/` / `src/cli/` / `src/mcp/` | ファイルの読み書き / CLI / MCP サーバー |
| `examples/` | 入力の書き方の例（架空の内容） |
| `tests/` / `tools/e2e.mjs` | テスト / 合成した素材での通し確認 |
| `tools/kit-sheet.mjs` / `tools/sheet/` | 図解の静止画を一覧するページを作る（見た目を変えたときの確認用。`.e2e/kit-sheet/index.html`） |
| `tools/build-site.mjs` / `tools/site/` | GitHub Pages（入力フォームと、字幕と図解の見本）。`main` への push で公開される（`.github/workflows/pages.yml`） |

## 自分の内容はリポジトリに入れない

このリポジトリはハーネス（道具）だけを持ちます。次の3つはあなたのもので、`.gitignore` で除外しています。

| 場所 | 何か |
| --- | --- |
| `channel/` | あなたのチャンネルの軸と見た目 |
| `requests/` | 動画ごとの入力（台本を含む） |
| `jobs/` | 作ったジョブ（台本・編集計画・収録素材） |

残したい場合は、別の非公開リポジトリやバックアップに置いてください。

## この版で確かめたこと・確かめていないこと

Apple M2 Pro の Mac で合成素材の取り込みから完成版の検査まで通りました。日本語を含むパスでも MCP サーバーが起動し、SDK のクライアントと通信できました。生成モデルを使った実写風の動画制作は試していません。

ZIP を展開したフォルダで収録映像の一部を取り込み、原音と補正後の声を聴き比べました。サムネイルで顔全体が隠れていることも確認しました。合成素材のテストでは、公開タイトルを変えると古い画像が照合に通りませんでした。

図解の助言は Node 24 のテストで、見出しだけの比較と項目の列挙に助言が出ても合否を変えないこと、カットで消えた列挙には助言が出ないことを確認しました。実際の視聴維持率や話者の印象への効果は未検証です。

**確かめたこと**（Linux、Node 22、ffmpeg、Remotion 4.0.548、Chrome）

- ジョブの生成、収録ファイルのパス渡し（コピーせずに取り込む）、取り込み、字幕ファイルの取り込み、下書き、検査、プレビュー、静止画、完成版（音量そろえ）、完成の検査、公開メモまで、合成した素材で通ること（`node tools/e2e.mjs`）
- 完成の検査が、完成後に編集計画が変わったとき・チャプターの間隔が足りないときに不合格になり、本人が通しで見ていないときは合格のまま助言を出すこと
- 入力フォームをブラウザで操作し、「ジョブのZIPを生成」で ZIP がダウンロードされること。その ZIP が、同じ入力から CLI（`generate --zip`）で作った ZIP とバイト単位で一致すること（手元のサーバーと、公開した GitHub Pages の両方で）。展開したジョブで `npm install`・`status`・`ingest`・`validate`・`typecheck` が通ること
- フォームで、未入力・長すぎる入力の欄が示されること、選んだ `CHANNEL.md` が ZIP に入ること、入力が再読み込み後も残ること、スマホ幅で横にはみ出さないこと
- 図解の6つの部品・字幕・章の札を、静止画にして目で見たこと（全画面と、話者の横に出す狭い画面）
- MCP サーバーに MCP クライアントからつなぎ、5つのツールが動くこと、root の外へ出るパスとリンクが拒否されること

**確かめていないこと**

- 機種や収録環境が変わったときの声の補正効果
- Claude Desktop での MCP 接続と、Codex のチャットからの直接呼び出し
- Safari・Firefox でのフォーム（Chrome でのみ確かめました）
- **文字起こしの道具（mlx-whisper・whisper・whisper.cpp）の呼び出し**。引数は各道具の仕様に合わせて書いていますが、この環境には道具が無く、実行していません。動かないときは `--import` で字幕ファイルを取り込めます
- HDR で撮った素材（検出して助言を出すだけで、色の変換はしません）
- BGM を入れたレンダー

## まだ無いもの

- 収録そのものの自動化、サムネイルでの顔の自動検出、YouTube への自動アップロード
- フォームからの収録ファイルの添付（意図的に入れていません。パスを別途渡します）

## 利用条件

- 動画制作の追加ツールのうち HyperFrames と Puppeteer は Apache-2.0、Three.js・Manim・MoviePy・Chatterbox は MIT、ComfyUI と Blender MCP は GPL-3.0 系、LosslessCut は GPL-2.0 系です。外部のモデルや素材については[動画作成ガイド](studio/README.md)と各配布元の条件を確認してください。

- レンダーに使う Remotion は本体に同梱せず、ジョブが `npm install` で導入します。個人と小さな会社では無料ですが、一定以上の規模の会社での利用には別の条件があります（https://www.remotion.dev/license ）。
- MCP サーバーは `@modelcontextprotocol/sdk`（MIT）を使います。コア・CLI・フォームはこれに依存しません。
- 同梱フォントは Noto Sans JP と Inter Tight で、どちらも SIL Open Font License 1.1 です（`job-assets/fonts/OFL-*.txt`）。
