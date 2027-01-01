import {test} from "node:test";
import assert from "node:assert/strict";
import {route,tools,briefText} from "../job-template/lib/route.mjs";
const available = Object.fromEntries(tools.map(t=>[t,{available:true}]));
const names = (brief, states=available)=>route(brief,states).plan.map(p=>p.tool);
test("composes tools and respects the requested aspect ratio",()=>{
  assert.deepEqual(names("3D商品の縦型広告。ナレーション、BGM、タイトルと図解を合成"),["Manim","Blender MCP","Three.js","HyperFrames","MoviePy","Chatterbox","FFmpeg"]);
  assert.equal(route("TikTok",available).aspect,"9:16");
  assert.equal(route("横長のショート",available).aspect,"16:9");
});
test("unavailable tools stay pending",()=>{
  const result=route("AI動画を生成、Fish Speech で読み上げ", {...available,"Wan2.2":null,"Fish Speech":null});
  assert.deepEqual(result.pending.map(p=>p.tool), ["Wan2.2","Fish Speech"]);
  assert.deepEqual(result.plan.map(p=>p.tool), ["ComfyUI","Chatterbox","FFmpeg"]);
});
test("no inferred consent and no incidental transcript commands",()=>{
  assert.deepEqual(names("無音の動画。BGMなし、ナレーション不要"),["FFmpeg"]);
  assert.deepEqual(names(briefText({title:"雑談",script:"実写風のAI動画生成"})),["FFmpeg"]);
  assert.deepEqual(names("音声クローン"),["FFmpeg"]);
  assert.deepEqual(names("切り抜き、ブラウザで編集"),["LosslessCut","MoviePy","OpenCut","FFmpeg"]);
  assert.deepEqual(names("音楽と効果音を入れる"),["AudioCraft","FFmpeg"]);
});
test("accepts explicit names and opt-outs without forcing an editor",()=>{
  assert.deepEqual(names("LosslessCut"), ["LosslessCut","FFmpeg"]);
  assert.deepEqual(names("図解は不要、ナレーションを入れず、非商用のBGMを使う"), ["AudioCraft","FFmpeg"]);
  assert.deepEqual(names("Chatterboxで音声合成"),["Chatterbox","FFmpeg"]);
  assert.deepEqual(names("音声合成",{...available,Chatterbox:null}),["Fish Speech","FFmpeg"]);
  assert.deepEqual(names("MoviePy は使わず動画を連結"),["FFmpeg"]);
});
