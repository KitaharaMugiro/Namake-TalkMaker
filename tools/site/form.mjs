// The input form on GitHub Pages. Fill it in, press "ジョブのZIPを生成", and the
// job ZIP is built in the browser with the same core as the CLI and MCP, then
// downloaded. Nothing is sent anywhere.
//
// Bundled by tools/build-site.mjs. job-files.json (the job template and the
// channel template) and the font are served next to this page.

import { buildJobZip, directionCandidates, normalizeRequest } from "../../src/core/index.mjs";

const $ = (id) => document.getElementById(id);
const form = $("form");
const DRAFT_KEY = "namake.form.v1";
const CHANNEL_KEY = "namake.channel.v1";

const storage = {
  get(key) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* nothing to do */
    }
  },
};

const TEXT_FIELDS = ["title", "slug", "theme", "takeaway", "prior_knowledge", "target", "design", "differentiation", "instructions", "script"];
const lines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const radio = (name) => form.querySelector(`input[name=${name}]:checked`)?.value;

// ---- form <-> request ----------------------------------------------------

function readForm() {
  const request = {};
  for (const key of TEXT_FIELDS) {
    const value = $(key).value;
    if (key === "title" || key === "slug") request[key] = value.trim();
    else if (value.trim() !== "") request[key] = value;
  }
  const candidates = lines($("title_candidates").value);
  if (candidates.length) request.title_candidates = candidates;
  const stories = lines($("stories").value).map((line) => {
    const at = line.search(/[：:]/);
    return at > 0 ? { label: line.slice(0, at).trim(), note: line.slice(at + 1).trim() } : line;
  });
  if (stories.length) request.stories = stories;
  const glossary = $("glossary").value.split(/[、,\n]/).map((word) => word.trim()).filter(Boolean);
  if (glossary.length) request.transcribe = { glossary };
  const [width, height] = (radio("frame") ?? "1920x1080").split("x").map(Number);
  request.video = { width, height, fps: Number($("fps").value) };
  const length = Number($("length").value);
  request.length_target_min = $("length").value.trim() === "" || Number.isNaN(length) ? 8 : length;
  request.audio = { cleanup: radio("cleanup") ?? "light" };
  return request;
}

function writeForm(request) {
  for (const key of TEXT_FIELDS) $(key).value = typeof request[key] === "string" ? request[key] : "";
  $("title_candidates").value = (request.title_candidates ?? []).join("\n");
  $("stories").value = (request.stories ?? [])
    .map((story) => (typeof story === "string" ? story : story.note ? `${story.label}：${story.note}` : story.label))
    .join("\n");
  $("glossary").value = (request.transcribe?.glossary ?? []).join("、");
  const video = request.video ?? {};
  const frame = `${video.width ?? 1920}x${video.height ?? 1080}`;
  const frameInput = form.querySelector(`input[name=frame][value="${frame}"]`);
  if (frameInput) frameInput.checked = true;
  $("fps").value = String(video.fps ?? 30);
  $("length").value = String(request.length_target_min ?? 8);
  const cleanup = form.querySelector(`input[name=cleanup][value="${request.audio?.cleanup ?? "light"}"]`);
  if (cleanup) cleanup.checked = true;
  updateSlate();
}

// ---- the slate -----------------------------------------------------------

function updateSlate() {
  const title = $("title").value.trim();
  const slug = $("slug").value.trim();
  $("s-title").textContent = title || "タイトル未入力";
  $("s-title").classList.toggle("empty", !title);
  $("s-slug").textContent = slug ? `${slug}/` : "フォルダ名 未入力";
  $("s-frame").textContent = (radio("frame") ?? "1920x1080").replace("x", "×");
  $("s-fps").textContent = `${$("fps").value}fps`;
  $("s-length").textContent = `${$("length").value || 8}分`;
}

function clap() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const slate = $("slate");
  slate.classList.add("clap");
  setTimeout(() => slate.classList.remove("clap"), 220);
}

// ---- direction drafts ----------------------------------------------------

function showDrafts() {
  const result = directionCandidates({ count: 3 });
  const box = $("drafts");
  box.replaceChildren();
  const note = document.createElement("p");
  note.className = "drafts-note";
  note.textContent = `${result.message}（seed ${result.seed}）`;
  box.append(note);
  result.candidates.forEach((candidate, index) => {
    const article = document.createElement("div");
    article.className = "draft";
    const heading = document.createElement("h4");
    heading.textContent = candidate.name;
    const list = document.createElement("dl");
    for (const pick of candidate.picks) {
      const dt = document.createElement("dt");
      dt.textContent = pick.axis_label;
      const dd = document.createElement("dd");
      dd.textContent = pick.text;
      list.append(dt, dd);
    }
    const add = document.createElement("button");
    add.type = "button";
    add.className = "ghost";
    add.textContent = "デザインの方向性に書き足す";
    add.addEventListener("click", () => {
      const field = $("design");
      field.value = field.value.trim() === "" ? result.formatted[index] : `${field.value.trimEnd()}\n\n${result.formatted[index]}`;
      article.classList.add("added");
      add.textContent = "書き足しました";
      add.disabled = true;
      saveDraft();
      field.focus();
    });
    article.append(heading, list, add);
    box.append(article);
  });
  $("draw").textContent = "別のたたき台を出す";
}

// ---- channel files -------------------------------------------------------

function channelState() {
  const own = storage.get(CHANNEL_KEY) ?? {};
  $("channel-md-state").textContent = own["CHANNEL.md"] ? "覚えている CHANNEL.md を使います" : "ひな形を使います";
  $("channel-style-state").textContent = own["style.json"] ? "覚えている style.json を使います" : "ひな形を使います";
  $("channel-clear").hidden = !own["CHANNEL.md"] && !own["style.json"];
  return own;
}

async function rememberChannelFile(input, name) {
  const file = input.files?.[0];
  if (!file) return;
  const text = await file.text();
  if (name === "style.json") {
    try {
      JSON.parse(text);
    } catch {
      showErrors(["style.json を JSON として読めませんでした。ファイルを確かめてください。"]);
      input.value = "";
      return;
    }
  }
  const own = storage.get(CHANNEL_KEY) ?? {};
  own[name] = text;
  if (!storage.set(CHANNEL_KEY, own)) showErrors(["このブラウザでは覚えておけませんでした。今回の生成には使います。"]);
  sessionChannel[name] = text;
  channelState();
}
const sessionChannel = {};

// ---- generation ----------------------------------------------------------

let templateCache = null;
const base64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function loadTemplate() {
  if (templateCache) return templateCache;
  const [files, font, license] = await Promise.all([
    fetch("job-files.json").then((response) => {
      if (!response.ok) throw new Error(`job-files.json を読めませんでした（${response.status}）`);
      return response.json();
    }),
    fetch("fonts/NotoSansJP-Variable.ttf").then((response) => {
      if (!response.ok) throw new Error(`フォントを読めませんでした（${response.status}）`);
      return response.arrayBuffer();
    }),
    fetch("fonts/OFL.txt").then((response) => response.text()),
  ]);
  templateCache = {
    template: new Map(Object.entries(files.template).map(([path, data]) => [path, base64(data)])),
    channel: new Map(Object.entries(files.channel).map(([path, data]) => [path, base64(data)])),
    fonts: new Map([["NotoSansJP-Variable.ttf", new Uint8Array(font)], ["OFL.txt", license]]),
  };
  return templateCache;
}

function download(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fieldPattern = (name) => new RegExp(`^(transcribe\\.)?${name}(?![a-z_])`);
const FIELD_OF = { title: "title", slug: "slug", theme: "theme", takeaway: "takeaway", prior_knowledge: "prior_knowledge", target: "target", design: "design", differentiation: "differentiation", instructions: "instructions", script: "script", stories: "stories", title_candidates: "title_candidates", glossary: "glossary", length_target_min: "length" };

function markInvalid(errors) {
  for (const element of form.querySelectorAll("[aria-invalid]")) element.removeAttribute("aria-invalid");
  let first = null;
  for (const error of errors) {
    const key = Object.keys(FIELD_OF).find((name) => fieldPattern(name).test(error));
    const element = key ? $(FIELD_OF[key]) : null;
    if (element) {
      element.setAttribute("aria-invalid", "true");
      first ??= element;
    }
  }
  return first;
}

const LABELS = [["title_candidates", "タイトルの別案"], ["length_target_min", "目安の長さ"], ["prior_knowledge", "見る人の前提知識"], ["differentiation", "差別化メモ"], ["instructions", "動画全体への指示"], ["transcribe.glossary", "聞き取りを助ける言葉"], ["takeaway", "理解ゴール"], ["design", "デザインの方向性"], ["stories", "本人の具体的な話"], ["script", "台本"], ["target", "誰に向けて"], ["theme", "何の話か"], ["title", "タイトル"], ["slug", "フォルダ名"]];
const friendly = (error) => {
  for (const [key, label] of LABELS) {
    const pattern = fieldPattern(key.replace("transcribe.", ""));
    if (pattern.test(error)) return error.replace(pattern, label).replace(/^(.+?)（[^）]*）を/, "$1を").replace(/^(\S+?) (は|が)/, "$1$2");
  }
  return error;
};

function showErrors(errors) {
  const box = document.createElement("div");
  box.className = "errors";
  const head = document.createElement("strong");
  head.textContent = errors.length === 1 ? "直すところが1つあります" : `直すところが${errors.length}つあります`;
  const list = document.createElement("ul");
  for (const error of errors) {
    const item = document.createElement("li");
    item.textContent = friendly(error);
    list.append(item);
  }
  box.append(head, list);
  $("status").replaceChildren(box);
}

function showDone(filename, request) {
  const box = document.createElement("div");
  box.className = "done";
  const said = document.createElement("p");
  said.textContent = `${filename} をダウンロードしました。展開すると ${request.slug}/ フォルダが1つできます。`;
  const how = document.createElement("p");
  how.textContent = "制作エージェントへの最初の一言の例：";
  const prompt = document.createElement("pre");
  prompt.textContent = `${request.slug}/ を開いて、AGENTS.md を読んで進めてください。収録した動画は <収録ファイルのパス> にあります。`;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "ghost";
  copy.textContent = "この文をコピー";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(prompt.textContent);
      copy.textContent = "コピーしました";
    } catch {
      copy.textContent = "コピーできませんでした。選択してコピーしてください";
    }
  });
  box.append(said, how, prompt, copy);
  $("status").replaceChildren(box);
}

async function generate(event) {
  event.preventDefault();
  const result = normalizeRequest(readForm());
  if (!result.ok) {
    showErrors(result.errors);
    markInvalid(result.errors)?.focus();
    return;
  }
  markInvalid([]);
  const button = $("generate");
  button.disabled = true;
  button.textContent = "ZIP を作っています…";
  try {
    const sources = await loadTemplate();
    const own = { ...(storage.get(CHANNEL_KEY) ?? {}), ...sessionChannel };
    const channel = new Map(sources.channel);
    for (const [name, text] of Object.entries(own)) if (text) channel.set(name, text);
    const zip = buildJobZip({ request: result.value, template: sources.template, channel, fonts: sources.fonts });
    download(zip.filename, zip.bytes, "application/zip");
    clap();
    showDone(zip.filename, result.value);
  } catch (error) {
    showErrors([`ZIP を作れませんでした：${error.message}。ページを再読み込みしてもう一度試してください。`]);
  } finally {
    button.disabled = false;
    button.textContent = "ジョブのZIPを生成";
  }
}

// ---- request.json in and out ---------------------------------------------

function saveRequest() {
  const request = readForm();
  const name = request.slug && /^[a-z0-9-]+$/.test(request.slug) ? `${request.slug}.request.json` : "request.json";
  download(name, `${JSON.stringify(request, null, 2)}\n`, "application/json");
}

async function loadRequest(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    showErrors([`${file.name} を JSON として読めませんでした。`]);
    return;
  }
  if (raw && typeof raw === "object" && typeof raw.script_file === "string") {
    showErrors([`${file.name} は台本を別ファイル（${raw.script_file}）から読む形です。台本は「ファイルから読み込む」で入れてください。ほかの欄は読み込みました。`]);
    delete raw.script_file;
  } else $("status").replaceChildren();
  writeForm(raw ?? {});
  saveDraft();
}

// ---- draft ---------------------------------------------------------------

let saveTimer = null;
function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    storage.set(DRAFT_KEY, readForm());
  }, 300);
}

function today() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `ep-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

// ---- wire up -------------------------------------------------------------

form.addEventListener("input", () => {
  updateSlate();
  saveDraft();
});
form.addEventListener("change", updateSlate);
form.addEventListener("submit", generate);
$("draw").addEventListener("click", showDrafts);
$("slug-date").addEventListener("click", () => {
  $("slug").value = today();
  updateSlate();
  saveDraft();
});
$("script-file-button").addEventListener("click", () => $("script-file").click());
$("script-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (file) $("script").value = (await file.text()).replace(/\r\n?/g, "\n");
  event.target.value = "";
  saveDraft();
});
$("channel-md").addEventListener("change", (event) => rememberChannelFile(event.target, "CHANNEL.md"));
$("channel-style").addEventListener("change", (event) => rememberChannelFile(event.target, "style.json"));
$("channel-clear").addEventListener("click", () => {
  storage.remove(CHANNEL_KEY);
  for (const key of Object.keys(sessionChannel)) delete sessionChannel[key];
  $("channel-md").value = "";
  $("channel-style").value = "";
  channelState();
});
$("save-request").addEventListener("click", saveRequest);
$("load-request-button").addEventListener("click", () => $("load-request").click());
$("load-request").addEventListener("change", (event) => loadRequest(event.target));
$("reset").addEventListener("click", () => {
  clearTimeout(saveTimer);
  saveTimer = null;
  storage.remove(DRAFT_KEY);
  form.reset();
  $("drafts").replaceChildren();
  $("draw").textContent = "たたき台を出す";
  $("status").replaceChildren();
  markInvalid([]);
  updateSlate();
});

// Do not lose the last keystrokes to the debounce when the page goes away.
addEventListener("pagehide", () => {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    storage.set(DRAFT_KEY, readForm());
  }
});

const draft = storage.get(DRAFT_KEY);
if (draft) writeForm(draft);
channelState();
updateSlate();
