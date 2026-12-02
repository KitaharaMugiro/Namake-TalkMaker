// The request: what a person (or an agent) writes to start one episode.
// Free text comes first. Nothing here is a menu to pick from.
//
// Pure: no Node, no file access.

const DEFAULTS = {
  title_candidates: [],
  theme: "",
  takeaway: "",
  target: "",
  script: "",
  stories: [],
  instructions: "",
  length_target_min: 8,
  video: { width: 1920, height: 1080, fps: 30 },
  audio: { cleanup: "light" },
  transcribe: { glossary: [] },
};

const KNOWN = ["title", "slug", "script_file", ...Object.keys(DEFAULTS)];
const CLEANUP = ["off", "light", "denoise"];

const isText = (value) => typeof value === "string";
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Validate a request and fill in the defaults.
 * @returns {{ ok: true, value: object } | { ok: false, errors: string[] }}
 */
export function normalizeRequest(raw) {
  const errors = [];
  if (!isObject(raw)) return { ok: false, errors: ["request は JSON のオブジェクトにしてください。"] };

  for (const key of Object.keys(raw)) {
    if (!KNOWN.includes(key)) errors.push(`知らない項目です: ${key}（使えるのは ${KNOWN.join("・")}）`);
  }
  if (!isText(raw.title) || raw.title.trim() === "") errors.push("title（動画のタイトル。仮で構いません）を書いてください。");
  if (!isText(raw.slug) || !/^[a-z0-9][a-z0-9-]{1,60}$/.test(raw.slug)) {
    errors.push("slug（フォルダ名になる半角の名前。例: ep001-sanpo）を、半角の小文字・数字・ハイフンで書いてください。");
  }
  for (const key of ["theme", "takeaway", "target", "script", "instructions"]) {
    if (raw[key] !== undefined && !isText(raw[key])) errors.push(`${key} は文章で書いてください。`);
  }
  if (raw.title_candidates !== undefined && !(Array.isArray(raw.title_candidates) && raw.title_candidates.every(isText))) {
    errors.push("title_candidates は文字列の配列にしてください。");
  }

  const stories = [];
  if (raw.stories !== undefined) {
    if (!Array.isArray(raw.stories)) errors.push("stories は配列にしてください。");
    else {
      raw.stories.forEach((story, index) => {
        if (isText(story)) stories.push({ label: story, note: "" });
        else if (isObject(story) && isText(story.label)) stories.push({ label: story.label, note: isText(story.note) ? story.note : "" });
        else errors.push(`stories[${index}] は文章か、{ "label": "...", "note": "..." } にしてください。`);
      });
    }
  }

  const video = { ...DEFAULTS.video, ...(isObject(raw.video) ? raw.video : {}) };
  for (const key of ["width", "height", "fps"]) {
    if (!Number.isInteger(video[key]) || video[key] <= 0) errors.push(`video.${key} は正の整数にしてください。`);
  }
  if (Number.isInteger(video.width) && Number.isInteger(video.height) && (video.width % 2 !== 0 || video.height % 2 !== 0)) {
    errors.push("video.width と video.height は偶数にしてください（動画の符号化の制約です）。");
  }
  const audio = { ...DEFAULTS.audio, ...(isObject(raw.audio) ? raw.audio : {}) };
  if (!CLEANUP.includes(audio.cleanup)) errors.push(`audio.cleanup は ${CLEANUP.join("・")} のどれかにしてください。`);
  const transcribe = { ...DEFAULTS.transcribe, ...(isObject(raw.transcribe) ? raw.transcribe : {}) };
  if (!(Array.isArray(transcribe.glossary) && transcribe.glossary.every(isText))) {
    errors.push("transcribe.glossary は文字列の配列にしてください（固有名詞など、聞き取りを助ける言葉）。");
  }
  const length = raw.length_target_min ?? DEFAULTS.length_target_min;
  if (!(typeof length === "number" && length > 0)) errors.push("length_target_min は正の数（分）にしてください。");

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title: raw.title.trim(),
      slug: raw.slug,
      title_candidates: raw.title_candidates ?? [],
      theme: raw.theme ?? "",
      takeaway: raw.takeaway ?? "",
      target: raw.target ?? "",
      script: raw.script ?? "",
      stories,
      instructions: raw.instructions ?? "",
      length_target_min: length,
      video,
      audio,
      transcribe,
    },
  };
}
