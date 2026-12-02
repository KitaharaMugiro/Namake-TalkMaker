// Everything the entrances (CLI, MCP, the browser form) share.
// Pure: no Node, no DOM, no file access.
export { DEFAULTS, FREE_TEXT, KNOWN, LIMITS, SLUG_PATTERN, normalizeRequest } from "./request.mjs";
export { AXES, CANDIDATE_MESSAGE, directionCandidates, formatCandidate } from "./candidates.mjs";
export { briefMarkdown, buildJobFiles, buildJobZip, isSafeJobPath, projectJson, requestJson } from "./job.mjs";
export { crc32, zipFiles } from "./zip.mjs";
export { GENERATOR } from "./version.mjs";
