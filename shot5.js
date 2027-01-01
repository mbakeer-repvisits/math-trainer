const { spawn } = require("child_process");
const fs = require("fs");
const PORT = 9357;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const chrome = spawn("/usr/bin/google-chrome", ["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp5-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
  chrome.stderr.on("data",()=>{});
  let page=null;
  for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.addEventListener("open",r));
  let id=0;const pend=new Map();
  ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.method==="Runtime.exceptionThrown")console.log("EXC:",JSON.stringify(m.params.exceptionDetails).slice(0,300));if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
  const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
  await send("Page.enable");await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
  const ev=async(e)=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true});if(r.exceptionDetails)console.log("JSERR",JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description||"").slice(0,200));return r.result&&r.result.value;};
  const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));console.log("saved",n);};
  await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1200);
  await ev("localStorage.setItem('mt_mode','demo'); localStorage.setItem('mt_name','يوسف'); localStorage.removeItem('mt_grade');");
  await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(2000);
  console.log("cards:", await ev("document.querySelectorAll('[data-g]').length"));
  await shot("G-picker.png");
  await ev("document.querySelector('[data-g=\"g6\"]').click()"); await sleep(600);
  await shot("G-home-g6.png");
  console.log("subcards:", await ev("document.querySelectorAll('.subcard').length"), "grade:", await ev("localStorage.getItem('mt_grade')"));
  ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
