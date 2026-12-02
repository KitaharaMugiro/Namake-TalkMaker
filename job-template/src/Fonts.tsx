import { useEffect, useState, type ReactNode } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";
import { fontFaces } from "../lib/fonts.mjs";
import { style } from "./data";

type Face = { family: string; file: string; weight: string; style: string };

// The fonts ship with the job (public/fonts), so a render never depends on
// what happens to be installed on the machine.
export const Fonts = ({ children }: { children: ReactNode }) => {
  const [handle] = useState(() => delayRender("Loading the bundled fonts"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const faces = (fontFaces(style) as Face[]).map((face) => new FontFace(face.family, `url("${staticFile(face.file)}")`, { weight: face.weight, style: face.style }));
    Promise.all(faces.map((face) => face.load()))
      .then((loaded) => {
        for (const face of loaded) (document.fonts as unknown as { add(face: FontFace): void }).add(face);
        setReady(true);
        continueRender(handle);
      })
      .catch((error) => cancelRender(error));
  }, [handle]);
  return ready ? <>{children}</> : null;
};
