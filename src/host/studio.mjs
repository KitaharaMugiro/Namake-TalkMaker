// Local launchers. No installers, implicit downloads, or shell evaluation.
import {fileURLToPath} from "node:url";
import {join, resolve} from "node:path";
import {readFileSync, existsSync, writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";

const base = fileURLToPath(new URL("../../",import.meta.url));
const local = path => join(base,".studio",path);
const script = path => join(base,"studio",path);
const python = local("py/bin/python");
const browser = process.env.NAMAKE_BROWSER || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [task,...args] = process.argv.slice(2);
function run(file, params, extra={}) {
  const response=spawnSync(file,params,{stdio:"inherit",env:{
    ...process.env,HF_HOME:local("cache"),PKUSEG_HOME:local("cache/pkuseg"),HF_HUB_OFFLINE:"1",HF_HUB_DISABLE_TELEMETRY:"1",
    PYTORCH_ENABLE_MPS_FALLBACK:"1", DISABLE_TELEMETRY:"1", BLENDER_MCP_SAFE_MODE:"1",BLENDER_HOST:"127.0.0.1",
    HYPERFRAMES_NO_TELEMETRY:"1",HYPERFRAMES_BROWSER_PATH:browser, NAMAKE_BROWSER:browser, ...extra
  }});
  if (response.error) throw response.error;
  if (response.status!==0) process.exitCode=response.status??1;
}
async function post(url,payload) {
  const res=await fetch(url,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(300000)});
  if(!res.ok) throw new Error("HTTP "+res.status+" "+(await res.text()).slice(0,600));
  return res;
}
function need(usage) {throw new Error("使い方　npm run video -- "+usage);}
const required=i=>{if(!args[i]) need(task+" <入力>"); return args[i];};
async function main(){
  switch(task){
    case "voice": return run(local("voice/bin/python"),[script("narrate.py"),...args]);
    case "manim": return run(python,["-m","manim",...args]);
    case "moviepy": return run(python,args,{IMAGEIO_FFMPEG_EXE:"ffmpeg",FFMPEG_BINARY:"ffmpeg"});
    case "three": return run(process.execPath,[script("three-render.mjs"),...args]);
    case "html": return run(script("node_modules/.bin/hyperframes"),["render",...args]);
    case "check": {
      const input=resolve(required(0));
      run("ffprobe",["-v","error","-show_entries","stream=codec_name,width,height,avg_frame_rate,nb_frames,sample_rate,duration","-of","json",input]);
      if(!process.exitCode) run("ffmpeg",["-v","error","-xerror","-i",input,"-map","0:v:0","-map","0:a?","-f","null","-"]);
      return;
    }
    case "cut": {
      const [input,from,duration,out]=args;
      if (!out || !Number.isFinite(+from) || +from<0 || !Number.isFinite(+duration) || +duration<=0) need("cut <素材> <開始秒> <秒数> <出力>");
      return run("ffmpeg",["-nostdin","-v","error","-n","-ss",from,"-i",resolve(input),"-t",duration,"-map","0:v:0","-map","0:a?","-c","copy",resolve(out)]);
    }
    case "lossless":return run("open",["-a",local("apps/LosslessCut.app"),...args.map(f=>resolve(f))]);
    case "opencut":return run("open",["https://opencut.app/"]);
    case "blender":return run(local("apps/Blender.app/Contents/MacOS/Blender"),["--factory-startup","--offline-mode","--python",script("blender-addon.py")]);
    case "scene":return run(process.execPath,[script("blender-check.mjs")]);
    case "mcp":return run(local("py/bin/mcp-for-blender"),["--host","127.0.0.1","--port","9876"]);
    case "comfy":return run(local("comfy/bin/python"),[local("src/ComfyUI/main.py"),"--listen","127.0.0.1","--port","8188","--offline","--disable-auto-launch","--disable-all-custom-nodes"]);
    case "wan":
    case "workflow": {
      let graph;
      if(task==="wan"){
        const prompt=required(0);
        const names=["diffusion_models/wan2.2_ti2v_5B_fp16.safetensors","text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors","vae/wan2.2_vae.safetensors"];
        const missing=names.filter(n=>!existsSync(local("src/ComfyUI/models/"+n)));
        if(missing.length) throw new Error("不足しているモデル　"+missing.join("、"));
        graph=JSON.parse(readFileSync(script("wan.json")));
        graph["6"].inputs.text=prompt;
      } else graph=JSON.parse(readFileSync(required(0)));
      if (graph.nodes || !Object.values(graph).every(node=>typeof node?.class_type==="string")) throw new Error("ComfyUI の API 形式の JSON を指定してください。");
      const result=await post("http://127.0.0.1:8188/api/prompt",{prompt:graph});
      console.log(JSON.stringify(await result.json()));
      return;
    }
    case "fish": {
      const out=resolve(required(1));
      if(existsSync(out)) throw new Error("同名のファイルがあります。");
      const res=await post("http://127.0.0.1:8080/v1/tts",{text:readFileSync(required(0),"utf8"),format:"wav",streaming:false});
      const bytes=Buffer.from(await res.arrayBuffer());
      if(bytes.toString("ascii",0,4)!=="RIFF" || bytes.toString("ascii",8,12)!=="WAVE") throw new Error("音声を取得できませんでした。");
      writeFileSync(out,bytes,{flag:"wx"});
      return;
    }
    case "audiocraft": {
      if(!existsSync(local("audio/bin/python"))) throw new Error("AudioCraft の推論環境がありません。");
      if(!args.includes("--noncommercial")) need("audiocraft <説明> <出力.wav> --noncommercial");
      return run(local("audio/bin/python"),[script("audio.py"),required(0),required(1)],{PYTHONPATH:local("src/audiocraft")});
    }
    default: need("html | three | manim | moviepy | voice | check | cut | lossless | opencut | blender | scene | mcp | comfy | workflow | wan | fish | audiocraft");
  }
}
main().catch(error=>{ console.error(error.message);process.exitCode=1; });
