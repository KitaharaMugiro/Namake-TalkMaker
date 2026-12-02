// Two axes, four quadrants, and where things sit in them.
//   props: {
//     title?: "どう続けるか",
//     x: ["一人でやる", "誰かとやる"],      // left, right
//     y: ["毎日", "気が向いたら"],              // top, bottom
//     items: [{ label: "朝ラン", sub?: "仲間と毎朝", x: 0.5, y: -0.4 },
//             { label: "自分", x: -0.5, y: 0.5, me: true }]   // x, y are -1..1; y > 0 is the bottom
//   }
// One card of paper holds the plane. Items appear in order; the one marked
// `me` arrives last, and its quadrant becomes a tile of the key colour.
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Board, colors, frame, motion, radius, space, stroke, type, useRamp, useRise, type OverlayProps } from "./theme";

type Item = { label: string; sub?: string; x: number; y: number; me?: boolean };
type Props = { title?: string; eyebrow?: string; x: [string, string]; y: [string, string]; items: Item[] };

const Point = ({ item, delay, s, onKey }: { item: Item; delay: number; s: number; onKey: boolean }) => {
  const frameNow = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frameNow - delay, fps, config: { damping: 12, stiffness: 180 } });
  const rise = useRise(delay + 2, s);
  const dot = space[3] * s;
  const flip = item.x > 0.6;
  if (item.me) {
    return (
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", whiteSpace: "nowrap", color: colors["on-key"] }}>
        <div style={rise}>
          <div style={type("headline", s)}>{item.label}</div>
          {item.sub ? <div style={type("caption", s)}>{item.sub}</div> : null}
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", left: `${50 + item.x * 40}%`, top: `${50 + item.y * 40}%`, width: 0, height: 0 }}>
      <div style={{ position: "absolute", left: -dot / 2, top: -dot / 2, width: dot, height: dot, borderRadius: "50%", background: onKey ? colors["on-key"] : colors.key, transform: `scale(${Math.max(0, pop)})` }} />
      <div style={{ position: "absolute", top: 0, ...(flip ? { right: dot / 2 + space[2] * s } : { left: dot / 2 + space[2] * s }), transform: `translateY(-${item.sub ? 34 : 50}%)`, textAlign: flip ? "right" : "left", whiteSpace: "nowrap" }}>
        <div style={{ ...rise, color: onKey ? colors["on-key"] : colors.ink }}>
          <div style={type("label", s)}>{item.label}</div>
          {item.sub ? <div style={{ ...type("caption", s), lineHeight: 1.3, color: onKey ? colors["on-key"] : colors["ink-muted"] }}>{item.sub}</div> : null}
        </div>
      </div>
    </div>
  );
};

export const Quadrant = ({ props, area }: OverlayProps<Props>) => {
  const box = frame(area, Boolean(props.title));
  const { s } = box;
  const frameNow = useCurrentFrame();
  const { fps } = useVideoConfig();
  const card = spring({ frame: frameNow - 2, fps, config: { damping: 14, stiffness: 160 } });
  const axes = useRamp(8, motion.draw);
  const labels = useRise(12, s);
  const items = [...(props.items ?? [])].sort((a, b) => Number(Boolean(a.me)) - Number(Boolean(b.me)));
  const me = items.find((item) => item.me);
  const meAt = 20 + (items.length - 1) * motion.stagger + 4;
  const tile = spring({ frame: frameNow - meAt, fps, config: { damping: 12, stiffness: 170 } });
  const gap = space[2] * s;
  const axisLabel = { position: "absolute" as const, ...type("caption", s), color: colors["ink-muted"], whiteSpace: "nowrap" as const, ...labels };
  const line = stroke.feature * s;

  return (
    <Board area={area} title={props.title} eyebrow={props.eyebrow}>
      <div style={{ position: "absolute", inset: 0, background: colors.paper, borderRadius: radius.lg * s, opacity: Math.min(1, Math.max(0, card * 2.5)), transform: `scale(${0.94 + 0.06 * card})` }} />
      {me ? (
        <div
          style={{
            position: "absolute",
            left: me.x >= 0 ? `calc(50% + ${gap}px)` : gap,
            top: me.y >= 0 ? `calc(50% + ${gap}px)` : gap,
            width: `calc(50% - ${gap * 2}px)`,
            height: `calc(50% - ${gap * 2}px)`,
            background: colors.key,
            borderRadius: radius.md * s,
            transform: `scale(${Math.max(0, tile)})`,
          }}
        />
      ) : null}
      <div style={{ position: "absolute", left: "50%", top: space[4] * s, bottom: space[4] * s, width: line, marginLeft: -line / 2, borderRadius: line, background: colors["prop-shade"], transform: `scaleY(${axes})` }} />
      <div style={{ position: "absolute", top: "50%", left: space[4] * s, right: space[4] * s, height: line, marginTop: -line / 2, borderRadius: line, background: colors["prop-shade"], transform: `scaleX(${axes})` }} />
      <div style={{ ...axisLabel, left: space[4] * s, bottom: "50%", marginBottom: space[1] * s }}>← {props.x?.[0]}</div>
      <div style={{ ...axisLabel, right: space[4] * s, top: "50%", marginTop: space[1] * s }}>{props.x?.[1]} →</div>
      <div style={{ ...axisLabel, left: "50%", marginLeft: space[2] * s, top: space[3] * s }}>↑ {props.y?.[0]}</div>
      <div style={{ ...axisLabel, left: "50%", marginLeft: space[2] * s, bottom: space[3] * s }}>↓ {props.y?.[1]}</div>
      {/* The tile's own half-plane: its item is centred in it, the others are placed on the plane. */}
      {items.map((item, index) =>
        item.me ? (
          <div key="me" style={{ position: "absolute", left: item.x >= 0 ? "50%" : 0, top: item.y >= 0 ? "50%" : 0, width: "50%", height: "50%" }}>
            <Point item={{ ...item, x: 0, y: 0 }} delay={meAt + 4} s={s} onKey />
          </div>
        ) : (
          <Point key={`${item.label}-${index}`} item={item} delay={20 + index * motion.stagger} s={s} onKey={Boolean(me) && tile > 0.5 && item.x >= 0 === me!.x >= 0 && item.y >= 0 === me!.y >= 0} />
        ),
      )}
    </Board>
  );
};
