import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-IQ'});
const errors=[];
page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack);});
page.on('request',r=>{ if(/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:8174/')) errors.push('External request'); });
const ready=()=>page.waitForFunction(()=>window.__gl, null, {timeout:10000});
const shot=async name=>{
  await page.waitForTimeout(460);
  await page.screenshot({path:'checks/'+name+'.png'});
};
try {
  await page.goto('http://127.0.0.1:8174/');
  await ready();
  const data=await page.evaluate(()=>{
    const {S,SY}=window.__gl, subs=S.allSubs();
    return {names:new Set(subs.map(s=>s.name)).size,phones:new Set(subs.map(s=>s.phone)).size,
      photos:new Set(subs.map(s=>s.photo)).size,
      counts:S.generators().map(g=>S.subsOfGen(g.id).length),
      receipts:S.live('receipts').length,team:SY.roster().map(u=>u.display),id:subs[0].id};
  });
  console.log(data);
  for(const n of [data.names,data.phones,data.photos]) assert.equal(n,100);
  assert.deepEqual(data.team,['حسن علي','طه علي','ali']);
  assert.deepEqual(data.counts,[34,33,33]);
  assert.equal(data.receipts,1155);
  await shot('home');
  for(const path of ['more','subs','debts','notes','books','phones','table','team','sub/'+data.id]){
    await page.evaluate(p=>window.__gl.nav.go('/'+p),path);
    await shot(path.split('/')[0]);
    if(path==='phones') assert.equal(await page.locator('.srow .owe').count(),0);
    if(path==='subs') await page.waitForSelector('.srow .portrait.preset',{timeout:3000});
  }
  await page.evaluate(async()=>{
    const S=window.__gl.S;
    await (await import('/js/print.js')).printReceipt(S.receiptsOf(S.allSubs()[0].id)[0].id);
  });
  await page.waitForSelector('.paper canvas',{timeout:5000});
  await shot('receipt');
  await page.evaluate(async()=>{ (await import('/js/ui.js')).closeSheet(); });
  await page.waitForTimeout(350);
  await page.click('.photo-open',{timeout:5000});
  await page.setInputFiles('[data-photo]','branding/splash.png');
  await page.waitForSelector('img.portrait',{timeout:5000});
  await shot('edit');
  await page.click('[data-form="sub"] button[type="submit"]');
  await page.waitForFunction(()=>window.__gl.S.allSubs()[0].photo?.startsWith?.('data:image/jpeg'));
  await page.evaluate(()=>window.__gl.S.flush());
  await page.reload();
  await ready();
  await page.waitForSelector('.photo-open img.portrait',{timeout:5000});
  await page.click('.photo-open');
  await page.click('[data-remove-photo]');
  await page.click('[data-form="sub"] button[type="submit"]');
  await page.waitForFunction(()=>window.__gl.S.allSubs()[0].photo===null);
  await page.waitForTimeout(500);
  await page.evaluate(async()=>{ (await import('/js/forms.js')).subSheet(); });
  await page.fill('[data-form="sub"] input[name=name]','مشترك اختبار');
  await page.setInputFiles('[data-photo]','branding/splash.png');
  await page.waitForSelector('img.portrait',{timeout:5000});
  await page.click('[data-form="sub"] button[type="submit"]');
  await page.waitForFunction(()=>window.__gl.S.allSubs().length===101);
  assert.ok(await page.evaluate(()=>window.__gl.S.backupData().data.subscribers.at(-1).photo.startsWith('data:image/jpeg')));
  assert.deepEqual(errors,[]);
} finally {
  await shot('final');
  await browser.close();
}
