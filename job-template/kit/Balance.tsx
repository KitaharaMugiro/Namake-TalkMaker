// A seesaw with one thing on each end.
//   props: { title?: "どっちが重い？", left: { label: "計画", sub?: "立てるのは楽しい" },
//            right: { label: "実行", sub?: "続かない" }, heavier: "left" | "right" | "even" }
// Two tiles of paper sit on a beam. The heavier one takes the key colour and sinks.
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Board, colors, frame, mixHex, motion, radius, space, stroke, type, useRamp, type OverlayProps } from "./theme";

type Side = { label: string; sub?: string };
type Props = { title?: string; eyebrow?: string; left: Side; right: Side; heavier?: "left" | "right" | "even" };

export const Balance = ({ props, area }: OverlayProps<Props>) => {
  const box = frame(area, Boolean(props.title));
  const { s } = box;
  const frameNow = useCurrentFrame();
  const { fps } = useVideoConfig();
  const floor = useRamp(2, motion.draw);
  const stand = spring({ frame: frameNow - 4, fps, config: { damping: 13, stiffness: 170 } });
  const tiltAt = 34;
  const tilt = spring({ frame: frameNow - tiltAt, fps, config: { damping: 7, mass: 1.5, stiffness: 70 } });
  const settled = useRamp(tiltAt, motion.fill);
  const direction = props.heavier === "left" ? -1 : props.heavier === "right" ? 1 : 0;
  const angle = direction * 7 * tilt;

  const beam = Math.min(box.width, space[7] * 8 * s);
  const thick = space[3] * s;
  const post = space[7] * s * 0.82;
  const floorY = box.height - space[2] * s;
  const tileWidth = Math.min(beam * 0.4, space[7] * 3.2 * s);

  const tile = (side: Side, sign: -1 | 1, delay: number) => {
    const heavy = direction === sign;
    const drop = spring({ frame: frameNow - delay, fps, config: { damping: 12, stiffness: 160 } });
    return (
      <div
        style={{
          position: "absolute",
          left: sign * (beam / 2 - tileWidth / 2) - tileWidth / 2,
          bottom: thick / 2,
          width: tileWidth,
          boxSizing: "border-box",
          padding: `${space[4] * s}px ${space[3] * s}px`,
          borderRadius: radius.md * s,
          background: heavy ? mixHex(colors.paper, colors.key, settled) : colors.paper,
          color: heavy ? mixHex(colors.ink, colors["on-key"], settled) : colors.ink,
          textAlign: "center",
          opacity: Math.min(1, Math.max(0, drop * 2.5)),
          transform: `translateY(${(1 - drop) * -space[6] * s}px)`,
        }}
      >
        <div style={{ ...type("title", s), whiteSpace: "nowrap" }}>{side?.label}</div>
        {side?.sub ? <div style={{ ...type("caption", s), color: heavy ? mixHex(colors["ink-muted"], colors["on-key"], settled) : colors["ink-muted"], whiteSpace: "nowrap" }}>{side.sub}</div> : null}
      </div>
    );
  };

  return (
    <Board area={area} title={props.title} eyebrow={props.eyebrow}>
      <div style={{ position: "absolute", left: 0, right: 0, top: floorY, height: stroke.line * s, borderRadius: stroke.line * s, background: colors.line, transform: `scaleX(${floor})` }} />
      <svg width={post * 1.3} height={post} viewBox="0 0 130 100" style={{ position: "absolute", left: box.width / 2 - (post * 1.3) / 2, top: floorY - post, transform: `scale(${Math.max(0, stand)})`, transformOrigin: "50% 100%" }}>
        <path d="M65 8 Q65 0 72 9 L126 92 Q130 100 120 100 L10 100 Q0 100 4 92 L58 9 Q65 0 65 8 Z" fill={colors["prop-shade"]} />
      </svg>
      {/* Everything on the beam turns around the top of the post. */}
      <div style={{ position: "absolute", left: box.width / 2, top: floorY - post, width: 0, height: 0, transform: `rotate(${angle}deg)` }}>
        <div style={{ position: "absolute", left: -beam / 2, top: -thick / 2, width: beam, height: thick, borderRadius: radius.pill, background: colors.ink, transform: `scaleX(${Math.max(0, stand)})` }} />
        {tile(props.left, -1, 12)}
        {tile(props.right, 1, 12 + motion.stagger)}
      </div>
    </Board>
  );
};
