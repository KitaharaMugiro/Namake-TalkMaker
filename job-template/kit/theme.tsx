// Shared look of the kit. The values come from channel/style.json, so the
// channel's look is changed there, not here.
import type { CSSProperties, ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import styleJson from "../channel/style.json";
import { parseEmphasis } from "../lib/captions.mjs";

export const colors = styleJson.colors;
export const fontFamily = `"${styleJson.font.family}", "Hiragino Sans", sans-serif`;

/** "#1F6F5C" -> "31, 111, 92", for rgba(). */
export const hexToRgb = (hex: string): string => {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)).join(", ");
};

export type Layout = "over" | "side" | "full" | "solo";

/** The rectangle a diagram may draw in, and how much of it to leave clear. */
export type Area = {
  width: number;
  height: number;
  /** 1 at 1080p. Multiply every pixel size by this. */
  scale: number;
  /** Height at the bottom that belongs to the captions. */
  safeBottom: number;
  layout: Layout;
};

export type OverlayProps<P> = { props: P; area: Area; durationInFrames: number };

/** 0 -> 1 as the element arrives. `delay` is in frames. */
export const useEnter = (delay = 0, damping = 200): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping } });
};

/** 1 -> 0 over the last frames of an overlay, for elements that should leave early. */
export const useExit = (durationInFrames: number, frames = 8): number => {
  const frame = useCurrentFrame();
  return interpolate(frame, [durationInFrames - frames, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
};

/** Text with `*emphasis*` drawn in the accent colour. */
export const Emphasis = ({ text, color = colors.accent }: { text: string; color?: string }) => (
  <>
    {(parseEmphasis(text) as { text: string; em: boolean }[]).map((run, index) => (
      <span key={index} style={run.em ? { color } : undefined}>
        {run.text}
      </span>
    ))}
  </>
);

/** A diagram's frame: padding, the caption band kept clear, an optional title. */
export const Board = ({ area, title, children }: { area: Area; title?: string; children: ReactNode }) => {
  const s = area.scale;
  const enter = useEnter(0);
  const box: CSSProperties = {
    position: "absolute",
    inset: 0,
    padding: `${64 * s}px ${72 * s}px ${area.safeBottom}px`,
    display: "flex",
    flexDirection: "column",
    color: colors.ink,
    fontFamily,
  };
  return (
    <div style={box}>
      {title ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18 * s,
            fontSize: 40 * s,
            fontWeight: 800,
            lineHeight: 1.25,
            marginBottom: 28 * s,
            opacity: enter,
            transform: `translateY(${(1 - enter) * 12 * s}px)`,
            // Leave the top-right corner to the speaker's small picture.
            maxWidth: area.layout === "full" ? "74%" : "100%",
          }}
        >
          <span style={{ width: 12 * s, height: 44 * s, background: colors.accent, flexShrink: 0 }} />
          <span>
            <Emphasis text={title} />
          </span>
        </div>
      ) : null}
      <div style={{ position: "relative", flex: 1, minHeight: 0 }}>{children}</div>
    </div>
  );
};
