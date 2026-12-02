// Two axes, four quadrants, and where things sit in them.
//   props: {
//     title?: "どう続けるか",
//     x: ["一人でやる", "誰かとやる"],      // left, right
//     y: ["毎日", "気が向いたら"],              // top, bottom
//     items: [{ label: "朝ラン", sub?: "仲間と毎朝", x: 0.5, y: -0.4 },
//             { label: "自分", x: -0.5, y: 0.5, me: true }]   // x, y are -1..1; y > 0 is the bottom
//   }
// Items appear in order; the one marked `me` arrives last, in the accent colour.
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Board, colors, useEnter, type OverlayProps } from "./theme";

type Item = { label: string; sub?: string; x: number; y: number; me?: boolean };
type Props = { title?: string; x: [string, string]; y: [string, string]; items: Item[] };

export const Quadrant = ({ props, area }: OverlayProps<Props>) => {
  const s = area.scale;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const axes = useEnter(6);
  const items = [...(props.items ?? [])].sort((a, b) => Number(Boolean(a.me)) - Number(Boolean(b.me)));
  const me = items.find((item) => item.me);
  const axisLabel = { position: "absolute" as const, fontSize: 30 * s, fontWeight: 800, color: colors.ink, whiteSpace: "nowrap" as const };

  return (
    <Board area={area} title={props.title}>
      <div style={{ position: "absolute", inset: `${52 * s}px ${8 * s}px ${52 * s}px` }}>
        {me ? (
          <div
            style={{
              position: "absolute",
              left: me.x >= 0 ? "50%" : 0,
              top: me.y >= 0 ? "50%" : 0,
              width: "50%",
              height: "50%",
              background: colors.self,
              opacity: 0.12 * spring({ frame: frame - 18 - items.length * 9, fps, config: { damping: 200 } }),
            }}
          />
        ) : null}
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 4 * s, marginLeft: -2 * s, background: colors.ink, transform: `scaleY(${axes})` }} />
        <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 4 * s, marginTop: -2 * s, background: colors.ink, transform: `scaleX(${axes})` }} />
        <div style={{ ...axisLabel, left: "50%", top: -48 * s, transform: "translateX(-50%)", opacity: axes }}>{props.y?.[0]}</div>
        <div style={{ ...axisLabel, left: "50%", bottom: -48 * s, transform: "translateX(-50%)", opacity: axes }}>{props.y?.[1]}</div>
        <div style={{ ...axisLabel, left: 0, top: "50%", marginTop: 10 * s, opacity: axes }}>{props.x?.[0]}</div>
        <div style={{ ...axisLabel, right: 0, top: "50%", marginTop: 10 * s, opacity: axes }}>{props.x?.[1]}</div>
        {items.map((item, index) => {
          const pop = spring({ frame: frame - 16 - index * 9, fps, config: { damping: item.me ? 11 : 200 } });
          return (
            <div
              key={`${item.label}-${index}`}
              style={{
                position: "absolute",
                left: `${50 + item.x * 40}%`,
                top: `${50 + item.y * 40}%`,
                transform: `translate(-50%, -50%) scale(${pop})`,
                opacity: Math.min(1, pop * 2),
                background: item.me ? colors.self : colors.paper,
                color: item.me ? colors.paper : colors.ink,
                border: `${3 * s}px solid ${item.me ? colors.self : colors.ink}`,
                padding: `${10 * s}px ${22 * s}px ${12 * s}px`,
                textAlign: "center",
                whiteSpace: "nowrap",
              }}
            >
              <div style={{ fontSize: (item.me ? 40 : 32) * s, fontWeight: 900, lineHeight: 1.2 }}>{item.label}</div>
              {item.sub ? <div style={{ fontSize: 22 * s, fontWeight: 600, opacity: 0.8, marginTop: 2 * s }}>{item.sub}</div> : null}
            </div>
          );
        })}
      </div>
    </Board>
  );
};
