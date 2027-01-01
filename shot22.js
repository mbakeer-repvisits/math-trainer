const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9393; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp22-"+Date.now(),"--window-size=390,844","--hide-scrollbars","about:blank"]);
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
 const shot=async(n,full)=>{ if(full){const m=await send("Page.getLayoutMetrics");const h=Math.min(Math.ceil(m.cssContentSize.height),2600);const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,clip:{x:0,y:0,width:390,height:h,scale:2}});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));}
  else{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));} console.log("saved",n);};
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1000);
 await ev("localStorage.setItem('mt_mode','demo'); localStorage.setItem('mt_name','مريم'); localStorage.removeItem('mt_grade');");
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1800);
 await ev("document.querySelector('[data-st=\"primary\"]').click()"); await sleep(600);
 await shot("S4-primary-all.png", true);
 console.log("CARDS:", await ev("Array.prototype.map.call(document.querySelectorAll('.gradecard'), function(c){return c.innerText.split('\\n').join(' / ')}).join(' || ')"));
 await ev("document.querySelector('[data-g=\"g2\"]').click()"); await sleep(800);
 await shot("S5-home-g2.png");
 console.log("G2 FOOT:", await ev("document.querySelector('.foot').innerText"));
 await ev("document.querySelector('[data-go=\"math\"]').click()"); await sleep(700);
 await ev("document.querySelector('.lesson.all').click()"); await sleep(900);
 await shot("S6-g2-exam.png");
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
