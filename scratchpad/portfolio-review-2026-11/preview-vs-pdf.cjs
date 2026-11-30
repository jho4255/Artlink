/** 미리보기(버튼 안) ↔ 실제 PDF 가 그리는 문맥(버튼 밖) — 쪽마다 글자 위치가 다른 요소 수를 센다 */
const path = require('path'); const { chromium } = require(path.resolve(__dirname, '../../e2e/node_modules/playwright'));
const BASE='http://localhost:5183', API='http://localhost:4001/api';
(async()=>{
  const r=await fetch(`${API}/auth/dev-login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:process.argv[2]||'intro-sample@artlink.test'})}); const acc=await r.json();
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1440,height:900},storageState:{cookies:[],origins:[{origin:BASE,localStorage:[{name:'artlink-auth',value:JSON.stringify({state:{token:acc.token,user:acc.user,isAuthenticated:true},version:0})},{name:'artlink-homepage-nudge-snooze',value:JSON.stringify({[String(acc.user.id)]:8.64e15})}]}]}});
  const p=await ctx.newPage(); await p.route('**/api/visits',q=>q.fulfill({status:200,body:'{}'})); await p.route('**/api/portfolio/design',q=>q.fulfill({status:200,contentType:'application/json',body:'{"designConfig":{}}'}));
  await p.goto(`${BASE}/mypage?tab=portfolio`); await p.waitForSelector('[data-book-preview]'); await p.waitForTimeout(1500);
  const out=await p.evaluate(()=>{
    const res=[];
    document.querySelectorAll('[data-page-index]').forEach((pg)=>{
      const src=pg.querySelector('[data-scaled-page] > div'); const host=document.createElement('div'); host.style.cssText='position:fixed;left:0;top:0;width:'+src.style.width+';height:'+src.style.height+';z-index:-1'; host.innerHTML=src.innerHTML; document.body.appendChild(host);
      const texts=(root)=>{const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); const a=[]; const base=root.getBoundingClientRect(); const s=base.width/1000; let n; while(n=w.nextNode()){ if(!n.data.trim())continue; const rg=document.createRange(); rg.selectNodeContents(n); const q=rg.getClientRects()[0]; if(q) a.push([n.data.trim().slice(0,24),Math.round((q.left-base.left)/s)]);} return a;};
      const A=texts(src),B=texts(host); host.remove();
      const diff=A.map((x,i)=>[x[0],x[1],B[i]?.[1]]).filter(x=>Math.abs(x[1]-x[2])>3);
      res.push([pg.dataset.pageIndex,pg.dataset.pageKind,A.length,diff]);
    }); return res; });
  for(const [i,k,n,d] of out) console.log(i,k,`글자 ${n} 중 어긋남 ${d.length}`, d.slice(0,6).map(x=>`${x[0]}: 미리보기 ${x[1]} → PDF ${x[2]}`).join(' | '));
  await b.close();
})();
