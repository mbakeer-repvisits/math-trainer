const { spawn } = require("child_process");
const fs = require("fs");
const PORT = 9355;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const chrome = spawn("/usr/bin/google-chrome", ["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp4-"+Date.now(),"--window-size=390,844","about:blank"]);
  chrome.stderr.on("data",()=>{});
  let page=null;
  for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.addEventListener("open",r));
  let id=0;const pend=new Map();
  ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);
    if(m.method==="Runtime.exceptionThrown") console.log("EXC:", JSON.stringify(m.params.exceptionDetails).slice(0,600));
    if(m.method==="Log.entryAdded") console.log("LOG:", m.params.entry.level, (m.params.entry.text||"").slice(0,300));
    if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
  const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
  await send("Page.enable");await send("Runtime.enable");await send("Log.enable");
  await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(2500);
  const ev=async(e)=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true});return r.result&&r.result.value;};
  console.log("DATA:", await ev("typeof window.DATA"), "GRADES:", await ev("typeof window.GRADES"), "home:", await ev("typeof window.home"), "gradeScreen:", await ev("typeof window.gradeScreen"));
  ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
