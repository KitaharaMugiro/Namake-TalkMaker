// The request: what a person (or an agent) writes to start one episode.
// Free text comes first. Nothing here is a menu to pick from, and nothing
// here judges whether the text is good. The checks below are only about
// shape and safety: types, sizes, and a slug that is safe as a folder name.
//
// Pure: no Node, no DOM, no file access. Runs in the browser as well.

export const DEFAULTS = {
  title_candidates: [],
  theme: "",
  takeaway: "",
  prior_knowledge: "",
  target: "",
  differentiation: "",
  design: "",
  instructions: "",
  script: "",
  stories: [],
  length_target_min: 8,
  video: { width: 1920, height: 1080, fps: 30 },
  audio: { cleanup: "light" },
  transcribe: { glossary: [] },
};

// Free-text fields. Each is passed to the job as written.
export const FREE_TEXT = ["theme", "takeaway", "prior_knowledge", "target", "differentiation", "design", "instructions", "script"];

export const KNOWN = ["title", "slug", "script_file", ...Object.keys(DEFAULTS)];
export const CLEANUP = ["off", "light", "denoise"];

// Safety limits. Generous for anything a person would type; they only stop
// a pasted file or a runaway agent from producing a job nobody can open.
export const LIMITS = {
  title: 200,
  text: 100_000, // one free-text field (a long script is ~20,000)
  list: 50, // stories, title candidates, glossary
  item: 2_000,
  total: 400_000, // all text in the request
  video_side: 4096,
  fps: 120,
  length_min: 180,
};

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,60}$/;

const isText = (value) => typeof value === "string";
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
// NUL and other control characters (except tab and newlines) never belong in a request.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const normalizeNewlines = (text) => text.replace(/\r\n?/g, "\n");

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
  if (raw.script_file !== undefined) {
    errors.push("script_file はファイルから読む入口（CLI・MCP）でだけ使えます。台本の本文は script に書いてください。");
  }

  if (!isText(raw.title) || raw.title.trim() === "") errors.push("title（動画のタイトル。仮で構いません）を書いてください。");
  else if (raw.title.length > LIMITS.title) errors.push(`title は ${LIMITS.title} 文字までにしてください。`);
  if (!isText(raw.slug) || !SLUG_PATTERN.test(raw.slug)) {
    errors.push("slug（フォルダ名になる半角の名前。例: ep001-sanpo）を、半角の小文字・数字・ハイフンで2〜61文字にしてください。");
  }

  let total = isText(raw.title) ? raw.title.length : 0;
  const text = (key, value) => {
    if (!isText(value)) {
      errors.push(`${key} は文章で書いてください。`);
      return "";
    }
    if (value.length > LIMITS.text) errors.push(`${key} が長すぎます（${value.length} 文字。${LIMITS.text} 文字まで）。`);
    total += value.length;
    return normalizeNewlines(value);
  };
  const free = {};
  for (const key of FREE_TEXT) free[key] = raw[key] === undefined ? "" : text(key, raw[key]);

  const list = (key, value, toItem) => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      errors.push(`${key} は配列にしてください。`);
      return [];
    }
    if (value.length > LIMITS.list) errors.push(`${key} は ${LIMITS.list} 個までにしてください。`);
    const items = [];
    value.forEach((entry, index) => {
      const item = toItem(entry, index);
      if (item !== null) items.push(item);
    });
    return items;
  };
  const shortText = (key, value) => {
    if (value.length > LIMITS.item) errors.push(`${key} は ${LIMITS.item} 文字までにしてください。`);
    total += value.length;
    return normalizeNewlines(value);
  };

  const title_candidates = list("title_candidates", raw.title_candidates, (entry, index) => {
    if (!isText(entry)) {
      errors.push(`title_candidates[${index}] は文字列にしてください。`);
      return null;
    }
    return shortText(`title_candidates[${index}]`, entry);
  }).filter((entry) => entry.trim() !== "");

  const stories = list("stories", raw.stories, (story, index) => {
    if (isText(story)) return { label: shortText(`stories[${index}]`, story), note: "" };
    if (isObject(story) && isText(story.label)) {
      return {
        label: shortText(`stories[${index}].label`, story.label),
        note: isText(story.note) ? shortText(`stories[${index}].note`, story.note) : "",
      };
    }
    errors.push(`stories[${index}] は文章か、{ "label": "...", "note": "..." } にしてください。`);
    return null;
  }).filter((story) => story.label.trim() !== "" || story.note.trim() !== "");

  const video = { ...DEFAULTS.video, ...(isObject(raw.video) ? raw.video : {}) };
  if (raw.video !== undefined && !isObject(raw.video)) errors.push("video は { width, height, fps } にしてください。");
  for (const key of Object.keys(video)) {
    if (!["width", "height", "fps"].includes(key)) errors.push(`video.${key} は使えません（width・height・fps だけです）。`);
  }
  for (const key of ["width", "height"]) {
    if (!Number.isInteger(video[key]) || video[key] < 16 || video[key] > LIMITS.video_side) {
      errors.push(`video.${key} は 16〜${LIMITS.video_side} の整数にしてください。`);
    } else if (video[key] % 2 !== 0) errors.push(`video.${key} は偶数にしてください（動画の符号化の制約です）。`);
  }
  if (!Number.isInteger(video.fps) || video.fps < 1 || video.fps > LIMITS.fps) errors.push(`video.fps は 1〜${LIMITS.fps} の整数にしてください。`);

  const audio = { ...DEFAULTS.audio, ...(isObject(raw.audio) ? raw.audio : {}) };
  if (raw.audio !== undefined && !isObject(raw.audio)) errors.push("audio は { cleanup, room_tone } にしてください。");
  for (const key of Object.keys(audio)) if (key !== "cleanup" && key !== "room_tone") errors.push(`audio.${key} は使えません（cleanup と room_tone だけです）。`);
  if (audio.room_tone !== undefined && !["auto", "on", "off"].includes(audio.room_tone)) errors.push("audio.room_tone は auto・on・off のどれかにしてください。");
  if (!CLEANUP.includes(audio.cleanup)) errors.push(`audio.cleanup は ${CLEANUP.join("・")} のどれかにしてください。`);

  const transcribeRaw = isObject(raw.transcribe) ? raw.transcribe : {};
  if (raw.transcribe !== undefined && !isObject(raw.transcribe)) errors.push("transcribe は { glossary } にしてください。");
  for (const key of Object.keys(transcribeRaw)) if (key !== "glossary") errors.push(`transcribe.${key} は使えません（glossary だけです）。`);
  const glossary = list("transcribe.glossary", transcribeRaw.glossary, (entry, index) => {
    if (!isText(entry)) {
      errors.push(`transcribe.glossary[${index}] は文字列にしてください（固有名詞など、聞き取りを助ける言葉）。`);
      return null;
    }
    return shortText(`transcribe.glossary[${index}]`, entry).trim();
  }).filter((entry) => entry !== "");

  const length = raw.length_target_min ?? DEFAULTS.length_target_min;
  if (!(typeof length === "number" && Number.isFinite(length) && length > 0 && length <= LIMITS.length_min)) {
    errors.push(`length_target_min は 0 より大きく ${LIMITS.length_min} 以下の数（分）にしてください。`);
  }

  if (total > LIMITS.total) errors.push(`文章が全体で長すぎます（${total} 文字。${LIMITS.total} 文字まで）。`);
  const everything = [raw.title, raw.slug, ...Object.values(free), ...title_candidates, ...glossary, ...stories.flatMap((story) => [story.label, story.note])];
  if (everything.some((value) => isText(value) && CONTROL.test(value))) {
    errors.push("文章に制御文字（NUL など）が入っています。貼り付け元を確かめてください。");
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title: raw.title.trim(),
      slug: raw.slug,
      title_candidates,
      ...free,
      stories,
      length_target_min: length,
      video,
      audio,
      transcribe: { glossary },
    },
  };
}
