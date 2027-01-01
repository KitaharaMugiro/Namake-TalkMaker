// The kit's side of the design system. Rules: design/DESIGN.md. Values:
// design/tokens.json (roles, type scale, spacing, radius, stroke, motion) and
// channel/style.json (the channel's colours and fonts). Components take
// everything from here and write no sizes or colours of their own.
import type { CSSProperties, ReactNode } from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import styleJson from "../channel/style.json";
import tokens from "../design/tokens.json";
import { parseEmphasis } from "../lib/captions.mjs";
import { fontStack } from "../lib/fonts.mjs";

// ---- colour ---------------------------------------------------------------

const channels = (hex: string): number[] => {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
};
export const alpha = (hex: string, opacity: number): string => `rgba(${channels(hex).join(", ")}, ${opacity})`;
/** A colour between two colours. t = 0 gives a, t = 1 gives b. */
export const mixHex = (a: string, b: string, t: number): string => {
  const from = channels(a);
  const to = channels(b);
  return `#${from.map((value, index) => Math.round(value + (to[index] - value) * t).toString(16).padStart(2, "0")).join("")}`;
};

type Role = "canvas" | "paper" | "ink" | "ink-muted" | "line" | "prop" | "prop-shade" | "key" | "on-key";
const given = styleJson.colors as Record<string, string | undefined>;
// A style written before the design system had five colours. They still work:
// its paper becomes the canvas and its self colour the key.
const legacy: Record<string, string | undefined> = given.canvas === undefined ? { canvas: given.paper, paper: undefined, ink: given.ink, "ink-muted": given.muted, key: given.self } : given;
const fallback: Record<Role, string> = {
  canvas: "#F4F2EC", paper: "#FFFFFF", ink: "#242424", "ink-muted": "#6A6B65", line: "#D3D2CB",
  prop: "#E2E0D8", "prop-shade": "#A3A49C", key: "#35483C", "on-key": "#F4F2EC",
};
/** The colour roles of design/tokens.json, with the channel's values. */
export const colors = Object.fromEntries((Object.keys(fallback) as Role[]).map((role) => [role, legacy[role] ?? fallback[role]])) as Record<Role, string>;

// ---- type -----------------------------------------------------------------

export const thumbnail = tokens.thumbnail;

export const fontFamily = fontStack(styleJson) as string;

type StepName = "display" | "headline" | "title" | "telop" | "label" | "caption" | "note";
const steps = Object.fromEntries(tokens.type.scale.map((step) => [step.name, step])) as Record<StepName, (typeof tokens.type.scale)[number]>;

/** The size of a type step in px at scale `s`. */
export const size = (name: StepName, s: number): number => steps[name].size * s;

/** A type step as CSS. `fit` (0..1) shrinks it to fit a box; nothing grows past its step. */
export const type = (name: StepName, s: number, fit = 1): CSSProperties => {
  const step = steps[name];
  return { fontFamily, fontSize: step.size * s * Math.min(1, fit), fontWeight: step.weight, lineHeight: step.lineHeight, letterSpacing: step.tracking };
};

// ---- space, radius, stroke, motion ----------------------------------------

const sized = (list: { name: string; size: number }[], prefix: string) => Object.fromEntries(list.map((entry) => [entry.name.replace(prefix, ""), entry.size]));
/** Spacing steps 1..7 in px at 1080p. Multiply by the scale. */
export const space = sized(tokens.space, "space-") as Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", number>;
/** Corner radii in px at 1080p. Multiply by the scale. */
export const radius = sized(tokens.radius, "radius-") as Record<"sm" | "md" | "lg" | "pill", number>;
/** Line weights in px at 1080p. Multiply by the scale. */
export const stroke = sized(tokens.stroke, "stroke-") as Record<"line" | "feature", number>;
/** Durations in frames. */
export const motion = Object.fromEntries(tokens.motion.tokens.map((entry) => [entry.name, entry.frames])) as Record<"rise" | "fill" | "draw" | "stagger", number>;

const [x1, y1, x2, y2] = tokens.motion.ease;
const EASE = Easing.bezier(x1, y1, x2, y2);

/** 0 -> 1 over `frames`, starting at `delay`, eased. For fills and lines. */
export const useRamp = (delay: number, frames: number = motion.fill): number => {
  const frame = useCurrentFrame();
  return interpolate(frame, [delay, delay + frames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE });
};

/** A card or tile arriving: a small bounce. Returns a style to spread. */
export const usePop = (delay = 0): CSSProperties => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - delay, fps, config: { damping: 13, stiffness: 170 } });
  return { opacity: Math.min(1, Math.max(0, pop * 2.5)), transform: `scale(${0.86 + 0.14 * pop})` };
};

/** Words arriving: up 24px, no bounce. Returns a style to spread. */
export const useRise = (delay = 0, s = 1): CSSProperties => {
  const shown = useRamp(delay, motion.rise);
  return { opacity: shown, transform: `translateY(${(1 - shown) * space[3] * s}px)` };
};

/** 1 -> 0 over the last frames of an overlay. */
export const useExit = (durationInFrames: number, frames = 8): number => {
  const frame = useCurrentFrame();
  return interpolate(frame, [durationInFrames - frames, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
};

// ---- layout ----------------------------------------------------------------

export type Layout = "over" | "side" | "full" | "solo";

/** The rectangle a diagram may draw in, and how much of it to leave clear. */
export type Area = {
  width: number;
  height: number;
  /** 1 at 1080p. Multiply every token by this. */
  scale: number;
  /** Height at the bottom that belongs to the captions. */
  safeBottom: number;
  layout: Layout;
};

export type OverlayProps<P> = { props: P; area: Area; durationInFrames: number };

/** What shows behind everything while layouts change. */
export const backdrop = colors.ink;

/**
 * Where a diagram draws: inside the safe area, below the title, above the
 * captions. The narrow side panel has a smaller safe area; type keeps its size.
 */
export const frame = (area: Area, hasTitle: boolean) => {
  const s = area.scale;
  const narrow = area.layout === "side";
  const pad = (narrow ? space[5] : space[6]) * s;
  const titleHeight = hasTitle ? size(narrow ? "title" : "headline", s) * 1.2 + space[4] * s : 0;
  // In the "full" layout the speaker's small picture sits at the top right;
  // the diagram starts below it.
  const top = Math.max(pad + titleHeight, area.layout === "full" ? 270 * s : 0);
  return { s, pad, narrow, top, bottom: area.safeBottom, width: area.width - pad * 2, height: area.height - top - area.safeBottom };
};

/** The look of an emphasised run: a small tile of the key colour under the words. */
export const emphasis: CSSProperties = { background: colors.key, color: colors["on-key"], borderRadius: "0.16em", padding: "0 0.18em", margin: "0 0.06em", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" };

/** Text with `*emphasis*` set on a tile of the key colour. */
export const Emphasis = ({ text }: { text: string }) => (
  <>
    {(parseEmphasis(text) as { text: string; em: boolean }[]).map((run, index) => (
      <span key={index} style={run.em ? emphasis : undefined}>
        {run.text}
      </span>
    ))}
  </>
);

/** A diagram's frame: the canvas, the title at the top left, and the box to draw in. */
export const Board = ({ area, title, eyebrow, children }: { area: Area; title?: string; eyebrow?: string; children: ReactNode }) => {
  const box = frame(area, Boolean(title));
  const { s, pad } = box;
  const rise = useRise(2, s);
  return (
    <div style={{ position: "absolute", inset: 0, background: colors.canvas, color: colors.ink, fontFamily, overflow: "hidden" }}>
      {title ? (
        <div style={{ position: "absolute", left: pad, top: pad, maxWidth: area.layout === "full" ? area.width * 0.7 : box.width, ...rise }}>
          {eyebrow ? <div style={{ ...type("label", s), letterSpacing: "0.08em", textTransform: "uppercase", color: colors.key, marginBottom: space[1] * s }}>{eyebrow}</div> : null}
          <div style={{ ...type(box.narrow ? "title" : "headline", s), whiteSpace: "nowrap" }}>
            <Emphasis text={title} />
          </div>
        </div>
      ) : null}
      <div style={{ position: "absolute", left: pad, width: box.width, top: box.top, height: box.height }}>{children}</div>
    </div>
  );
};
