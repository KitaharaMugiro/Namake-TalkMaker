// A list crossed out one line at a time until one thing is left.
//   props: { title?: "やめたものを消していく", items: ["ジョギング", "筋トレ", "早起き", "散歩"],
//            keep: "散歩" }      // the label (or index) that survives
// Each item is a tile of paper. A crossed-out tile turns grey; the one that
// stays takes the key colour.
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Board, colors, frame, mixHex, motion, radius, size as stepSize, space, stroke, type, usePop, useRamp, type OverlayProps } from "./theme";

type Props = { title?: string; eyebrow?: string; items: string[]; keep?: string | number };

const Row = ({ label, index, kept, strikeAt, endAt, s, fit }: { label: string; index: number; kept: boolean; strikeAt: number; endAt: number; s: number; fit: number }) => {
  const frameNow = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = usePop(8 + index * motion.stagger);
  const struck = useRamp(strikeAt, motion.fill);
  const line = useRamp(strikeAt, motion.draw);
  const won = useRamp(endAt, motion.fill);
  const bounce = kept ? spring({ frame: frameNow - endAt, fps, config: { damping: 11, stiffness: 170 } }) : 0;
  return (
    <div style={{ transformOrigin: "0 50%", ...pop }}>
      <div
        style={{
          display: "inline-block",
          position: "relative",
          padding: `${space[2] * s * fit}px ${space[4] * s}px ${(space[2] + 4) * s * fit}px`,
          borderRadius: radius.md * s * fit,
          background: kept ? mixHex(colors.paper, colors.key, won) : mixHex(colors.paper, colors.prop, struck),
          color: kept ? mixHex(colors.ink, colors["on-key"], won) : mixHex(colors.ink, colors["ink-muted"], struck),
          ...type("headline", s, fit),
          whiteSpace: "nowrap",
          transform: `scale(${1 + bounce * 0.08})`,
          transformOrigin: "0 50%",
        }}
      >
        {label}
        {kept ? null : (
          <div style={{ position: "absolute", left: space[3] * s, right: space[3] * s, top: "54%", height: stroke.feature * s, borderRadius: stroke.feature * s, background: colors["ink-muted"], transform: `scaleX(${line})`, transformOrigin: "0 50%" }} />
        )}
      </div>
    </div>
  );
};

export const StrikeList = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const box = frame(area, Boolean(props.title));
  const { s } = box;
  const items = props.items ?? [];
  const keepIndex = typeof props.keep === "number" ? props.keep : items.indexOf(String(props.keep));
  const struck = items.filter((_, index) => index !== keepIndex).length;
  const start = 22 + items.length * motion.stagger;
  const step = Math.max(8, Math.min(26, (durationInFrames * 0.6 - start) / Math.max(1, struck)));
  const gap = space[2] * s;
  const rowHeight = stepSize("headline", s) * 1.2 + (space[2] * 2 + 4) * s;
  const fit = Math.min(1, (box.height + gap) / Math.max(1, items.length) / (rowHeight + gap));
  let order = 0;
  return (
    <Board area={area} title={props.title} eyebrow={props.eyebrow}>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "flex-start", gap: gap * fit }}>
        {items.map((label, index) => {
          const kept = index === keepIndex;
          const strikeAt = start + (kept ? 0 : order++) * step;
          return <Row key={`${label}-${index}`} label={label} index={index} kept={kept} strikeAt={strikeAt} endAt={start + struck * step + 2} s={s} fit={fit} />;
        })}
      </div>
    </Board>
  );
};
