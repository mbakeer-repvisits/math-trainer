const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9363; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp8-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
 chrome.stderr.on("data",()=>{});
 let page=null;
 for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
 const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener("open",r));
 let id=0;const pend=new Map();
 ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);
  if(m.method==="Runtime.exceptionThrown")console.log("EXC:",JSON.stringify(m.params.exceptionDetails.exception&&m.params.exceptionDetails.exception.description||"").slice(0,300));
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
 const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 await send("Page.navigate",{url:"file:///tmp/subtest.html"});await sleep(2000);
 const m=await send("Page.getLayoutMetrics"); const h=Math.min(Math.ceil(m.cssContentSize.height),2400);
 const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,clip:{x:0,y:0,width:390,height:h,scale:2}});
 fs.writeFileSync("/downloads/SUB2.png",Buffer.from(r.data,"base64")); console.log("saved h="+h);
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
