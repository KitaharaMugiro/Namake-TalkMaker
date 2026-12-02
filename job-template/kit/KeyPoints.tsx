// Numbered points that arrive one at a time.
//   props: { title?: "続いた理由", points: ["距離を決めない", "時間を決めない", "記録しない"],
//            every?: 1.2 }      // seconds between points (default: spread over the first 60%)
import { useVideoConfig } from "remotion";
import { Board, Emphasis, colors, useEnter, type OverlayProps } from "./theme";

type Props = { title?: string; points: string[]; every?: number };

const Point = ({ text, index, delay, size, s }: { text: string; index: number; delay: number; size: number; s: number }) => {
  const enter = useEnter(delay);
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 26 * s, opacity: enter, transform: `translateY(${(1 - enter) * 18 * s}px)` }}>
      <div style={{ fontSize: size * 0.9, fontWeight: 900, color: colors.accent, width: size * 0.9, flexShrink: 0, textAlign: "right" }}>{index + 1}</div>
      <div style={{ fontSize: size, fontWeight: 800, lineHeight: 1.3 }}>
        <Emphasis text={text} />
      </div>
    </div>
  );
};

export const KeyPoints = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const s = area.scale;
  const { fps } = useVideoConfig();
  const points = props.points ?? [];
  const step = props.every ? props.every * fps : Math.min(40, (durationInFrames * 0.6) / Math.max(1, points.length));
  const available = area.height - area.safeBottom - (props.title ? 190 : 110) * s;
  const size = Math.min(60 * s, available / Math.max(1, points.length) / 1.9);
  return (
    <Board area={area} title={props.title}>
      <div style={{ display: "flex", flexDirection: "column", gap: size * 0.5, justifyContent: "center", height: "100%" }}>
        {points.map((text, index) => (
          <Point key={index} text={text} index={index} delay={12 + index * step} size={size} s={s} />
        ))}
      </div>
    </Board>
  );
};
