// A list crossed out one line at a time until one thing is left.
//   props: { title?: "やめたものを消していく", items: ["ジョギング", "筋トレ", "早起き", "散歩"],
//            keep: "散歩" }      // the label (or index) that survives
import { interpolate, useCurrentFrame } from "remotion";
import { Board, colors, hexToRgb, useEnter, type OverlayProps } from "./theme";

type Props = { title?: string; items: string[]; keep?: string | number };

const Row = ({ label, index, kept, strikeAt, endAt, size, s }: { label: string; index: number; kept: boolean; strikeAt: number; endAt: number; size: number; s: number }) => {
  const frame = useCurrentFrame();
  const enter = useEnter(8 + index * 4);
  const strike = interpolate(frame, [strikeAt, strikeAt + 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const win = interpolate(frame, [endAt, endAt + 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ display: "flex", alignItems: "center", opacity: enter, transform: `translateX(${(1 - enter) * -24 * s}px)` }}>
      <div
        style={{
          position: "relative",
          fontSize: size,
          fontWeight: 900,
          lineHeight: 1.2,
          padding: `${4 * s}px ${18 * s}px`,
          color: kept ? interpolateColor(win) : colors.ink,
          background: kept ? `rgba(${hexToRgb(colors.self)}, ${win})` : "transparent",
          opacity: kept ? 1 : 1 - strike * 0.6,
        }}
      >
        {label}
        {kept ? null : (
          <div style={{ position: "absolute", left: 0, top: "54%", height: 6 * s, width: `${strike * 100}%`, background: colors.accent }} />
        )}
      </div>
    </div>
  );
};

const interpolateColor = (t: number) => (t > 0.5 ? colors.paper : colors.ink);

export const StrikeList = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const s = area.scale;
  const items = props.items ?? [];
  const keepIndex = typeof props.keep === "number" ? props.keep : items.indexOf(String(props.keep));
  const struck = items.filter((_, index) => index !== keepIndex).length;
  const start = 24 + items.length * 4;
  const step = Math.max(8, Math.min(26, (durationInFrames * 0.6 - start) / Math.max(1, struck)));
  const available = area.height - area.safeBottom - (props.title ? 190 : 110) * s;
  const size = Math.min(68 * s, available / Math.max(1, items.length) / 1.55);
  let order = 0;
  return (
    <Board area={area} title={props.title}>
      <div style={{ display: "flex", flexDirection: "column", gap: size * 0.28, alignItems: "flex-start", justifyContent: "center", height: "100%" }}>
        {items.map((label, index) => {
          const kept = index === keepIndex;
          const strikeAt = start + (kept ? 0 : order++) * step;
          return <Row key={`${label}-${index}`} label={label} index={index} kept={kept} strikeAt={strikeAt} endAt={start + struck * step + 4} size={size} s={s} />;
        })}
      </div>
    </Board>
  );
};
