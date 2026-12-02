import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, radius, space, type } from "../kit/theme";
import { chapters, overlays, style } from "./data";

const SECONDS = 3.5;
const staged = overlays.filter((overlay) => overlay.layout !== "over");

// A small tag at the top left when a chapter begins. Skipped while a diagram
// owns the screen, and for the very first chapter (the video has just started).
export const ChapterTag = () => {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const s = height / 1080;
  if (!style.chapter_tag) return null;
  const index = chapters.findIndex((chapter) => chapter.frame > 0 && frame >= chapter.frame && frame < chapter.frame + SECONDS * fps);
  if (index < 0) return null;
  if (staged.some((overlay) => frame >= overlay.from - 6 && frame < overlay.to)) return null;
  const chapter = chapters[index];
  const local = frame - chapter.frame;
  const total = SECONDS * fps;
  const show = interpolate(local, [0, 8, total - 8, total], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const disc = space[5] * s;
  return (
    <div
      style={{
        position: "absolute",
        left: space[6] * s,
        top: space[5] * s,
        display: "flex",
        alignItems: "center",
        gap: space[2] * s,
        padding: `${space[1] * s}px ${space[4] * s}px ${space[1] * s}px ${space[1] * s}px`,
        background: colors.paper,
        color: colors.ink,
        borderRadius: radius.pill,
        opacity: show,
        transform: `translateX(${(1 - show) * -space[3] * s}px)`,
        willChange: "transform",
      }}
    >
      <div style={{ width: disc, height: disc, borderRadius: "50%", background: colors.key, color: colors["on-key"], display: "flex", alignItems: "center", justifyContent: "center", ...type("label", s), letterSpacing: "0", lineHeight: 1 }}>{index + 1}</div>
      <div style={type("label", s)}>{chapter.title}</div>
    </div>
  );
};
