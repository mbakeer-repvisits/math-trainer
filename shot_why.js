const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9470; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp9470-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
 chrome.stderr.on("data",()=>{});
 let page=null;
 for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
 const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener("open",r));
 let id=0;const pend=new Map();
 ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
 const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 const ev=async(e)=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)console.log("ERR",(r.exceptionDetails.exception&&r.exceptionDetails.exception.description||"").slice(0,200));return r.result&&r.result.value;};
 const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));console.log("saved",n);};
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1200);
 await ev("localStorage.setItem('mt_mode','demo'); localStorage.setItem('mt_grade','g5'); localStorage.setItem('mt_name','');");
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1500);
 console.log("format audit:", await ev(`(function(){
   var bad=0, whyTotal=0, n=0;
   DATA.questions.forEach(function(q){
     for(var i=0;i<20;i++){ var c=__dbg.prep(q); n++; if(c.fmt==='why'){ whyTotal++; if(!__dbg.whyFits(c)) bad++; } }
   });
   return 'samples='+n+' why='+whyTotal+' why-on-numeric='+bad;
 })()`));
 console.log("meter q why count:", await ev(`(function(){
   var q=DATA.questions.filter(function(x){return x.id==='g5-math-29';})[0]; var c={why:0,mc:0,tf:0,type:0};
   for(var i=0;i<50;i++){ var p=__dbg.prep(q); c[p.fmt]=(c[p.fmt]||0)+1; }
   return JSON.stringify(c);
 })()`));
 await ev("var k=document.getElementById('nameSkip'); if(k) k.click();"); await sleep(500);
 await ev("__dbg.start('math', null, 'g5m6')"); await sleep(800);
 // walk to the meter question
 for(let i=0;i<12;i++){
   const qid = await ev("(__dbg.getS().qs[__dbg.getS().i]) ? __dbg.getS().qs[__dbg.getS().i].id : ''");
   if(qid==='g5-math-29') break;
   await ev("var o=document.querySelector('[data-opt]'); if(o) o.click(); var t=document.querySelector('[data-tf]'); if(t) t.click(); var ti=document.getElementById('tin'); if(ti){ti.value='١'; ti.dispatchEvent(new Event('input',{bubbles:true}));}");
   await sleep(250);
   await ev("var w=document.getElementById('whyShow'); if(w) w.click();");
   await ev("var n=document.getElementById('next'); if(n && !n.disabled) n.click();");
   await sleep(400);
 }
 console.log("now on:", await ev("(__dbg.getS().qs[__dbg.getS().i]) ? __dbg.getS().qs[__dbg.getS().i].id + ' fmt=' + __dbg.getS().qs[__dbg.getS().i].fmt : 'none'"));
 await shot("W1-meter-mc.png");
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
