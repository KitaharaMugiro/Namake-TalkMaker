import { Composition } from "remotion";
import { Fonts } from "./Fonts";
import { MainVideo } from "./MainVideo";
import { timeline, video } from "./data";

export const Root = () => (
  <Composition
    id="Main"
    component={Main}
    width={video.width}
    height={video.height}
    fps={video.fps}
    durationInFrames={timeline.totalFrames}
  />
);

const Main = () => (
  <Fonts>
    <MainVideo />
  </Fonts>
);
