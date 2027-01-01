const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9412; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp32-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
 chrome.stderr.on("data",()=>{});
 let page=null;
 for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
 const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener("open",r));
 let id=0;const pend=new Map();
 ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
 const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 const ev=async(e)=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true});if(r.exceptionDetails)console.log("ERR",(r.exceptionDetails.exception&&r.exceptionDetails.exception.description||"").slice(0,300));return r.result&&r.result.value;};
 const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));console.log("saved",n);};
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1200);
 await ev("localStorage.setItem('mt_mode','demo'); localStorage.setItem('mt_grade','g6'); localStorage.removeItem('mt_name');");
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1500);
 await ev("var k=document.getElementById('nameSkip'); if(k) k.click();"); await sleep(700);
 await ev("Math.random = function(){ return 0.45; };");
 await ev("document.querySelector('[data-go=\"math\"]').click()"); await sleep(700);
 await ev("document.querySelector('.lesson.all').click()"); await sleep(900);
 let found=0;
 for(let i=0;i<40 && found<2;i++){
   const badge = await ev("(document.querySelector('.qbadge')||{}).innerText||''");
   if(badge.includes("صح ولا غلط")){
     const st = await ev("(document.querySelector('.tfstmt')||{}).innerText||''");
     console.log("TF"+found, st);
     if(found===0) await shot("T1-tf.png");
     await ev("var t=document.querySelectorAll('[data-tf]'); if(t.length) t[0].click();"); await sleep(400);
     const fb = await ev("(document.querySelector('.fb')||document.querySelector('.feedback')||{}).innerText||''");
     console.log("  feedback:", fb);
     if(found===0) await shot("T2-tf-after.png");
     found++;
     await ev("var n=document.getElementById('next'); if(n && !n.disabled) n.click();"); await sleep(400);
     continue;
   }
   await ev("var o=document.querySelector('[data-opt]'); if(o){o.click();} else { var t=document.querySelector('[data-tf]'); if(t) t.click(); }");
   await sleep(250);
   await ev("var n=document.getElementById('next'); if(n && !n.disabled) n.click();"); await sleep(350);
 }
 console.log("found",found);
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
