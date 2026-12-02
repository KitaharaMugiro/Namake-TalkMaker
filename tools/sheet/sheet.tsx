// Still frames of the kit, for looking at. Built by tools/kit-sheet.mjs from
// inside a generated job, so the imports resolve to that job's files.
import { Thumbnail } from "@remotion/player";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AbsoluteFill } from "remotion";
import { kitRegistry } from "./kit";
import { backdrop, colors, fontFamily, type Area } from "./kit/theme";
import { fontFaces } from "./lib/fonts.mjs";
import { MainVideo } from "./src/MainVideo";
import { style, timeline, video } from "./src/data";
import demos from "./site-demos.json";
import sheet from "./sheet.json";

type Demo = { component: string; layout: Area["layout"]; seconds: number; props: Record<string, unknown> };
const only = new URLSearchParams(location.search).get("only");

const DemoFrame = ({ demo, layout }: { demo: Demo; layout: Area["layout"] }) => {
  const Component = kitRegistry[demo.component];
  const width = layout === "side" ? Math.round(video.width * 0.58) : video.width;
  const area: Area = { width, height: video.height, scale: video.height / 1080, safeBottom: video.height * 0.21, layout };
  return (
    <AbsoluteFill style={{ background: layout === "over" ? "#3A3F3C" : colors.canvas, fontFamily }}>
      <Component props={demo.props} area={area} durationInFrames={demo.seconds * video.fps} />
    </AbsoluteFill>
  );
};

const App = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const faces = (fontFaces(style) as { family: string; file: string; weight: string; style: string }[]).map((face) => new FontFace(face.family, `url("${face.file}")`, { weight: face.weight, style: face.style }));
    Promise.all(faces.map((face) => face.load())).then((loaded) => {
      for (const face of loaded) (document.fonts as unknown as { add(f: FontFace): void }).add(face);
      setReady(true);
    });
  }, []);
  if (!ready) return null;
  const shots: { key: string; node: JSX.Element }[] = [];
  for (const demo of demos as Demo[]) {
    for (const at of (sheet.at as number[])) {
      for (const layout of demo.component === "BigTelop" ? (["over"] as const) : (["full", "side"] as const)) {
        if (at !== 0.85 && layout === "side") continue;
        const width = layout === "side" ? Math.round(video.width * 0.58) : video.width;
        const frame = Math.round(demo.seconds * video.fps * at);
        shots.push({
          key: `${demo.component}-${layout}-${at}`,
          node: <Thumbnail component={DemoFrame} inputProps={{ demo, layout }} frameToDisplay={frame} durationInFrames={demo.seconds * video.fps} fps={video.fps} compositionWidth={width} compositionHeight={video.height} style={{ width: layout === "side" ? 557 : 960 }} />,
        });
      }
    }
  }
  for (const seconds of sheet.main as number[]) {
    shots.push({
      key: `main-${seconds}`,
      node: <Thumbnail component={MainVideo} frameToDisplay={Math.round(seconds * video.fps)} durationInFrames={timeline.totalFrames} fps={video.fps} compositionWidth={video.width} compositionHeight={video.height} style={{ width: 960 }} />,
    });
  }
  return (
    <>
      {shots.filter((shot) => !only || shot.key.startsWith(only)).map((shot) => (
        <figure key={shot.key} id={shot.key} style={{ background: backdrop }}>
          {shot.node}
          <figcaption>{shot.key}</figcaption>
        </figure>
      ))}
    </>
  );
};

createRoot(document.getElementById("app")!).render(<App />);
