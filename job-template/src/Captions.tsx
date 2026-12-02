import { useCurrentFrame, useVideoConfig } from "remotion";
import { captionMaxUnits, wrapCaption } from "../lib/captions.mjs";
import { captions, overlays, style, video } from "./data";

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
        gap: 6 * s,
        // Captions change every few seconds. Keeping them on their own
        // compositing layer stops a removed caption from reappearing for a
        // single frame in the final render.
        willChange: "transform",
        isolation: "isolate",
      }}
    >
      {lines.map((runs, index) => (
        <div
          key={`${caption.index}-${index}`}
          style={{
            background: style.colors.ink,
            color: style.colors.paper,
            fontSize: style.caption.font_size * s,
            fontWeight: 800,
            lineHeight: 1.25,
            padding: `${6 * s}px ${24 * s}px ${10 * s}px`,
            whiteSpace: "nowrap",
          }}
        >
          {runs.map((run, runIndex) => (
            <span key={runIndex} style={run.em ? { color: style.colors.accent } : undefined}>
              {run.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};
