# 動画作成ガイド

Codex の「動画作成」で、作りたい動画をそのまま伝えてください。たとえば「商品を回転させる15秒の縦型広告を作って。ナレーションはなしで」と頼めます。収録した動画を編集する場合は、素材のパスも添えてください。

[公開サイト](https://kitaharamugiro.github.io/Namake-TalkMaker/)からダウンロードした ZIP を展開し、ジョブのフォルダで `npm run route` を実行すると、依頼に合う道具が表示されます。動画制作アプリや生成モデルは ZIP に含まれません。以下の手順では [Namake-TalkMaker](https://github.com/KitaharaMugiro/Namake-TalkMaker) のルートから作業を始めます。

## 道具を選ぶ

プロジェクトのルートで実行します。

```sh
npm run tools
npm run route -- "収録した対談を切り抜いて、図解と字幕を入れた縦型ショートにする"
npm run route -- "3D商品の広告を日本語ナレーション付きで作る。BGMなし" --json
```

`route` は依頼文に含まれる語と導入状況から工程ごとに使う道具を選び、候補、保留の理由、除外した項目を表示します。文脈によっては「使わない」という指定を見落とすことがあるので、Codex は依頼文と照らし合わせてから作業を始めます。このコマンドだけでは書き出しや外部送信は始まりません。

収録素材の編集では Namake の手順に従い、字幕は本人が話した内容に合わせます。ジョブの中でも同じ環境を使うときは、ルートで `export NAMAKE_STUDIO_HOME="$PWD"` を実行してからジョブに移ってください。`npm run route` はジョブの `request.json` を読みます。台本や文字起こしは選択に使いません。

## 公式リポジトリと動作確認

| 道具 | この Mac で確認した範囲 |
| --- | --- |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | 0.10.85 で HTML、動画、字幕を合成し、MP4 に書き出しました。 |
| [Manim](https://github.com/ManimCommunity/manim) | 0.22.1 で楕円の動きを図解しました。 |
| [MoviePy](https://github.com/Zulko/moviepy) | 2.2.1 で映像の長さを読み、ナレーションと効果音を合成しました。 |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | 0.50.0 が Apple GPU を認識しました。ローカル API から単色のテスト画像を保存しました。モデルを使う推論は未確認です。 |
| [Three.js](https://github.com/mrdoob/three.js) | 0.188.0 で立体の輪を描き、カメラを動かして撮影しました。 |
| [Blender MCP](https://github.com/ahujasid/mcp-for-blender) | Blender 5.3.1 と mcp-for-blender 2.7.1 を接続し、初期シーンのカメラ、ライト、立方体を読み取りました。 |
| [Wan2.2](https://github.com/Wan-Video/Wan2.2) | ソースと ComfyUI 用の設定を保存しました。モデルがないため動画生成は保留です。 |
| [OpenCut](https://github.com/OpenCut-app/editor) | [公式 Web 版](https://opencut.app/) に接続できました。素材の読み込みと編集は手動で、書き出しは未確認です。 |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) | 既存の 7.1 で音量を調整し、完成版の全編をデコードしました。 |
| [LosslessCut](https://github.com/mifi/lossless-cut) | Apple Silicon 版 3.70.2 を導入しました。同梱の FFmpeg で再圧縮せずに切り出しました。画面上の編集は未確認です。 |
| [Fish Speech](https://github.com/fishaudio/fish-speech) | ソースを保存し、ローカル API を呼ぶ処理を用意しました。モデルとサーバーは未導入です。 |
| [Chatterbox](https://github.com/resemble-ai/chatterbox) | 多言語モデルの標準音声で日本語を読み上げました。誤読した語はひらがなで録り直しました。開発元は保守を終了しています。 |
| [AudioCraft](https://github.com/facebookresearch/audiocraft) | ソースと MusicGen の呼び出し処理を用意しました。推論環境とモデルは未導入です。 |

## 作業別のコマンド

`npm run video --` に続けて、下表の引数を指定します。ファイル名は例です。出力先には新しい名前を使ってください。

| 引数 | 動作 |
| --- | --- |
| `html jobs/sample/html -o jobs/sample/title.mp4` | HyperFrames でフォルダ内の index.html を書き出します。 |
| `three jobs/phase/scene.js jobs/phase/new.mp4 12 1920 1080 30` | Three.js のシーンを秒数、幅、高さ、fps の指定に合わせて描画します。 |
| `manim -qm jobs/phase/diagram.py Phase` | Manim で図解を描きます。 |
| `moviepy jobs/phase/mix.py` | 編集用の Python スクリプトを実行します。この例ではテスト動画の音声を作り直します。 |
| `voice jobs/phase/narration.txt jobs/phase/new.wav --lines` | Chatterbox が行ごとに new-1.wav などを作ります。 |
| `cut input.mp4 10 5 clip.mp4` | 10秒の位置から5秒分を再圧縮せずに切り出します。キーフレームの位置によって開始点が前後します。 |
| `lossless input.mp4` / `opencut` | LosslessCut で素材を開くか、OpenCut のサイトを開きます。OpenCut に素材は送りません。 |
| `blender` / `scene` | Blender とアドオンを起動します。別のターミナルで scene を実行するとシーンの情報が表示されます。 |
| `comfy` / `workflow graph.json` | ComfyUI を起動し、別のターミナルから API 形式のワークフローを送ります。 |
| `check jobs/phase/output/Phase-Final.mp4` | ffprobe で形式と長さを表示し、FFmpeg で映像と音声を最後までデコードします。 |

Blender は 127.0.0.1 のポート 9876、ComfyUI は 8188 を使います。作業が終わったら Blender を閉じ、ComfyUI を起動したターミナルで Ctrl+C を押してください。Blender のアドオンはこの起動方法で開いたときだけ読み込みます。プロジェクトの MCP 設定は `.codex/config.toml` にあります。外部から受け取ったコードやワークフローは実行前に内容を確認してください。

## 保留中の3件

- Wan2.2 の軽量版を ComfyUI で使う場合も、[公式配布の3ファイル](https://huggingface.co/Comfy-Org/Wan-2.2/tree/main/split_files)で約18.1GB必要です。空き容量を確保してから `.studio/src/ComfyUI/models/` の下に、配布先と同じフォルダ構成で置きます。対象は `diffusion_models/wan2.2_ti2v_5B_fp16.safetensors`、`text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors`、`vae/wan2.2_vae.safetensors` です。ComfyUI の起動後に `npm run video -- wan "映像の説明"` で生成を依頼できます。この Mac での推論速度と互換性は未確認です。
- [Fish Speech の S2-Pro](https://huggingface.co/fishaudio/s2-pro/tree/main) は約11GBです。別途サーバーを用意し、127.0.0.1 のポート 8080 で起動したら `npm run tools -- --fish-local` で応答を確認します。`npm run video -- fish text.txt out.wav` はそのサーバーだけに原稿を送ります。
- AudioCraft の[指定バージョン](https://github.com/facebookresearch/audiocraft/blob/main/requirements.txt)に合う `xformers<0.0.23` の配布パッケージは、この Mac の Python 3.11 では見つかりませんでした。`studio/audio.py` は互換環境とローカルの MusicGen が必要です。商用案件では非商用モデルを除外します。

## 保存場所と利用条件

テスト動画は `jobs/phase/output/Phase-Final.mp4`、制作コードと素材は `jobs/phase/` にあります。映像は12秒、1920×1080、30fps の H.264、音声は48kHz の AAC です。本人の収録や声の複製は使っていません。

`.studio/` にはアプリ、Python の仮想環境、モデル、外部ソースが入っています。これらと `jobs/`、`requests/`、`channel/` は Git の管理対象外です。別の Mac に移すときは、このフォルダのコピーだけで仮想環境を再利用せず、`studio/sources.json`、`studio/package-lock.json` と `studio/*mac.txt` のバージョンを参照して環境を作り直してください。

[Fish Speech](https://github.com/fishaudio/fish-speech#license-notice) はコードとモデルの利用条件を個別に確認してください。[AudioCraft](https://github.com/facebookresearch/audiocraft#license) のコードは MIT、公式のモデルは CC BY-NC 4.0 です。BGM を使うときは曲の出所と利用条件を記録します。
