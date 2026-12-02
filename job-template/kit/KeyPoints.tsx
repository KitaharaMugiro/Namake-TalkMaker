// Numbered points that arrive one at a time.
//   props: { title?: "続いた理由", points: ["距離を決めない", "時間を決めない", "記録しない"],
//            every?: 1.2 }      // seconds between points (default: spread over the first 60%)
// Each point is a card of paper with its number on a disc of the key colour.
import { useVideoConfig } from "remotion";
import { Board, Emphasis, colors, frame, radius, size as stepSize, space, type, usePop, type OverlayProps } from "./theme";

type Props = { title?: string; eyebrow?: string; points: string[]; every?: number };

const Point = ({ text, index, delay, s, fit }: { text: string; index: number; delay: number; s: number; fit: number }) => {
  const pop = usePop(delay);
  const disc = space[6] * s * fit;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: space[4] * s * fit, padding: `${space[3] * s * fit}px ${space[5] * s}px ${space[3] * s * fit}px ${space[3] * s * fit}px`, background: colors.paper, borderRadius: radius.md * s, transformOrigin: "0 50%", ...pop }}>
      <div style={{ width: disc, height: disc, borderRadius: "50%", flexShrink: 0, background: colors.key, color: colors["on-key"], display: "flex", alignItems: "center", justifyContent: "center", ...type("title", s, fit), lineHeight: 1 }}>{index + 1}</div>
      <div style={{ ...type("title", s, fit), whiteSpace: "nowrap" }}>
        <Emphasis text={text} />
      </div>
    </div>
  );
};

export const KeyPoints = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const box = frame(area, Boolean(props.title));
  const { s } = box;
  const { fps } = useVideoConfig();
  const points = props.points ?? [];
  const step = props.every ? props.every * fps : Math.min(40, (durationInFrames * 0.6) / Math.max(1, points.length));
  const gap = space[3] * s;
  const row = (space[6] + space[3] * 2) * s;
  const fit = Math.min(1, (box.height + gap) / Math.max(1, points.length) / (row + gap));
  void stepSize;
  return (
    <Board area={area} title={props.title} eyebrow={props.eyebrow}>
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.min(box.width, space[7] * 8 * s), display: "flex", flexDirection: "column", justifyContent: "flex-start", gap: gap * fit }}>
        {points.map((text, index) => (
          <Point key={index} text={text} index={index} delay={10 + index * step} s={s} fit={fit} />
        ))}
      </div>
    </Board>
  );
};
