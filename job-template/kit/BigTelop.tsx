// One sentence, large. For the line the viewer should remember.
//   props: { text: "続けるより、*戻ってくる*", sub?: "小さく添える一言" }
// Use "\n" to choose the line break. Usually layout "over" with captions "hide".
import { visualUnits, plainText } from "../lib/captions.mjs";
import { Emphasis, colors, fontFamily, useEnter, useExit, type OverlayProps } from "./theme";

type Props = { text: string; sub?: string };

export const BigTelop = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const s = area.scale;
  const enter = useEnter(0, 14);
  const exit = useExit(durationInFrames, 6);
  const lines = String(props.text ?? "").split("\n");
  const longest = Math.max(1, ...lines.map((line) => visualUnits(plainText(line)) as number));
  const fontSize = Math.min(132 * s, (area.width * 0.8) / longest);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: area.safeBottom * 0.55,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        fontFamily,
        opacity: Math.min(1, enter * 1.5) * exit,
        transform: `scale(${0.86 + 0.14 * enter})`,
        willChange: "transform",
      }}
    >
      <div
        style={{
          background: colors.ink,
          color: colors.paper,
          padding: `${18 * s}px ${44 * s}px ${24 * s}px`,
          borderLeft: `${16 * s}px solid ${colors.accent}`,
          fontSize,
          fontWeight: 900,
          lineHeight: 1.22,
          letterSpacing: "0.01em",
          textAlign: "center",
        }}
      >
        {lines.map((line, index) => (
          <div key={index}>
            <Emphasis text={line} />
          </div>
        ))}
      </div>
      {props.sub ? (
        <div
          style={{
            marginTop: 14 * s,
            background: colors.paper,
            color: colors.ink,
            padding: `${6 * s}px ${22 * s}px`,
            fontSize: 36 * s,
            fontWeight: 700,
          }}
        >
          {props.sub}
        </div>
      ) : null}
    </div>
  );
};
