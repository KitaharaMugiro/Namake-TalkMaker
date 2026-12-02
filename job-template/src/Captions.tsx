import { useCurrentFrame, useVideoConfig } from "remotion";
import { captionMaxUnits, wrapCaption } from "../lib/captions.mjs";
import { colors, emphasis, fontFamily, radius, space } from "../kit/theme";
import { captions, overlays, style, video } from "./data";

// The edge for the older "outline" look: a ring of shadows around each glyph.
const edge = (width: number): string =>
  Array.from({ length: 16 }, (_, index) => {
    const angle = (index / 16) * Math.PI * 2;
    return `${(Math.cos(angle) * width).toFixed(2)}px ${(Math.sin(angle) * width).toFixed(2)}px 0 #0D1014`;
  }).join(", ");

const maxUnits = captionMaxUnits(video, style) as number;
const hiding = overlays.filter((overlay) => overlay.captions === "hide");

type Run = { text: string; em: boolean };

export const Captions = () => {
  const frame = useCurrentFrame();
  const { height, width } = useVideoConfig();
  const s = height / 1080;
  const caption = captions.find((entry) => frame >= entry.from && frame < entry.to);
  if (!caption) return null;
  if (hiding.some((overlay) => frame >= overlay.from && frame < overlay.to)) return null;
  const lines = wrapCaption(caption.text, maxUnits) as Run[][];
  const fontSize = style.caption.font_size * s;
  // "cushion" (the design system's caption): ink on a block of paper, no edge,
  // no shadow. "outline" and "box" stay for jobs made before it.
  const look = style.caption.style ?? "box";
  const text = (runs: Run[]) =>
    runs.map((run, runIndex) => (
      <span key={runIndex} style={run.em ? (look === "cushion" ? emphasis : { color: "#FFD43B" }) : undefined}>
        {run.text}
      </span>
    ));
  const base = { fontFamily, fontSize, fontWeight: 700, lineHeight: 1.5, letterSpacing: "0.02em", whiteSpace: "nowrap" as const };
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        width,
        bottom: height * style.caption.bottom,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: (look === "box" ? 6 : 0) * s,
        // Captions change every few seconds. Keeping them on their own
        // compositing layer stops a removed caption from reappearing for a
        // single frame in the final render.
        willChange: "transform",
        isolation: "isolate",
      }}
    >
      {look === "cushion" ? (
        <div key={caption.index} style={{ ...base, background: colors.paper, color: colors.ink, borderRadius: radius.sm * s, padding: `${space[2] * s}px ${space[4] * s}px ${(space[2] + 2) * s}px`, textAlign: "center" }}>
          {lines.map((runs, index) => (
            <div key={index}>{text(runs)}</div>
          ))}
        </div>
      ) : (
        lines.map((runs, index) => (
          <div
            key={`${caption.index}-${index}`}
            style={
              look === "outline"
                ? { ...base, lineHeight: 1.25, color: "#FFFFFF", textShadow: edge(fontSize * 0.07) }
                : { ...base, lineHeight: 1.25, background: colors.ink, color: colors["on-key"], padding: `${6 * s}px ${24 * s}px ${10 * s}px` }
            }
          >
            {text(runs)}
          </div>
        ))
      )}
    </div>
  );
};
