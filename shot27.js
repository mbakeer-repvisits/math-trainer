const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9403; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp23-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
 chrome.stderr.on("data",()=>{});
 let page=null;
 for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
 const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener("open",r));
 let id=0;const pend=new Map();
 ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
 const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 const ev=async(e)=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true});if(r.exceptionDetails)console.log("ERR",(r.exceptionDetails.exception&&r.exceptionDetails.exception.description||"").slice(0,200));return r.result&&r.result.value;};
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1000);
 await ev("localStorage.setItem('mt_mode','demo'); localStorage.removeItem('mt_name'); localStorage.setItem('mt_grade','g3');");
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1600);
 await ev("var k=document.getElementById('nameSkip'); if(k) k.click();"); await sleep(900);
 await (async()=>{const r=await send('Page.captureScreenshot',{format:'png'});require('fs').writeFileSync('/downloads/N1-home-noname.png',Buffer.from(r.data,'base64'));console.log('saved S7');})();
 console.log("CARDS:", await ev("Array.prototype.map.call(document.querySelectorAll('.subcard'), function(c){return c.querySelector('h3').innerText+'='+c.querySelector('.spill').innerText}).join(' | ')"));
 console.log("FOOT:", await ev("document.querySelector('.foot').innerText"));
 console.log("SECT:", await ev("document.querySelector('.secttitle').innerText"));
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
