// A trusted scene module exports build(THREE,renderer) => function render(seconds).
import puppeteer from "puppeteer-core";
import {readFileSync, existsSync} from "node:fs";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {resolve} from "node:path";
const [scene,out,d="10",w="1920",h="1080",rate="30"] = process.argv.slice(2);
const [seconds,width,height,fps]=[d,w,h,rate].map(Number);
if(!scene || !out || ![seconds,width,height,fps].every(n=>Number.isFinite(n)&&n>0)|| existsSync(out)) throw new Error("入力と新しい出力先、秒数、幅、高さ、fps を指定してください。");
const files = new Map([["scene.js",readFileSync(scene)],...["three.module.js","three.core.js"].map(f=>[f,readFileSync(new URL("./node_modules/three/build/"+f,import.meta.url))])]);
const browser=await puppeteer.launch({executablePath:process.env.NAMAKE_BROWSER,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling","--disable-dev-shm-usage"]});
let enc;
try{
  const page=await browser.newPage();
  await page.setViewport({width,height,deviceScaleFactor:1});
  await page.setRequestInterception(true);
  page.on("request", req=>{
    const url=new URL(req.url());
    if(url.origin!=="https://namake.invalid") return req.abort();
    if(url.pathname==="/") return req.respond({contentType:"text/html",body:"<!doctype html><body style='margin:0'>"});
    const body=files.get(url.pathname.slice(1));
    return body ? req.respond({contentType:"application/javascript",body}) : req.abort();
  });
  page.on("pageerror",error=>console.error(error.message));
  page.on("console",msg=>{if(msg.type()==="error") console.error(msg.text());});
  await page.goto("https://namake.invalid/");
  await page.evaluate(async()=>{
    const THREE=await import("/three.module.js");
    const {build}=await import("/scene.js");
    const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(innerWidth,innerHeight);
    document.body.append(renderer.domElement);
    const render=await build(THREE,renderer);
    window.frameAt=async t=>{await render(t);return renderer.domElement.toDataURL("image/jpeg",.975).split(",")[1];};
  });
  enc=spawn("ffmpeg",["-nostdin","-loglevel","error","-n","-f","image2pipe","-framerate",String(fps),"-vcodec","mjpeg","-i","pipe:0","-an","-c:v","libx264","-preset","veryfast","-crf","14","-pix_fmt","yuv420p","-movflags","+faststart",resolve(out)],{stdio:["pipe","inherit","inherit"]});
  const closed=once(enc,"close");
  enc.stdin.on("error",error=>console.error(error.message));
  for (let i=0;i<Math.round(seconds*fps);i++) {
    if(enc.exitCode!==null) throw new Error("FFmpeg が停止しました。");
    const frame=await page.evaluate(t=>window.frameAt(t),i/fps);
    if(!enc.stdin.write(Buffer.from(frame,"base64"))) await once(enc.stdin,"drain");
  }
  enc.stdin.end();
  if((await closed)[0]) throw new Error("FFmpeg で書き出せませんでした。");
} finally {
  if(enc?.exitCode===null) enc.kill();
  await browser.close();
}
