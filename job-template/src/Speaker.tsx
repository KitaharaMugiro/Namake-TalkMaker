import { AbsoluteFill, OffthreadVideo, Series, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { overlays, source, style, timeline } from "./data";
import { activeStage, mix, speakerRect } from "./layout";

const staged = overlays.filter((overlay) => overlay.layout !== "over");

// Before a recording exists, a plain stand-in keeps diagrams previewable.
const StandIn = () => (
  <AbsoluteFill
    style={{
      background: "#3A3F3C",
      color: "#9AA3A0",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 34,
      fontWeight: 700,
    }}
  >
    収録前（ここに本人の映像）
  </AbsoluteFill>
);

export const Speaker = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const stage = activeStage(frame, staged);
  const full = speakerRect("over", width, height);
  const target = stage ? speakerRect(stage.overlay.layout, width, height) : full;
  const t = stage ? stage.t : 0;
  const opacity = stage?.overlay.layout === "solo" ? 1 - t : 1;

  return (
    <div
      style={{
        position: "absolute",
        left: mix(full.x, target.x, t),
        top: mix(full.y, target.y, t),
        width: mix(full.w, target.w, t),
        height: mix(full.h, target.h, t),
        borderRadius: mix(full.r, target.r, t),
        overflow: "hidden",
        opacity,
      }}
    >
      {timeline.virtual || !source.file ? (
        <StandIn />
      ) : (
        <Series>
          {timeline.segments.map((segment) => (
            <Series.Sequence key={segment.outStartFrame} durationInFrames={segment.frames}>
              <OffthreadVideo
                src={staticFile(source.file as string)}
                trimBefore={segment.srcStartFrame}
                // The sound comes from public/cut-audio.wav (MainVideo), joined
                // sample-accurately with a crossfade at every cut.
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: `${(style.speaker?.focus_x ?? 0.5) * 100}% 50%`,
                }}
              />
            </Series.Sequence>
          ))}
        </Series>
      )}
    </div>
  );
};
