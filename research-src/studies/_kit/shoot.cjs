// Usage: PW=<playwright dir> CHROME=<headless shell> node shoot.cjs <slug> <out-dir>
// Loads http://127.0.0.1:8937/research/<slug>.html at desktop and phone, dark and light; prints page errors and overflow; saves screenshots.
const {chromium}=require(process.env.PW);
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME,args:['--use-mock-keychain','--password-store=basic']});
 const slug=process.argv[2], out=process.argv[3]; let bad=0;
 for(const [w,name] of [[1440,'d'],[375,'m']]) for(const th of ['dark','light']){
   const c=await b.newContext({viewport:{width:w,height:1500},deviceScaleFactor:1}); const p=await c.newPage(); const errs=[];
   p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
   await p.addInitScript(t=>{try{localStorage.setItem('mm-theme',t)}catch(e){}},th);
   await p.goto('http://127.0.0.1:8937/research/'+slug+'.html',{waitUntil:'networkidle'}); await p.waitForTimeout(500);
   const H=await p.evaluate(()=>document.documentElement.scrollHeight);
   const ov=await p.evaluate(()=>{const W=document.documentElement.clientWidth;const o=[];document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>W+2)o.push(e.tagName+'.'+e.className+' '+Math.round(r.right))});return o.slice(0,6)});
   if(th==='dark'&&w===1440){ await p.locator('#grid button[data-t]').nth(3).click(); const yb=p.locator('#years button'); if(await yb.count() && await yb.first().isVisible()) await yb.first().click(); const s=p.locator('.move summary'); if(await s.count()) await s.first().click(); }
   if(errs.length||ov.length) bad++;
   console.log(name,th,'height',H,'errors',JSON.stringify(errs),'overflow',JSON.stringify(ov));
   if(th==='dark'||w===1440){let i=0; for(let y=0;y<H;y+=1500){await p.evaluate(y=>window.scrollTo(0,y),y);await p.waitForTimeout(200);await p.screenshot({path:`${out}/${slug}-${name}-${th}-${String(i++).padStart(2,'0')}.jpg`,type:'jpeg',quality:65});}}
   await c.close();
 }
 await b.close(); console.log(bad?'FAIL':'PASS'); process.exit(bad?1:0);
})();
