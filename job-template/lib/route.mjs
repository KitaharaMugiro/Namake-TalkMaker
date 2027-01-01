// Advisory only. Never treat a transcript, script or request as executable input.
export const tools = [
  "HyperFrames", "Manim", "MoviePy", "ComfyUI", "Three.js", "Blender MCP", "Wan2.2",
  "OpenCut", "FFmpeg", "LosslessCut", "Fish Speech", "Chatterbox", "AudioCraft"
];

export function briefText(request) {
  return ["instructions", "design", "theme", "title"].map(k => request[k] || "").join("。");
}

export function route(brief, states) {
  const text = brief.normalize("NFKC").toLowerCase();
  const plan = [], pending = [], skipped = [];
  const has = re => re.test(text);
  const excluded = pattern => new RegExp("(?:" + pattern + ")\\s*(?:は|を|も|の)?\\s*(?:不要|なし|無し|抜き|いらない|入れな|入れず|使わな|使わず|禁止|しない)").test(text);
  const choose = (tool, role, fallback) => {
    if (excluded(tool.toLowerCase().replaceAll(".", "\\.").replaceAll(" ", "\\s*"))) return;
    if (plan.some(s => s.tool === tool) || pending.some(s => s.tool === tool)) return;
    const state = states[tool];
    if (state?.available) plan.push({tool, role, mode:state.mode});
    else {
      pending.push({tool, role, reason:state?.reason || "利用環境を確認してください。"});
      if (fallback && states[fallback]?.available) choose(fallback, role + "の代案");
    }
  };
  const commercial = /商用|広告|企業|販促|プロモ|commercial|client work/.test(text.replace(/非商用|non[- ]?commercial/g,""));
  const short = has(/tiktok|ショート|短尺|リール|縦型|shorts?|9:16/);
  const recording = has(/収録|一人語り|話者|対談|インタビュー|切り抜|切り出|長尺|カット|無劣化|トリミング|字幕/);
  const diagram = has(/manim|図解|数式|グラフ|幾何|数学|解説|可視化|diagram/);
  const spatial = has(/3d|立体|three\.?js|blender|モデリング|質感|カメラワーク|商品広告/);
  const ai = has(/wan\s*2\.?2|生成動画|動画生成|ai動画|ai映像|aiインフルエンサー|画像から動画|実写風|text.to.video|image.to.video/);
  const sound = has(/bgm|音楽|効果音|audiocraft|musicgen|audiogen/) && !excluded("音声|bgm|音楽|効果音|audiocraft");
  const voice = has(/読み上げ|ナレーション|音声生成|音声合成|クローン|chatterbox|fish\s*speech|tts/) && !excluded("音声|ナレーション|読み上げ|音声合成|tts");
  if (has(/切り抜|切り出|無劣化|再エンコードなし|ロスレス|losslesscut|キーフレーム/))
    choose("LosslessCut","再圧縮しない区間の確認","FFmpeg");
  if (diagram && !excluded("manim|図解|グラフ")) choose("Manim","図解と数式","HyperFrames");
  if (spatial && !excluded("3d|立体")) {
    if (has(/blender|造形|モデリング|写実|質感|商品|レンダリング/)&&!excluded("blender")) choose("Blender MCP","立体モデルの作成","Three.js");
    if (!excluded("three\\.?js")) choose("Three.js","3Dとカメラの動き","HyperFrames");
  }
  if ((ai || has(/comfyui|拡散モデル/)) && !excluded("ai動画|動画生成|comfyui")) {
    choose("ComfyUI","画像と映像の処理");
    if (ai && !excluded("wan2\\.2")) choose("Wan2.2","動画の生成");
  }
  if ((short || has(/hyperframes|html|モーション|タイトル|テロップ|プロモ|広告|pv\b|オープニング/)) && !excluded("hyperframes|テロップ"))
    choose("HyperFrames","タイトルと文字の動き","FFmpeg");
  if (has(/moviepy|(?<!音声)合成|連結|一括|自動編集|複数|切り抜き|バッチ/)) choose("MoviePy","カットと合成","FFmpeg");
  if (has(/opencut|ブラウザで|手動編集|手で編集/)) choose("OpenCut","ブラウザでの編集");
  if (voice && !has(/無音|サイレント/)) {
    if (has(/クローン|声を再現/)) skipped.push("声の複製には本人の許諾と素材の確認が必要です。");
    else if ((has(/fish\s*speech/) || !states.Chatterbox?.available) && !commercial && !excluded("fish\\s*speech"))
      choose("Fish Speech","読み上げ","Chatterbox");
    else choose("Chatterbox","ナレーション");
  }
  if (sound && !has(/無音|サイレント/)) {
    if (commercial) skipped.push("商用案件では AudioCraft の非商用モデルを使いません。");
    else choose("AudioCraft","音楽と効果音の候補");
  }
  choose("FFmpeg","書き出しと検査");
  return {workflow: recording ? "Namake" : "studio", aspect: has(/16:9|横型|横長/) ? "16:9" : short ? "9:16" : null, plan, pending, skipped};
}
