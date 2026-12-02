// A seesaw with one thing on each end.
//   props: { title?: "どっちが重い？", left: { label: "計画", sub?: "立てるのは楽しい" },
//            right: { label: "実行", sub?: "続かない" }, heavier: "left" | "right" | "even" }
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Board, colors, useEnter, type OverlayProps } from "./theme";

type Side = { label: string; sub?: string };
type Props = { title?: string; left: Side; right: Side; heavier?: "left" | "right" | "even" };

export const Balance = ({ props, area }: OverlayProps<Props>) => {
  const s = area.scale;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = useEnter(4);
  const tilt = spring({ frame: frame - 26, fps, config: { damping: 9, mass: 1.4 } });
  const direction = props.heavier === "left" ? -1 : props.heavier === "right" ? 1 : 0;
  const angle = direction * 9 * tilt;
  const beam = Math.min(area.width * 0.74, 980 * s);
  const drop = Math.sin((angle * Math.PI) / 180) * (beam / 2);

  const card = (side: Side, sign: -1 | 1) => (
    <div
      style={{
        position: "absolute",
        left: "50%",
        bottom: 150 * s,
        width: beam * 0.4,
        marginLeft: sign * (beam / 2) - beam * 0.2,
        transform: `translateY(${sign * drop}px) scale(${enter})`,
        transformOrigin: "50% 100%",
        background: colors.paper,
        border: `${4 * s}px solid ${colors.ink}`,
        padding: `${16 * s}px ${12 * s}px ${18 * s}px`,
        textAlign: "center",
      }}
    >
      <div style={{ fontSize: 46 * s, fontWeight: 900, lineHeight: 1.2 }}>{side?.label}</div>
      {side?.sub ? <div style={{ fontSize: 26 * s, fontWeight: 600, marginTop: 6 * s, lineHeight: 1.3 }}>{side.sub}</div> : null}
    </div>
  );

  return (
    <Board area={area} title={props.title}>
      {card(props.left, -1)}
      {card(props.right, 1)}
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: 132 * s,
          width: beam,
          height: 14 * s,
          marginLeft: -beam / 2,
          background: colors.ink,
          transform: `rotate(${angle}deg) scaleX(${enter})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: 20 * s,
          marginLeft: -64 * s,
          width: 0,
          height: 0,
          borderLeft: `${64 * s}px solid transparent`,
          borderRight: `${64 * s}px solid transparent`,
          borderBottom: `${112 * s}px solid ${colors.accent}`,
          opacity: enter,
        }}
      />
    </Board>
  );
};
