// Everything the composition draws comes from these four files.
import projectJson from "../project.json";
import editJson from "../plan/edit.json";
import sourceJson from "../work/source.json";
import styleJson from "../channel/style.json";
import {
  buildTimeline,
  resolveCaptions,
  resolveChapters,
  resolveOverlays,
} from "../lib/timeline.mjs";

export type Layout = "over" | "side" | "full" | "solo";

export type Segment = { srcStartFrame: number; frames: number; outStartFrame: number };
export type Timeline = { fps: number; virtual: boolean; segments: Segment[]; totalFrames: number };
export type ResolvedCaption = { index: number; from: number; to: number; text: string };
export type ResolvedOverlay = {
  index: number;
  id: string;
  component: string;
  layout: Layout;
  captions: "show" | "hide";
  props: Record<string, unknown>;
  from: number;
  to: number;
};
export type ResolvedChapter = { index: number; frame: number; seconds: number; title: string };

export type Style = {
  colors: Record<string, string>;
  font?: { family: string; file: string };
  fonts?: Record<string, { family: string; style?: string; files: Record<string, string> }>;
  caption: { style?: "cushion" | "outline" | "box"; font_size: number; max_lines: number; bottom: number; width: number };
  speaker: { focus_x: number };
  chapter_tag: boolean;
};

type Bgm = { file: string; volume?: number } | null;

export const project = projectJson as { title: string; video: { width: number; height: number; fps: number } };
export const video = project.video;
export const style = styleJson as unknown as Style;
export const source = sourceJson as { ingested: boolean; file?: string };
export const edit = editJson as { bgm?: Bgm };

export const timeline = buildTimeline(editJson, sourceJson, video.fps) as Timeline;
export const captions = resolveCaptions(timeline, editJson) as ResolvedCaption[];
export const overlays = resolveOverlays(timeline, editJson) as ResolvedOverlay[];
export const chapters = resolveChapters(timeline, editJson) as ResolvedChapter[];
