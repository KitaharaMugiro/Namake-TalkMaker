import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { envelope, insideRoot } from "../src/mcp/server.mjs";
import { repoRoot } from "../src/host/generate.mjs";

const tempRoot = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "namake-mcp-")));

test("paths stay inside the root", () => {
  const root = tempRoot();
  assert.throws(() => insideRoot(root, "../x"), /外/);
  assert.throws(() => insideRoot(root, "/etc"), /外/);
  fs.symlinkSync(os.tmpdir(), path.join(root, "link"));
  assert.throws(() => insideRoot(root, "link/x"), /リンク/);
  assert.equal(insideRoot(root, "jobs"), path.join(root, "jobs"));
  fs.rmSync(root, { recursive: true, force: true });
});

test("the envelope has the same shape as the CLI's", () => {
  const root = tempRoot();
  const ok = envelope(root, "generate_job", { request: { title: "t", slug: "ep001" }, zip: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.result.archive, "jobs/ep001.zip");
  const bad = envelope(root, "generate_job", { request: { title: "t", slug: "ep001" }, request_path: "x.json" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, "input");
  fs.rmSync(root, { recursive: true, force: true });
});

test("the server answers over stdio", async () => {
  const root = tempRoot();
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(repoRoot, "src/mcp/server.mjs"), `--root=${root}`] }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["direction_candidates", "doctor", "generate_job", "job_status", "validate_request"]);
  const result = await client.callTool({ name: "generate_job", arguments: { request: { title: "MCP", slug: "ep002", differentiation: "自由に" } } });
  assert.equal(JSON.parse(result.content[0].text).ok, true);
  assert.ok(fs.readFileSync(path.join(root, "jobs/ep002/brief.md"), "utf8").includes("自由に"));
  await client.close();
  fs.rmSync(root, { recursive: true, force: true });
});
