// Where the speaker and the diagrams sit for each overlay layout.
//
//   over  the speaker stays full screen; the overlay is drawn on top
//   side  the speaker takes the left 42%; the diagram takes the right 58%
//   full  the diagram takes the screen; the speaker is a small picture, top right
//   solo  the diagram takes the screen; the speaker is heard but not seen
import { Easing, interpolate } from "remotion";
import type { Layout, ResolvedOverlay } from "./data";

export type Rect = { x: number; y: number; w: number; h: number; r: number };

/** Frames a layout change takes. */
export const RAMP = 10;
export const SIDE_SPLIT = 0.42;

export function progress(frame: number, overlay: { from: number; to: number }): number {
  const edge = Math.min(frame - overlay.from, overlay.to - frame);
  return interpolate(edge, [0, RAMP], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
}

export function speakerRect(layout: Layout, width: number, height: number): Rect {
  const s = height / 1080;
  if (layout === "side") return { x: 0, y: 0, w: width * SIDE_SPLIT, h: height, r: 0 };
  if (layout === "full" || layout === "solo") {
    const w = width * 0.18;
    return { x: width - w - 96 * s, y: 64 * s, w, h: (w * 9) / 16, r: 32 * s };
  }
  return { x: 0, y: 0, w: width, h: height, r: 0 };
}

export function panelRect(layout: Layout, width: number, height: number): Rect {
  if (layout === "side") return { x: width * SIDE_SPLIT, y: 0, w: width * (1 - SIDE_SPLIT), h: height, r: 0 };
  return { x: 0, y: 0, w: width, h: height, r: 0 };
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The overlay that currently owns the screen layout, and how far in it is. */
export function activeStage(frame: number, staged: ResolvedOverlay[]) {
  let best: { overlay: ResolvedOverlay; t: number } | null = null;
  for (const overlay of staged) {
    if (frame < overlay.from || frame > overlay.to) continue;
    const t = progress(frame, overlay);
    if (!best || t > best.t) best = { overlay, t };
  }
  return best;
}
