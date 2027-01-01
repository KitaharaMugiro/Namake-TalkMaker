import {existsSync, readFileSync, accessSync, constants, statSync, globSync} from "node:fs";
import {join, resolve, delimiter} from "node:path";
import {briefText, route, tools} from "../lib/route.mjs";

const home = resolve(process.env.NAMAKE_STUDIO_HOME || ".");
const local = (...parts) => join(home,".studio",...parts);
const exists = path => {try {accessSync(path,constants.X_OK);return statSync(path).isFile();} catch {return false;}};
const command = name => (process.env.PATH || "").split(delimiter).some(p => p && exists(join(p,name)));
const pkg = name => existsSync(join(home,"studio/node_modules",name,"package.json"));
const app = name => exists(local("apps",name+".app","Contents/MacOS",name)) || exists("/Applications/"+name+".app/Contents/MacOS/"+name);
const py = name => exists(local("py/bin",name));
const installed = (env, name) => globSync("lib/python*/site-packages/"+name+"/__init__.py",{cwd:local(env)}).length>0;
const comfy = exists(local("comfy/bin/python")) && existsSync(local("src/ComfyUI/main.py"));
const voice = exists(local("voice/bin/python")) && ["conds.pt","ve.pt","s3gen.pt","t3_mtl23ls_v2.safetensors","grapheme_mtl_merged_expanded_v1.json"].every(f=>existsSync(local("models/chatterbox",f)));
const wan = ["diffusion_models/wan2.2_ti2v_5B_fp16.safetensors","text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors","vae/wan2.2_vae.safetensors"].every(f=>existsSync(local("src/ComfyUI/models",f)));
const check = (ok, reason, mode="ローカル") => ok ? {available:true, mode} : {available:false, reason};
const states = {
  HyperFrames:check(pkg("hyperframes") || command("hyperframes"),"HyperFrames が見つかりません。"),
  Manim:check(py("manim") || command("manim"),"Manim が見つかりません。"),
  MoviePy:check(py("python") && installed("py","moviepy"),"MoviePy の専用環境が必要です。"),
  ComfyUI:check(comfy,"ComfyUI の専用環境が必要です。","ローカル API・モデルは別途確認"),
  "Three.js":check(pkg("three") && pkg("puppeteer-core"),"Three.js とブラウザが必要です。"),
  "Blender MCP":check(app("Blender") && (py("mcp-for-blender") || command("mcp-for-blender")),"Blender と MCP が必要です。","起動時に接続"),
  "Wan2.2":check(comfy && wan,"ComfyUI 用の Wan2.2 5B、UMT5、VAE が必要です。","モデルあり・推論は別途確認"),
  OpenCut:check(true,null,"Web・素材の読み込みは手動"),
  FFmpeg:check(command("ffmpeg") && command("ffprobe"),"ffmpeg と ffprobe が必要です。"),
  LosslessCut:check(app("LosslessCut"),"LosslessCut が見つかりません。","アプリ"),
  "Fish Speech":check(false,"モデルとローカルの音声サーバーが必要です。"),
  Chatterbox:check(voice && installed("voice","chatterbox"),"多言語モデルと Python 環境が必要です。"),
  AudioCraft:check(exists(local("audio/bin/python")) && existsSync(local("models/musicgen-small/state_dict.bin")) && existsSync(local("models/musicgen-small/compression_state_dict.bin")),"推論用の環境とモデルが必要です。","非商用モデル")
};
const args=process.argv.slice(2);
if (args.includes("--fish-local")) {
  try {
    const reply=await fetch("http://127.0.0.1:8080/v1/health",{redirect:"error",signal:AbortSignal.timeout(1500)});
    if (reply.ok && (await reply.json()).status==="ok") states["Fish Speech"]=check(true,null,"ローカル API");
  } catch { /* optional service */ }
}
const file=args.find(a=>a.startsWith("--request="))?.slice(10);
const message=args.filter(a=>!a.startsWith("--")).join(" ");
const request=file || (!message && existsSync("request.json") ? "request.json" : null);
const text=(request ? briefText(JSON.parse(readFileSync(request,"utf8"))) : "")+" "+message;
const inventory=args.includes("--doctor") || !text.trim();
const result=inventory ? states : route(text,states);
if(args.includes("--json")) console.log(JSON.stringify(result,null,2));
else if(inventory) for(const name of tools) console.log(name+"　"+(states[name].mode || "未設定　"+states[name].reason));
else {
  console.log(result.workflow+(result.aspect ? "　"+result.aspect : ""));
  for(const item of result.plan) console.log(item.tool+"　"+item.role+"（"+item.mode+"）");
  for(const item of result.pending) console.log("保留　"+item.tool+"　"+item.reason);
  for(const message of result.skipped) console.log(message);
}
