const { spawn } = require("child_process");
const fs = require("fs");
const PORT = 9351;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "file:///workspace/math-trainer/index.html";
(async () => {
  const chrome = spawn("/usr/bin/google-chrome", ["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp2-"+Date.now(),"--window-size=390,844","--hide-scrollbars","--font-render-hinting=none","about:blank"]);
  chrome.stderr.on("data",()=>{});
  let page=null;
  for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
  if(!page){console.error("no chrome");process.exit(1);}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.addEventListener("open",r));
  let id=0;const pend=new Map();
  ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
  const send=(method,params)=>new Promise((res,rej)=>{const i=++id;pend.set(i,m=>m.error?rej(new Error(method+JSON.stringify(m.error))):res(m.result));ws.send(JSON.stringify({id:i,method,params:params||{}}));});
  await send("Page.enable");await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
  const ev=async(e,a)=>{const r=await send("Runtime.evaluate",{expression:e,awaitPromise:!!a,returnByValue:true});if(r.exceptionDetails)console.error("ERR",JSON.stringify(r.exceptionDetails).slice(0,300));return r.result&&r.result.value;};
  const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));console.log("saved",n);};
  await send("Page.navigate",{url:BASE});await sleep(1200);
  await shot("L1-splash.png");
  await sleep(2600);
  await shot("L2-home.png");
  console.log("brand:", await ev("document.querySelector('.brand span, .topbar span') && document.querySelector('.brand span, .topbar span').textContent"));
  console.log("title:", await ev("document.title"));
  ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
