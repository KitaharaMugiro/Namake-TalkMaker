import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const client = new Client({name:"namake-scene", version:"1.0.0"});
const transport = new StdioClientTransport({
  command: root + ".studio/py/bin/mcp-for-blender",
  env: {PATH:process.env.PATH, HOME:process.env.HOME, DISABLE_TELEMETRY:"1", BLENDER_MCP_SAFE_MODE:"1", BLENDER_HOST:"127.0.0.1"}
});
try {
  await client.connect(transport);
  const response = await client.callTool({name:"get_scene_info", arguments:{}});
  console.log(response.content[0].text);
  if (response.isError || !/Cube|[1-9]\d* object/i.test(response.content[0].text)) process.exitCode=1;
} finally { await client.close(); }
