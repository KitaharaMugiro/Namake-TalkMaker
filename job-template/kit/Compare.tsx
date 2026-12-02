// Two ways side by side, and which one this channel takes.
//   props: { title?: "続け方", left: { title: "目標を決める", lines: ["毎日30分", "記録をつける"] },
//            right: { title: "消していく", lines: ["嫌ならやめる", "残ったものが答え"] }, pick?: "right" }
import { interpolate, useCurrentFrame } from "remotion";
import { Board, colors, hexToRgb, useEnter, type OverlayProps } from "./theme";

type Column = { title: string; lines?: string[] };
type Props = { title?: string; left: Column; right: Column; pick?: "left" | "right" };

export const Compare = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const s = area.scale;
  const frame = useCurrentFrame();
  const decideAt = Math.min(durationInFrames * 0.45, 60);
  const decided = interpolate(frame, [decideAt, decideAt + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const enterLeft = useEnter(8);
  const enterRight = useEnter(18);

  const column = (data: Column, side: "left" | "right", enter: number) => {
    const picked = props.pick === side;
    const dropped = props.pick !== undefined && !picked;
    return (
      <div
        style={{
          flex: 1,
          minWidth: 0,
          border: `${4 * s}px solid ${picked && decided > 0.5 ? colors.self : colors.ink}`,
          background: picked ? `rgba(${hexToRgb(colors.self)}, ${0.1 * decided})` : "transparent",
          padding: `${26 * s}px ${30 * s}px ${30 * s}px`,
          opacity: enter * (dropped ? 1 - decided * 0.55 : 1),
          transform: `translateY(${(1 - enter) * 20 * s}px) scale(${picked ? 1 + decided * 0.03 : 1})`,
        }}
      >
        <div style={{ position: "relative", display: "inline-block", fontSize: 52 * s, fontWeight: 900, lineHeight: 1.2, color: picked && decided > 0.5 ? colors.self : colors.ink }}>
          {data?.title}
          {dropped ? <div style={{ position: "absolute", left: 0, top: "54%", height: 6 * s, width: `${decided * 100}%`, background: colors.accent }} /> : null}
        </div>
        <div style={{ marginTop: 18 * s, display: "flex", flexDirection: "column", gap: 10 * s }}>
          {(data?.lines ?? []).map((line, index) => (
            <div key={index} style={{ fontSize: 34 * s, fontWeight: 700, lineHeight: 1.35 }}>
              {line}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <Board area={area} title={props.title}>
      <div style={{ display: "flex", gap: 32 * s, alignItems: "stretch", height: "100%", paddingBottom: 24 * s }}>
        {column(props.left, "left", enterLeft)}
        {column(props.right, "right", enterRight)}
      </div>
    </Board>
  );
};
