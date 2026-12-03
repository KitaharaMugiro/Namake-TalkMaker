import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { kitRegistry } from "../kit";
import { backdrop, fontFamily, type Area } from "../kit/theme";
import { episodeRegistry } from "../overlays";
import { Captions } from "./Captions";
import { ChapterTag } from "./ChapterTag";
import { Speaker } from "./Speaker";
import { edit, overlays, source, timeline, type ResolvedOverlay } from "./data";
import { panelRect, progress } from "./layout";

const registry = { ...kitRegistry, ...episodeRegistry };
const staged = overlays.filter((overlay) => overlay.layout !== "over");
const onTop = overlays.filter((overlay) => overlay.layout === "over");

const Overlay = ({ overlay }: { overlay: ResolvedOverlay }) => {
  const frame = useCurrentFrame(); // relative to this overlay's Sequence
  const { width, height } = useVideoConfig();
  const Component = registry[overlay.component];
  if (!Component) {
    throw new Error(
      `overlay "${overlay.id}" は component "${overlay.component}" を使っていますが、kit にも overlays/index.tsx の episodeRegistry にもありません。`,
    );
  }
  const duration = overlay.to - overlay.from;
  const rect = panelRect(overlay.layout, width, height);
  const isStage = overlay.layout !== "over";
  const t = isStage ? progress(frame, { from: 0, to: duration }) : 1;
  const area: Area = {
    width: rect.w,
    height: rect.h,
    scale: height / 1080,
    safeBottom: height * 0.21,
    layout: overlay.layout,
  };
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        overflow: "hidden",
        background: "transparent",
        opacity: t,
        transform: overlay.layout === "side" ? `translateX(${(1 - t) * 48}px)` : undefined,
        willChange: "transform",
      }}
    >
      <Component props={overlay.props} area={area} durationInFrames={duration} />
    </div>
  );
};

const overlaySequence = (overlay: ResolvedOverlay) => (
  <Sequence key={overlay.id} from={overlay.from} durationInFrames={overlay.to - overlay.from} layout="none" name={overlay.id}>
    <Overlay overlay={overlay} />
  </Sequence>
);

export const MainVideo = () => (
  <AbsoluteFill style={{ backgroundColor: backdrop, fontFamily, isolation: "isolate" }}>
    {staged.map(overlaySequence)}
    <Speaker />
    {onTop.map(overlaySequence)}
    <Captions />
    <ChapterTag />
    {!timeline.virtual && source.file ? <Audio src={staticFile("cut-audio.wav")} /> : null}
    {edit.bgm?.file ? <Audio src={staticFile(edit.bgm.file)} volume={edit.bgm.volume ?? 0.08} loop /> : null}
  </AbsoluteFill>
);

