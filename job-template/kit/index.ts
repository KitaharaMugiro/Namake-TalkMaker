// The kit: ready-made diagrams for a talk video.
//
// These are a starting point, not a fence. When a talk needs a picture the
// kit does not have, draw it in overlays/ for that episode. When the same
// custom picture is needed a third time, move it here and add its name to
// kit/manifest.json.
import type { ComponentType } from "react";
import { Balance } from "./Balance";
import { BigTelop } from "./BigTelop";
import { Compare } from "./Compare";
import { KeyPoints } from "./KeyPoints";
import { Quadrant } from "./Quadrant";
import { StrikeList } from "./StrikeList";
import type { OverlayProps } from "./theme";

export type OverlayComponent = ComponentType<OverlayProps<any>>;

export const kitRegistry: Record<string, OverlayComponent> = {
  Balance,
  BigTelop,
  Compare,
  KeyPoints,
  Quadrant,
  StrikeList,
};
