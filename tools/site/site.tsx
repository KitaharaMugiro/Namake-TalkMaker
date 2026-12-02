// The preview page: the same components the renderer uses, played in the
// browser. Built by tools/build-site.mjs from inside a generated job, so the
// relative imports below resolve to that job's files.
import { Player } from "@remotion/player";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AbsoluteFill } from "remotion";
import { kitRegistry } from "./kit";
import { colors, fontFamily, type Area } from "./kit/theme";
import { fontFaces } from "./lib/fonts.mjs";
import { MainVideo } from "./src/MainVideo";
import { style, timeline, video } from "./src/data";
import demos from "./site-demos.json";
import editJson from "./plan/edit.json";

type Demo = { component: string; what: string; layout: Area["layout"]; seconds: number; props: Record<string, unknown> };

const DemoFrame = ({ demo }: { demo: Demo }) => {
  const Component = kitRegistry[demo.component];
  const area: Area = { width: video.width, height: video.height, scale: video.height / 1080, safeBottom: video.height * 0.21, layout: demo.layout };
  return (
    <AbsoluteFill style={{ background: demo.layout === "over" ? "#3A3F3C" : colors.canvas, fontFamily }}>
      <Component props={demo.props} area={area} durationInFrames={demo.seconds * video.fps} />
    </AbsoluteFill>
  );
};

const playerStyle = { width: "100%", aspectRatio: `${video.width} / ${video.height}` };

const App = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const faces = (fontFaces(style) as { family: string; file: string; weight: string; style: string }[]).map((face) => new FontFace(face.family, `url("${face.file}")`, { weight: face.weight, style: face.style }));
    Promise.all(faces.map((face) => face.load())).then((loaded) => {
      for (const face of loaded) (document.fonts as unknown as { add(f: FontFace): void }).add(face);
      setReady(true);
    });
  }, []);
  if (!ready) return <p className="loading">フォントを読み込んでいます…</p>;
  return (
    <>
      <section>
        <h2>通しの見本</h2>
        <p>
          字幕、チャプターの札、画面の分け方（<code>side</code>・<code>full</code>・<code>over</code>）を続けて再生します。灰色の板は収録映像が入る場所です。
        </p>
        <Player component={MainVideo} durationInFrames={timeline.totalFrames} fps={video.fps} compositionWidth={video.width} compositionHeight={video.height} style={playerStyle} controls loop autoPlay />
        <details>
          <summary>この見本の plan/edit.json</summary>
          <pre>{JSON.stringify(editJson, null, 2)}</pre>
        </details>
      </section>
      <section>
        <h2>図解の部品</h2>
        <div className="grid">
          {(demos as Demo[]).map((demo) => (
            <article key={demo.component}>
              <Player component={DemoFrame} inputProps={{ demo }} durationInFrames={demo.seconds * video.fps} fps={video.fps} compositionWidth={video.width} compositionHeight={video.height} style={playerStyle} loop autoPlay controls />
              <h3>
                <code>{demo.component}</code>
                <span>{demo.what}</span>
              </h3>
              <details>
                <summary>props</summary>
                <pre>{JSON.stringify(demo.props, null, 2)}</pre>
              </details>
            </article>
          ))}
        </div>
      </section>
    </>
  );
};

createRoot(document.getElementById("app")!).render(<App />);
