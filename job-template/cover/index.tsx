import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, Composition, getInputProps, OffthreadVideo, registerRoot, staticFile } from "remotion";
import { colors, radius, space, thumbnail, type } from "../kit/theme";
import { Fonts } from "../src/Fonts";
import { video } from "../src/data";

const { width, height, weight, panelHeight } = thumbnail;

function Line({ text, keyLine }: {text: string; keyLine: boolean}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const base = parseFloat(getComputedStyle(el).fontSize);
    const available = el.clientWidth - 2 * space[3];
    const needed = el.firstElementChild!.getBoundingClientRect().width;
    if (needed > available) el.style.fontSize = Math.floor(base * available / needed) + "px";
  }, [text]);
  return <div ref={ref} style={{
    ...type("display", 1), fontWeight: weight, whiteSpace: "pre", textAlign: "center",
    height: "100%", display: "grid", placeItems: "center", gridTemplateColumns: "minmax(0,1fr)",
    backgroundColor: keyLine ? colors.key : colors.paper,
    color: keyLine ? colors["on-key"] : colors.ink, borderRadius: radius.sm,
  }}><span style={{width: "max-content"}}>{text}</span></div>;
}

function Cover() {
  const { lines, frame } = getInputProps() as { lines: string[]; frame: number | null };
  return <Fonts><AbsoluteFill style={{backgroundColor: colors.canvas, justifyContent: "center"}}>
    {frame !== null && <OffthreadVideo muted src={staticFile("source.mp4")} trimBefore={frame}
      style={{position: "absolute", width, height, objectFit: "cover"}}/>}
    <div style={{position: "relative", marginInline: space[5], height: panelHeight, padding: space[3],
      borderRadius: radius.md, backgroundColor: colors.paper, display: "grid", boxSizing: "border-box",
      gridTemplateRows: lines.length === 1 ? "1fr" : "1fr 1fr", gridTemplateColumns: "minmax(0,1fr)",
      gap: space[2]}}>
      {lines.map((text, i) => <Line key={i} keyLine={i === lines.length - 1} text={text}/>)}
    </div>
  </AbsoluteFill></Fonts>;
}

registerRoot(() => <Composition id="TitleCover" width={width} height={height}
  fps={video.fps} durationInFrames={1} component={Cover}/>);
