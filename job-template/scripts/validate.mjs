// npm run validate [-- --final] [--json]
//
// Runs the gates and prints the advice. Exit code 1 when a gate fails.
// Gates and advice are defined in lib/checks.mjs — read the header there
// before adding one.

import { runChecks } from "../lib/checks.mjs";
import {
  exists, fail, fingerprint, overlayComponents, parseArgs, prepare, readJson, readText, writeJson,
} from "./lib.mjs";

function main() {
  const { flags } = parseArgs();
  prepare();
  const stage = flags.final ? "final" : "plan";
  const report = runChecks({
    stage,
    project: readJson("project.json"),
    style: readJson("channel/style.json", {}),
    edit: readJson("plan/edit.json"),
    source: readJson("work/source.json", { ingested: false }),
    transcript: readJson("work/transcript.json", null),
    silences: readJson("work/silences.json", null),
    levels: readJson("work/levels.json", null),
    script: readText("plan/script.md"),
    review: readText("reports/review.md"),
    final: stage === "final" ? readJson("reports/final.json", null) : null,
    fingerprint: stage === "final" ? fingerprint() : null,
    components: overlayComponents(),
    exists,
  });
  writeJson(stage === "final" ? "reports/validate-final.json" : "reports/validate.json", report);

  if (flags.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`検査（${stage === "final" ? "完成" : "編集計画"}）: ${report.verdict === "pass" ? "合格" : "不合格"}`);
    if (report.duration_sec !== null) {
      console.log(`完成尺: ${report.duration_sec}秒${report.virtual ? "（収録前の仮の長さ）" : ""}`);
    }
    for (const gate of report.gates) {
      console.log(`  ${gate.ok ? "○" : "×"} ${gate.title}`);
      for (const problem of gate.problems.slice(0, 8)) console.log(`      - ${problem}`);
      if (gate.problems.length > 8) console.log(`      - ほか${gate.problems.length - 8}件（reports/ の JSON に全件）`);
    }
    if (report.advisories.length > 0) {
      console.log("助言（合否には入りません）:");
      for (const advice of report.advisories) console.log(`  ・${advice.message}`);
    }
  }
  if (report.verdict !== "pass") process.exitCode = 1;
}

try {
  main();
} catch (error) {
  fail(error);
  process.exitCode = 2;
}
