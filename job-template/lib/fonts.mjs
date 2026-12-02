// Which font files a job loads, read from channel/style.json.
//
//   "fonts": {
//     "latin": { "family": "Inter Tight",  "files": { "100 900": "fonts/a.ttf" } },
//     "text":  { "family": "Noto Sans JP", "files": { "100 900": "fonts/b.ttf" } }
//   }
//
// text is the Japanese face. latin, when present, comes first in the stack,
// so letters and figures are drawn with it and everything else with text.
// A style written for an older job has only "font": { family, file }.
//
// Pure: no Node, no DOM.

function roles(style) {
  if (style?.fonts?.text) return style.fonts;
  return { text: { family: style?.font?.family ?? "sans-serif", files: style?.font?.file ? { "100 900": style.font.file } : {} } };
}

/** The CSS font-family for everything on screen. */
export function fontStack(style) {
  const set = roles(style);
  return `${[set.latin?.family, set.text.family].filter(Boolean).map((family) => `"${family}"`).join(", ")}, "Hiragino Sans", system-ui, sans-serif`;
}

/** Every face to load: [{ family, file, weight, style }], without duplicates. */
export function fontFaces(style) {
  const faces = new Map();
  for (const entry of Object.values(roles(style))) {
    for (const [weight, file] of Object.entries(entry?.files ?? {})) {
      faces.set(`${entry.family}|${weight}|${file}`, { family: entry.family, file, weight, style: entry.style ?? "normal" });
    }
  }
  return [...faces.values()];
}
