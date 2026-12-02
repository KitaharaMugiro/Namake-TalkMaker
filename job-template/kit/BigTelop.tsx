// One sentence, large, on a card of paper. For the line the viewer should remember.
//   props: { text: "続けるより、*戻ってくる*", sub?: "小さく添える一言" }
// Use "\n" to choose the line break. Usually layout "over" with captions "hide".
// The *emphasised* words sit on a tile of the key colour.
import { useCurrentFrame, useVideoConfig, spring } from "remotion";
import { visualUnits, plainText, parseEmphasis } from "../lib/captions.mjs";
import { colors, fontFamily, motion, radius, size, space, type, useExit, usePop, useRise, type OverlayProps } from "./theme";

type Props = { text: string; sub?: string };
type Run = { text: string; em: boolean };

const Line = ({ text, index, fontSize, s }: { text: string; index: number; fontSize: number; s: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = useRise(6 + index * motion.stagger, s);
  const tile = spring({ frame: frame - 14 - index * motion.stagger, fps, config: { damping: 13, stiffness: 170 } });
  return (
    <div style={{ whiteSpace: "nowrap", ...rise }}>
      {(parseEmphasis(text) as Run[]).map((run, runIndex) =>
        run.em ? (
          <span key={runIndex} style={{ position: "relative", display: "inline-block", padding: `0 ${fontSize * 0.12}px`, marginLeft: runIndex === 0 ? -fontSize * 0.12 : 0 }}>
            <span style={{ position: "absolute", inset: `${fontSize * 0.08}px 0 ${fontSize * 0.02}px`, background: colors.key, borderRadius: radius.sm * s, transform: `scale(${Math.max(0, tile)})` }} />
            <span style={{ position: "relative", color: tile > 0.5 ? colors["on-key"] : colors.ink }}>{run.text}</span>
          </span>
        ) : (
          <span key={runIndex}>{run.text}</span>
        ),
      )}
    </div>
  );
};

export const BigTelop = ({ props, area, durationInFrames }: OverlayProps<Props>) => {
  const s = area.scale;
  const exit = useExit(durationInFrames, 6);
  const pop = usePop(0);
  const subRise = useRise(4, s);
  const lines = String(props.text ?? "").split("\n");
  const longest = Math.max(1, ...lines.map((line) => visualUnits(plainText(line)) as number));
  const inner = area.width - space[6] * s * 2 - space[5] * s * 2;
  const fontSize = Math.min(size("display", s), inner / (longest + 0.3));
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily, opacity: exit }}>
      <div
        style={{
          position: "absolute",
          left: space[6] * s,
          bottom: space[6] * s,
          padding: `${space[4] * s}px ${space[5] * s}px ${(space[4] + space[1]) * s}px`,
          background: colors.paper,
          borderRadius: radius.lg * s,
          color: colors.ink,
          transformOrigin: "0 100%",
          ...pop,
        }}
      >
        {props.sub ? <div style={{ ...type("label", s), color: colors.key, marginBottom: space[1] * s, ...subRise }}>{props.sub}</div> : null}
        <div style={{ ...type("display", s), fontSize }}>
          {lines.map((line, index) => (
            <Line key={index} text={line} index={index} fontSize={fontSize} s={s} />
          ))}
        </div>
      </div>
    </div>
  );
};
