const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9409; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp29-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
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
 const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));console.log("saved",n);};
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(900);
 await ev("localStorage.setItem('mt_mode','demo'); localStorage.setItem('mt_grade','g6'); localStorage.removeItem('mt_name');");
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1500);
 await ev("var k=document.getElementById('nameSkip'); if(k) k.click();"); await sleep(800);
 await ev("document.querySelector('[data-go=\"science\"]').click()"); await sleep(700);
 await ev("document.querySelector('.lesson.all').click()"); await sleep(900);
 for(let i=0;i<8;i++){
   const badge = await ev("(document.querySelector('.qbadge')||{}).innerText||''");
   console.log("Q"+i+":", badge, "|", (await ev("(document.querySelector('.qtext')||{}).innerText||''")).slice(0,60), "| nextDisabled:", await ev("(document.getElementById('next')||{}).disabled"));
   if(badge.includes("علل")){ await shot("F-why.png"); }
   if(badge.includes("صح أم غلط")){ await shot("F-tf.png"); }
   // answer: click first option / tf صح / reveal+self
   await ev("var o=document.querySelector('[data-opt]'); if(o){o.click();} else { var t=document.querySelector('[data-tf]'); if(t) t.click(); else { var w=document.getElementById('whyShow'); if(w){w.click(); setTimeout(function(){var s=document.querySelector('[data-self]'); if(s) s.click();},150);} } }");
   await sleep(500);
   await ev("var n=document.getElementById('next'); if(n && !n.disabled) n.click();"); await sleep(600);
 }
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
