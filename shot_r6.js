const { spawn } = require("child_process"); const fs=require("fs");
const PORT=9432; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/cdp9430-"+Date.now(),"--window-size=360,780","--hide-scrollbars","about:blank"]);
 chrome.stderr.on("data",()=>{});
 let page=null;
 for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:"+PORT+"/json/list");const l=await r.json();page=(l||[]).find(t=>t.type==="page");if(page)break;}catch(e){}await sleep(250);}
 const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener("open",r));
 let id=0;const pend=new Map();
 ws.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
 const send=(m,p)=>new Promise((res,rej)=>{const i=++id;pend.set(i,x=>x.error?rej(new Error(m+JSON.stringify(x.error))):res(x.result));ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:360,height:780,deviceScaleFactor:2,mobile:true});
 const ev=async(e)=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true});if(r.exceptionDetails)console.log("ERR",(r.exceptionDetails.exception&&r.exceptionDetails.exception.description||"").slice(0,300));return r.result&&r.result.value;};
 const shot=async(n)=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync("/downloads/"+n,Buffer.from(r.data,"base64"));console.log("saved",n);};
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1200);
 await ev("localStorage.setItem('mt_mode','demo'); localStorage.setItem('mt_grade','g5'); localStorage.removeItem('mt_name');");
 await send("Page.navigate",{url:"file:///workspace/math-trainer/index.html"});await sleep(1500);
 await ev("var k=document.getElementById('nameSkip'); if(k) k.click();"); await sleep(700);
 await ev("document.querySelector('[data-go=\"math\"]').click()"); await sleep(700);
 await ev("document.querySelector('.lesson.all').click()"); await sleep(800);
 for(let i=0;i<12;i++){
   const has = await ev("!!document.getElementById('next')");
   if(!has) break;
   await ev("var o=document.querySelector('[data-opt]'); if(o){o.click();} else { var t=document.querySelector('[data-tf]'); if(t) t.click(); }"); await sleep(300);
   await ev("var ti=document.getElementById('tin'); if(ti){ ti.value='9'; ti.dispatchEvent(new Event('input',{bubbles:true})); }"); await sleep(300);
   await ev("var w=document.getElementById('whyShow'); if(w) w.click();"); await sleep(250);
   await ev("var sf=document.querySelector('[data-self]'); if(sf) sf.click();"); await sleep(250);
   const nxt = await ev("(function(){var n=document.getElementById('next'); if(!n) return 'none'; if(n.disabled) return 'disabled'; n.click(); return 'clicked';})()");
   await sleep(450);
   if(nxt==='none') break;
 }
 await sleep(600);
 await shot("R1-result-g9.png");
 await ev("Array.from(document.querySelectorAll('button')).filter(function(b){return b.innerText.indexOf('راجع')>=0})[0].click()"); await sleep(800);
 await shot("R6-review-g5ar.png");
 await ev("var b=document.querySelectorAll('.simbtn')[0]; if(b) b.click();"); await sleep(700);
 await shot("R7-similar-g5ar.png");
 console.log("cards:", await ev("document.querySelectorAll('.simcard').length"));
 console.log("overflow:", await ev("document.documentElement.scrollWidth+'/'+window.innerWidth"));
 console.log("head:", await ev("document.querySelector('.simhead h2').innerText"));
 console.log("tf items:", await ev("Array.from(document.querySelectorAll('.rq')).map(function(e){return e.innerText}).slice(0,10).join(' || ')"));
 console.log("ring:", await ev("(function(){var r=document.querySelector('.ring'); if(!r) return 'none'; return getComputedStyle(r).backgroundImage+' | p='+r.style.getPropertyValue('--p');})()"));
 console.log("result text:", (await ev("document.body.innerText.slice(0,400)")));
 ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
