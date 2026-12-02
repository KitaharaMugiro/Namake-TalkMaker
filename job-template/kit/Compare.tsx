// Two ways side by side (one above the other in the narrow side panel), and
// which one this channel takes.
//   props: { title?: "続け方", left: { title: "目標を決める", lines: ["毎日30分", "記録をつける"] },
//            right: { title: "消していく", lines: ["嫌ならやめる", "残ったものが答え"] }, pick?: "right" }
// Two cards of paper. The one that is picked takes the key colour; the other turns grey.
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Board, colors, frame, mixHex, motion, radius, space, stroke, type, usePop, useRamp, type OverlayProps } from "./theme";

type Column = { title: string; lines?: string[] };
type Props = { title?: string; eyebrow?: string; left: Column; right: Column; pick?: "left" | "right" };

export const Compare = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const box = frame(area, Boolean(props.title));
  const { s, narrow } = box;
  const frameNow = useCurrentFrame();
  const { fps } = useVideoConfig();
  const decideAt = Math.min(durationInFrames * 0.45, 60);
  const decided = useRamp(decideAt, motion.fill);
  const line = useRamp(decideAt, motion.draw);
  const bounce = spring({ frame: frameNow - decideAt, fps, config: { damping: 11, stiffness: 170 } });
  const check = spring({ frame: frameNow - decideAt - 6, fps, config: { damping: 11, stiffness: 190 } });
  const popLeft = usePop(6);
  const popRight = usePop(6 + motion.stagger * 2);

  const card = (data: Column, side: "left" | "right", pop: ReturnType<typeof usePop>) => {
    const picked = props.pick === side;
    const dropped = props.pick !== undefined && !picked;
    const disc = space[5] * s;
    return (
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, ...pop }}>
        <div
          style={{
            position: "relative",
            height: "100%",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: narrow ? `${space[3] * s}px ${space[4] * s}px` : `${space[5] * s}px`,
            borderRadius: radius.lg * s,
            background: picked ? mixHex(colors.paper, colors.key, decided) : dropped ? mixHex(colors.paper, colors.prop, decided) : colors.paper,
            color: dropped ? mixHex(colors.ink, colors["ink-muted"], decided) : picked ? mixHex(colors.ink, colors["on-key"], decided) : colors.ink,
            transform: `scale(${picked ? 1 + bounce * 0.02 : 1})`,
          }}
        >
          {picked ? (
            <div style={{ position: "absolute", right: space[4] * s, top: space[4] * s, width: disc, height: disc, borderRadius: "50%", background: colors["on-key"], display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${Math.max(0, check)})` }}>
              <svg width={disc * 0.56} height={disc * 0.56} viewBox="0 0 24 24" fill="none" stroke={colors.key} strokeWidth={(stroke.feature * 24) / (space[5] * 0.56)} strokeLinecap="round" strokeLinejoin="round">
                <path d="M4.5 12.5l5 5L19.5 7" />
              </svg>
            </div>
          ) : null}
          <div style={{ alignSelf: "flex-start", position: "relative", ...type(narrow ? "title" : "headline", s), whiteSpace: "nowrap" }}>
            {data?.title}
            {dropped ? <div style={{ position: "absolute", left: -space[1] * s, right: -space[1] * s, top: "55%", height: stroke.feature * s, borderRadius: stroke.feature * s, background: colors["ink-muted"], transform: `scaleX(${line})`, transformOrigin: "0 50%" }} /> : null}
          </div>
          <div style={{ marginTop: (narrow ? space[1] : space[3]) * s, display: "flex", flexDirection: "column", gap: (narrow ? 0 : space[1]) * s }}>
            {(data?.lines ?? []).map((text, index) => (
              <div key={index} style={{ display: "flex", alignItems: "center", gap: space[2] * s, ...type("caption", s), fontSize: type("label", s).fontSize }}>
                <span style={{ width: space[2] * s, height: space[2] * s, borderRadius: "50%", flexShrink: 0, background: dropped ? mixHex(colors.key, colors["prop-shade"], decided) : picked ? mixHex(colors.key, colors["on-key"], decided) : colors.key }} />
                {text}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Board area={area} title={props.title} eyebrow={props.eyebrow}>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: narrow ? "column" : "row", gap: (narrow ? space[3] : space[4]) * s }}>
        {card(props.left, "left", popLeft)}
        {card(props.right, "right", popRight)}
      </div>
    </Board>
  );
};
