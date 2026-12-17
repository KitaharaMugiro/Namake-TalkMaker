// Direction candidates: rough starting points for the design field.
//
// They are a draft to react to, never a menu. Nothing is applied to the
// request automatically, and a job can be generated without choosing any.
// The same seed always gives the same candidates, so a person can come back
// to one they saw.
//
// Pure: no Node, no DOM.

export const CANDIDATE_MESSAGE = "方向性のたたき台です。固定の正解ではなく、入力へは自動で入りません。選ばなくてもジョブは作れます。";

export const AXES = [
  {
    id: "tone",
    label: "画の温度",
    options: [
      { id: "plain", label: "素のまま", text: "画は撮ったままに近く、色や飾りを足さない。本人の部屋の空気が残るくらいでよい" },
      { id: "magazine", label: "雑誌のように", text: "余白を広く取り、字幕と図は紙面のように整える。色はアクセント1色に絞る" },
      { id: "documentary", label: "記録映像", text: "無骨に。テロップは事実だけ、装飾的な動きは入れない。間も含めて記録として見せる" },
      { id: "light", label: "軽く明るく", text: "テンポよく軽やかに。字幕の強調を少し多めにして、肩の力の抜けた印象にする" },
    ],
  },
  {
    id: "figures",
    label: "図解の量",
    options: [
      { id: "face", label: "顔が主役", text: "図解は言葉だけでは追いにくい要所に絞る。それ以外は顔と字幕で通す" },
      { id: "chapters", label: "構造を見せる", text: "離れた発言を同じ軸に並べ、差や変化を目で発見できるところを図にする。字幕で伝わるところは顔を残す" },
      { id: "telop", label: "一言テロップ中心", text: "図はほぼ使わず、覚えて帰ってほしい一言を大きなテロップで数か所見せる" },
    ],
  },
  {
    id: "tempo",
    label: "テンポ",
    options: [
      { id: "breath", label: "間を残す", text: "考えている間や言い淀みはなるべく残す。待たされると感じる所だけ切る" },
      { id: "even", label: "ふつう", text: "長い無音と言い直しを切り、口ぐせは人柄として残す" },
      { id: "tight", label: "詰める", text: "無音と言い直しはしっかり切る。ただし出来事を話している所は削らない" },
    ],
  },
  {
    id: "opening",
    label: "冒頭",
    options: [
      { id: "line", label: "一番強い一言から", text: "最初の1秒で、この動画で一番強い一言を言う。挨拶は置かない" },
      { id: "scene", label: "出来事の場面から", text: "本人に起きた出来事の場面から入り、何の話かは後から明かす" },
      { id: "question", label: "問いから", text: "見る人が自分に当てはめられる問いから入る" },
    ],
  },
  {
    id: "color",
    label: "色の使い方",
    options: [
      { id: "one", label: "アクセント1色", text: "強調はアクセント色1つだけ。図もその1色で" },
      { id: "two", label: "自分と世の中の2色", text: "自分の側の色と世の中の側の色を分け、図でも字幕の強調でも同じ使い分けにする" },
      { id: "mono", label: "ほぼ無彩色", text: "白・黒・灰色で組み、アクセント色は1本の動画で数回だけ" },
    ],
  },
];

// mulberry32: small, fast, and the same in every JavaScript engine.
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randomSeed = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0];

export function formatCandidate(candidate) {
  return candidate.picks.map((pick) => `${pick.axis_label}：${pick.text}。`).join("\n");
}

/**
 * @param {{ seed?: number, count?: number }} [input]
 * @returns {{ message: string, seed: number, axes: object[], candidates: object[], formatted: string[] }}
 */
export function directionCandidates(input = {}) {
  const { seed = randomSeed(), count = 3 } = input;
  if (!Number.isSafeInteger(seed) || seed < 0) throw new RangeError("seed は 0 以上の安全な整数にしてください。");
  if (!Number.isInteger(count) || count < 1 || count > 12) throw new RangeError("count は 1〜12 の整数にしてください。");
  const next = random(seed);
  const seen = new Set();
  const candidates = [];
  for (let attempt = 0; candidates.length < count && attempt < count * 20; attempt += 1) {
    const picks = AXES.map((axis) => {
      const option = axis.options[Math.floor(next() * axis.options.length)];
      return { axis: axis.id, axis_label: axis.label, id: option.id, label: option.label, text: option.text };
    });
    const key = picks.map((pick) => pick.id).join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ name: `${picks[0].label}・${picks[1].label}`, picks });
  }
  return {
    message: CANDIDATE_MESSAGE,
    seed,
    axes: AXES.map((axis) => ({ id: axis.id, label: axis.label, options: axis.options.map(({ id, label }) => ({ id, label })) })),
    candidates,
    formatted: candidates.map(formatCandidate),
  };
}
