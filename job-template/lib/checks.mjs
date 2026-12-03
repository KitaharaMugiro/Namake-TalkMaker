// Gates and advice for a talk job.
//
// A GATE decides pass or fail. Something is a gate only when it can be judged
// objectively AND the viewer is harmed if it is wrong: unreadable captions, a
// diagram that never appears, a final file that does not match the plan or is
// too quiet to hear, music without a licence record (the video gets muted or
// blocked for viewers), a cut that lands inside a word, sound that is out of
// step with the picture.
//
// Whether the person on screen has watched the final file is a step of the
// job (npm run status shows it) and a strong advisory, not a gate.
//
// Everything about taste — pacing, whether a cut feels right, whether the
// talk is interesting — is ADVICE. Advice is printed and never fails a job.
// Do not turn advice into gates.
//
// Pure: the caller reads the files and passes the data in.

import {
  LAYOUTS,
  buildTimeline,
  formatTimestamp,
  mapRange,
  resolveChapters,
  resolveOverlays,
  toOutFrame,
} from "./timeline.mjs";
import { captionMaxUnits, plainText, visualUnits, wrapCaption } from "./captions.mjs";
import { inspectCuts, profileLevels } from "./levels.mjs";

export const LIMITS = {
  captionMinSeconds: 0.4,
  captionMaxUnitsPerSecond: 16,
  captionFastUnitsPerSecond: 10,
  overlayMinSeconds: 0.8,
  chapterMinCount: 3,
  chapterMinGapSeconds: 10,
  loudnessTarget: -14,
  loudnessTolerance: 1.5,
  truePeakMax: -0.5,
  durationToleranceSeconds: 0.2,
  quietStretchSeconds: 1.2,
  cutRestMinSeconds: 0.3,
  syncOffsetSeconds: 0.04,
  syncDriftSeconds: 0.06,
  syncCorrelation: 0.8,
  stillStretchSeconds: 45,
};

const FILLERS = ["えーと", "えっと", "えー", "あのー", "なんて言うんだろうな", "なんだろうな", "なんか"];
const REVIEW_LINE = /^[-*\s]*本人の通し視聴\s*[:：]\s*済/m;

const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
const at = (seconds) => `${formatTimestamp(seconds)}（素材の${seconds.toFixed(2)}秒）`;

function gate(id, title, problems) {
  return { id, title, ok: problems.length === 0, problems };
}

function checkShape(edit) {
  const problems = [];
  if (!edit || typeof edit !== "object" || Array.isArray(edit)) {
    return ["plan/edit.json がオブジェクトではありません。"];
  }
  for (const key of ["keep", "captions", "overlays", "chapters"]) {
    if (edit[key] !== undefined && !Array.isArray(edit[key])) {
      problems.push(`${key} は配列にしてください。`);
    }
  }
  const ranged = [
    ["keep", edit.keep],
    ["captions", edit.captions],
    ["overlays", edit.overlays],
  ];
  for (const [key, list] of ranged) {
    (Array.isArray(list) ? list : []).forEach((item, index) => {
      if (!isNumber(item?.start) || !isNumber(item?.end)) {
        problems.push(`${key}[${index}] の start と end は数値（素材の秒）にしてください。`);
      } else if (item.end <= item.start) {
        problems.push(`${key}[${index}] は end が start より後になっていません。`);
      }
    });
  }
  (Array.isArray(edit.captions) ? edit.captions : []).forEach((caption, index) => {
    if (typeof caption?.text !== "string" || caption.text.trim() === "") {
      problems.push(`captions[${index}] に text がありません。`);
    }
  });
  (Array.isArray(edit.chapters) ? edit.chapters : []).forEach((chapter, index) => {
    if (!isNumber(chapter?.at) || typeof chapter?.title !== "string" || chapter.title.trim() === "") {
      problems.push(`chapters[${index}] には at（素材の秒）と title が必要です。`);
    }
  });
  return problems;
}

function checkKeep(edit, source) {
  const problems = [];
  const keep = (Array.isArray(edit.keep) ? edit.keep : []).filter(
    (range) => isNumber(range?.start) && isNumber(range?.end),
  );
  const sorted = [...keep].sort((a, b) => a.start - b.start);
  sorted.forEach((range, index) => {
    if (range.start < 0) problems.push(`keep の ${range.start} 秒は0より前です。`);
    if (source?.ingested && range.end > source.duration + 0.05) {
      problems.push(
        `keep の ${range.end} 秒は素材の長さ（${source.duration.toFixed(2)}秒）を超えています。`,
      );
    }
    const next = sorted[index + 1];
    if (next && next.start < range.end - 0.001) {
      problems.push(
        `keep の ${range.start}〜${range.end} 秒と ${next.start}〜${next.end} 秒が重なっています。同じ場面が2回流れます。`,
      );
    }
  });
  return problems;
}

/**
 * Cuts against the sound. A cut edge inside sound chops a word (or a breath
 * in half); that is heard by every viewer, so it is a gate. A range may opt
 * out with "allow_cut_in_sound": true when the cut is deliberate (taking out
 * a retake where the speaker did not pause) and has been listened to.
 */
function checkCuts(timeline, levels, source) {
  const problems = [];
  const tight = [];
  if (timeline.virtual) return { problems, tight };
  if (!levels || !Array.isArray(levels.db) || !source?.sync) {
    problems.push("音の大きさの記録（work/levels.json）か、音と映像の時刻合わせの記録がありません。古い版で取り込んだジョブです。npm run ingest をやり直してください（そろっていないと、カットが言葉の途中に入ります）。");
    return { problems, tight };
  }
  const profile = profileLevels(levels);
  for (const joint of inspectCuts(timeline, levels, profile)) {
    if (joint.in_sound && !joint.allowed) {
      const where = joint.in_sound === "both" ? `${at(joint.end)} の終わりと ${at(joint.start)} の始まり` : joint.in_sound === "end" ? `${at(joint.end)} の終わり` : `${at(joint.start)} の始まり`;
      problems.push(`${where}が、音の鳴っている最中です（完成動画の${formatTimestamp(joint.out)}）。言葉や息の途中で切れます。区間の端を無音のところへ動かしてください（npm run cuts で前後の音が分かります）。`);
    } else if (!joint.in_sound && joint.rest < LIMITS.cutRestMinSeconds) {
      tight.push(`${formatTimestamp(joint.out)}（間が${joint.rest.toFixed(2)}秒）`);
    }
  }
  return { problems, tight };
}

function checkCaptions(edit, timeline, video, style) {
  const overlap = [];
  const lines = [];
  const speed = [];
  const fast = [];
  const maxUnits = captionMaxUnits(video, style);
  const maxLines = style?.caption?.max_lines ?? 2;
  const captions = (Array.isArray(edit.captions) ? edit.captions : [])
    .filter((c) => isNumber(c?.start) && isNumber(c?.end) && typeof c?.text === "string")
    .sort((a, b) => a.start - b.start);

  // Overlap is judged on what is on screen: a caption inside a cut cannot
  // collide with anything.
  const visible = captions.filter((caption) => mapRange(timeline, caption.start, caption.end).length > 0);
  visible.forEach((caption, index) => {
    const next = visible[index + 1];
    if (!next) return;
    const last = mapRange(timeline, caption.start, caption.end).at(-1);
    const first = mapRange(timeline, next.start, next.end)[0];
    if (first.from < last.to) {
      overlap.push(
        `${at(caption.start)} の字幕「${plainText(caption.text).slice(0, 12)}…」が次の字幕と重なっています。`,
      );
    }
  });

  captions.forEach((caption) => {
    const pieces = mapRange(timeline, caption.start, caption.end);
    if (pieces.length === 0) return; // cut out entirely
    const wrapped = wrapCaption(caption.text, maxUnits);
    if (wrapped.length > maxLines) {
      lines.push(
        `${at(caption.start)} の字幕が${wrapped.length}行になります（上限${maxLines}行、1行は全角${maxUnits}文字まで）。分けてください:「${plainText(caption.text).slice(0, 20)}…」`,
      );
    }
    // What counts is how long the caption is on screen after the cuts.
    const seconds = pieces.reduce((sum, piece) => sum + (piece.to - piece.from), 0) / timeline.fps;
    const units = visualUnits(plainText(caption.text).replaceAll("\n", ""));
    const rate = units / seconds;
    if (seconds < LIMITS.captionMinSeconds || rate > LIMITS.captionMaxUnitsPerSecond) {
      speed.push(
        `${at(caption.start)} の字幕は${seconds.toFixed(2)}秒で全角${units}文字（毎秒${rate.toFixed(1)}文字）。読めません。`,
      );
    } else if (rate > LIMITS.captionFastUnitsPerSecond) {
      fast.push(`${at(caption.start)}（毎秒${rate.toFixed(1)}文字）`);
    }
  });
  return { overlap, lines, speed, fast };
}

function checkOverlays(edit, timeline, components) {
  const problems = [];
  const overlays = Array.isArray(edit.overlays) ? edit.overlays : [];
  overlays.forEach((overlay, index) => {
    const name = overlay?.id ?? `overlays[${index}]`;
    if (typeof overlay?.component !== "string" || !components.includes(overlay.component)) {
      problems.push(
        `${name} の component「${overlay?.component}」がありません。使えるのは ${components.join("・")} です（自作したものは overlays/index.tsx の episodeRegistry に登録します）。`,
      );
    }
    if (overlay?.layout !== undefined && !LAYOUTS.includes(overlay.layout)) {
      problems.push(`${name} の layout は ${LAYOUTS.join("・")} のどれかにしてください。`);
    }
    if (!isNumber(overlay?.start) || !isNumber(overlay?.end)) return;
    if (toOutFrame(timeline, overlay.start) === null) {
      problems.push(
        `${name} の開始（素材の${overlay.start}秒）はカットされた区間にあります。残した区間の中から始めてください。`,
      );
    }
  });
  const resolved = resolveOverlays(timeline, edit);
  for (const overlay of resolved) {
    const seconds = (overlay.to - overlay.from) / timeline.fps;
    if (seconds < LIMITS.overlayMinSeconds) {
      problems.push(`${overlay.id} は完成動画で${seconds.toFixed(2)}秒しか映りません。読めません。`);
    }
  }
  const staged = resolved.filter((overlay) => overlay.layout !== "over");
  staged.forEach((overlay, index) => {
    const next = staged[index + 1];
    if (next && next.from < overlay.to) {
      problems.push(
        `${overlay.id} と ${next.id} が同時に画面を取り合っています（side・full・solo は同時に1つまで）。`,
      );
    }
  });
  return problems;
}

function checkBgm(edit, exists) {
  const bgm = edit.bgm;
  if (!bgm) return [];
  const problems = [];
  if (typeof bgm.file !== "string" || bgm.file === "") {
    problems.push("bgm.file がありません（public/ からの相対パス）。");
  } else if (!exists(`public/${bgm.file}`)) {
    problems.push(`BGM のファイル public/${bgm.file} がありません。`);
  }
  const license = bgm.license ?? {};
  if (!license.source || !(license.terms || license.url)) {
    problems.push(
      "bgm.license に、入手元（source）と利用条件（terms または url）を記録してください。市販の曲は YouTube で検出され、収益や公開範囲に影響します。",
    );
  }
  return problems;
}

function checkChapters(edit, timeline) {
  const declared = Array.isArray(edit.chapters) ? edit.chapters : [];
  if (declared.length === 0) return [];
  const problems = [];
  const chapters = resolveChapters(timeline, edit);
  if (chapters.length < declared.length) {
    problems.push("カットされた区間を指しているチャプターがあります。");
  }
  if (chapters.length < LIMITS.chapterMinCount) {
    problems.push(`チャプターは${LIMITS.chapterMinCount}個以上ないと YouTube で有効になりません。`);
  }
  if (chapters.length > 0 && chapters[0].frame !== 0) {
    problems.push("最初のチャプターは完成動画の 0:00 に置いてください（最初の keep の start と同じ秒）。");
  }
  chapters.forEach((chapter, index) => {
    const next = chapters[index + 1];
    if (next && next.seconds - chapter.seconds < LIMITS.chapterMinGapSeconds) {
      problems.push(
        `「${chapter.title}」と「${next.title}」の間が${LIMITS.chapterMinGapSeconds}秒未満です。YouTube で有効になりません。`,
      );
    }
  });
  return problems;
}

function checkFinal({ final, fingerprint, timeline, video, review }) {
  const file = [];
  const audio = [];
  const sync = [];
  const watched = [];
  if (!final) {
    file.push("output/final.mp4 の記録（reports/final.json）がありません。npm run build を実行してください。");
  } else {
    if (final.fingerprint !== fingerprint) {
      file.push("final.mp4 を作ったあとに編集計画や設定が変わっています。npm run build をやり直してください。");
    }
    const expected = timeline.totalFrames / timeline.fps;
    if (Math.abs(final.duration - expected) > LIMITS.durationToleranceSeconds) {
      file.push(`final.mp4 の長さ（${final.duration}秒）が編集計画（${expected.toFixed(2)}秒）と合いません。`);
    }
    if (final.width !== video.width || final.height !== video.height) {
      file.push(`final.mp4 の解像度が ${final.width}x${final.height} です（設定は ${video.width}x${video.height}）。`);
    }
    if (!final.has_audio) audio.push("final.mp4 に音声がありません。");
    const loudness = final.loudness;
    if (!loudness || !isNumber(loudness.integrated)) {
      audio.push("final.mp4 の音量を測れていません。");
    } else {
      if (Math.abs(loudness.integrated - LIMITS.loudnessTarget) > LIMITS.loudnessTolerance) {
        audio.push(
          `音量が ${loudness.integrated} LUFS です（目標 ${LIMITS.loudnessTarget}±${LIMITS.loudnessTolerance}）。`,
        );
      }
      if (isNumber(loudness.true_peak) && loudness.true_peak > LIMITS.truePeakMax) {
        audio.push(`音が割れる恐れがあります（トゥルーピーク ${loudness.true_peak} dBTP）。`);
      }
    }
  }
  if (final) {
    const match = final.audio_match;
    if (!match || !isNumber(match.offset)) {
      sync.push("完成ファイルの音を編集計画の音と照合した記録がありません。npm run build をやり直してください。");
    } else {
      if (Math.abs(match.offset) > LIMITS.syncOffsetSeconds) {
        sync.push(`完成ファイルの音が、編集計画より${Math.abs(match.offset).toFixed(2)}秒${match.offset > 0 ? "遅れて" : "早く"}鳴っています。口と声がずれ、カットが言葉に食い込みます。`);
      }
      if (isNumber(match.worst_offset) && Math.abs(match.worst_offset) > LIMITS.syncDriftSeconds) {
        sync.push(`完成ファイルの音が途中でずれています（${formatTimestamp(match.worst_at ?? 0)} 付近で${Math.abs(match.worst_offset).toFixed(2)}秒）。`);
      }
      if (isNumber(match.correlation) && match.correlation < LIMITS.syncCorrelation) {
        sync.push(`完成ファイルの音が、編集計画の音と一致しません（一致度 ${match.correlation}）。別の音が入っているか、区間が入れ替わっています。`);
      }
    }
  }
  if (!review || !REVIEW_LINE.test(review)) {
    watched.push(
      "本人がまだ final.mp4 を通しで見ていません（reports/review.md に「本人の通し視聴: 済」が無い）。顔と名前で出す動画なので、公開の前に本人に最後まで見てもらってください。この行は制作エージェントが代わりに書きません。",
    );
  }
  return { file, audio, sync, watched };
}

function collectAdvice({ edit, timeline, source, transcript, silences, levels, cutCheck, script, project, captionCheck }) {
  const advice = [];
  const push = (id, message) => advice.push({ id, message });
  const fps = timeline.fps;
  const outSeconds = timeline.totalFrames / fps;

  if (captionCheck.fast.length > 0) {
    push("captions.fast", `字幕が速い箇所があります: ${captionCheck.fast.slice(0, 5).join("、")}`);
  }

  const captions = (Array.isArray(edit.captions) ? edit.captions : []).filter((c) => isNumber(c?.start));
  if (!timeline.virtual && captions.length > 0) {
    const firstFrame = captions
      .map((caption) => toOutFrame(timeline, caption.start))
      .filter((frame) => frame !== null)
      .sort((a, b) => a - b)[0];
    if (firstFrame !== undefined && firstFrame / fps > 2) {
      push("opening.slow", `最初の言葉まで${(firstFrame / fps).toFixed(1)}秒あります。冒頭の間を詰めると入りが早くなります。`);
    }
  }

  if (!timeline.virtual && Array.isArray(silences)) {
    const quiet = [];
    for (const silence of silences) {
      for (const segment of timeline.segments) {
        const from = Math.max(silence.start, segment.srcStart);
        const to = Math.min(silence.end, segment.srcEnd);
        if (to - from >= LIMITS.quietStretchSeconds) quiet.push(`${at(from)} に${(to - from).toFixed(1)}秒`);
      }
    }
    if (quiet.length > 0) {
      push("keep.quiet", `残した区間の中に無音があります（${quiet.length}か所）: ${quiet.slice(0, 5).join("、")}。間として残すならそのままで構いません。`);
    }
  }

  if (cutCheck.tight.length > 0) {
    push("keep.tight", `カットのあとの間がほとんど残っていない継ぎ目があります（${cutCheck.tight.length}か所）: ${cutCheck.tight.slice(0, 6).join("、")}。息つぎまで詰めると、畳みかけるように聞こえます。言い直しを切った所ならそのままで構いません。`);
  }

  // Word times from a transcript are approximate; with the levels at hand the
  // cut gate above is the reliable check, so this only runs without them.
  const words = levels ? [] : (transcript?.segments ?? []).flatMap((segment) => segment.words ?? []);
  if (!timeline.virtual && words.length > 0) {
    const inside = [];
    const edges = timeline.segments.flatMap((segment) => [segment.srcStart, segment.srcEnd]);
    for (const edge of edges) {
      if (edge <= 0.05 || edge >= timeline.sourceDuration - 0.05) continue;
      const word = words.find((w) => w.start + 0.06 < edge && edge < w.end - 0.06);
      if (word) inside.push(`${at(edge)}「${word.text}」`);
    }
    if (inside.length > 0) {
      push("keep.midword", `言葉の途中で切れているかもしれないカットがあります: ${inside.slice(0, 6).join("、")}。音で確かめてください（文字起こしの時刻は目安です）。`);
    }
  }

  const keptText = captions
    .filter((caption) => toOutFrame(timeline, caption.start) !== null)
    .map((caption) => plainText(caption.text))
    .join("");
  if (keptText.length > 200) {
    let count = 0;
    for (const filler of FILLERS) count += keptText.split(filler).length - 1;
    const per1000 = (count / keptText.length) * 1000;
    if (per1000 > 12) {
      push("talk.fillers", `つなぎ言葉（えー・なんだろうな・なんか等）が${count}回残っています。口ぐせは人柄なので全部は消さず、言い直しの手前だけ切るのが目安です。`);
    }
  }

  const staged = resolveOverlays(timeline, edit);
  if (!timeline.virtual && outSeconds > LIMITS.stillStretchSeconds) {
    const still = [];
    let cursor = 0;
    for (const overlay of [...staged, { from: timeline.totalFrames, to: timeline.totalFrames }]) {
      const gap = (overlay.from - cursor) / fps;
      if (gap >= LIMITS.stillStretchSeconds) {
        still.push(`${formatTimestamp(cursor / fps)}〜${formatTimestamp(overlay.from / fps)}`);
      }
      cursor = Math.max(cursor, overlay.to);
    }
    if (still.length > 0) {
      push("picture.still", `顔だけの画が${LIMITS.stillStretchSeconds}秒以上続く区間があります: ${still.slice(0, 6).join("、")}。話が具体的なら顔だけで十分なので、考え方の話のところだけ図や一言を足すか検討してください。`);
    }
  }

  const target = Number(project?.length_target_min);
  if (!timeline.virtual && target > 0) {
    const minutes = outSeconds / 60;
    if (minutes > target * 1.4 || minutes < target * 0.5) {
      push("length", `完成尺は${minutes.toFixed(1)}分です（目安${target}分）。目安は合否ではありません。`);
    }
  }

  if (typeof script === "string" && script.includes("（ここに")) {
    push("script.placeholder", "plan/script.md に「（ここに…）」の空欄が残っています。本人の言葉で埋めるところです。");
  }
  for (const note of source?.advisories ?? []) push("source", note);
  return advice;
}

/**
 * Run every check.
 * @param input.stage "plan" (default) or "final"
 */
export function runChecks(input) {
  const { project, style, source, transcript, silences, levels, script, review, final, fingerprint } = input;
  const edit = input.edit ?? {};
  const stage = input.stage === "final" ? "final" : "plan";
  const components = input.components ?? [];
  const exists = input.exists ?? (() => false);
  const video = project.video;

  const shape = checkShape(edit);
  const gates = [gate("edit.shape", "編集計画の形", shape)];
  let advisories = [];
  let timeline = null;

  if (shape.length === 0) {
    timeline = buildTimeline(edit, source, video.fps);
    const captionCheck = checkCaptions(edit, timeline, video, style);
    gates.push(gate("keep.ranges", "残す区間", checkKeep(edit, source)));
    const cutCheck = checkCuts(timeline, levels, source);
    if (!timeline.virtual) gates.push(gate("keep.cuts", "カットが言葉を切っていない", cutCheck.problems));
    gates.push(gate("captions.overlap", "字幕の重なり", captionCheck.overlap));
    gates.push(gate("captions.lines", "字幕が画面に収まる", captionCheck.lines));
    gates.push(gate("captions.speed", "字幕が読める速さ", captionCheck.speed));
    gates.push(gate("overlays", "図解・テロップが映る", checkOverlays(edit, timeline, components)));
    gates.push(gate("bgm.license", "BGMの利用条件の記録", checkBgm(edit, exists)));
    advisories = collectAdvice({ edit, timeline, source, transcript, silences, levels, cutCheck, script, project, captionCheck });

    if (stage === "final") {
      const problems = source?.ingested ? [] : ["収録素材が取り込まれていません（npm run ingest）。"];
      gates.push(gate("source", "収録素材", problems));
      gates.push(gate("chapters", "チャプターが YouTube で有効になる", checkChapters(edit, timeline)));
      const finalCheck = checkFinal({ final, fingerprint, timeline, video, review });
      gates.push(gate("final.file", "完成ファイルが編集計画と一致", finalCheck.file));
      gates.push(gate("final.audio", "完成ファイルの音", finalCheck.audio));
      gates.push(gate("final.sync", "完成ファイルの音が編集計画と時刻で一致", finalCheck.sync));
      for (const message of finalCheck.watched) advisories.push({ id: "final.watched", message });
    } else if (Array.isArray(edit.chapters) && edit.chapters.length > 0) {
      const problems = checkChapters(edit, timeline);
      if (problems.length > 0) {
        advisories.push({ id: "chapters", message: `チャプター（完成時に合否になります）: ${problems.join(" ")}` });
      }
    }
  }

  return {
    stage,
    verdict: gates.every((entry) => entry.ok) ? "pass" : "fail",
    duration_sec: timeline ? Math.round((timeline.totalFrames / timeline.fps) * 100) / 100 : null,
    virtual: timeline ? timeline.virtual : null,
    gates,
    advisories,
  };
}
