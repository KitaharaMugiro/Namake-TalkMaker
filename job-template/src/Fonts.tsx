import { useEffect, useState, type ReactNode } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";
import { style } from "./data";

// The font ships with the job (public/fonts), so a render never depends on
// what happens to be installed on the machine.
export const Fonts = ({ children }: { children: ReactNode }) => {
  const [handle] = useState(() => delayRender("Loading the bundled font"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const font = new FontFace(style.font.family, `url("${staticFile(style.font.file)}")`, {
      weight: "100 900",
      style: "normal",
    });
    font
      .load()
      .then(() => {
        (document.fonts as unknown as { add(face: FontFace): void }).add(font);
        setReady(true);
        continueRender(handle);
      })
      .catch((error) => cancelRender(error));
  }, [handle]);
  return ready ? <>{children}</> : null;
};
