'use strict';
const {resolve,join}=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {watch,ready,desktop,external,errors}=require('./verify.cjs');
const art=resolve(process.env.ACCENT_OUT||'artifacts/v3.0.1');
fs.mkdirSync(art,{recursive:true});
async function exercise(p,name){
  const capture=async(label)=>{
    if(name!=='desktop'&&name!=='chrome')return;
    await p.waitForSelector('#historyToast',{state:'hidden'});
    await p.waitForTimeout(360);
    await p.screenshot({path:join(art,'accents_'+label+'.png')});
  };
  if(await p.locator('#examples').count()){
    await p.click('#fileMenu');await p.click('#examples');await p.click('#demo');
    await p.waitForFunction(()=>project.slides.length===9);
    await ready(p);
  }
  const active='#deck .active ',visible=()=>p.locator(active+'.stripe').count();
  const heading=()=>p.evaluate(()=>{
    const c=Object.values(slide().cards)[0],header=c.step||c.title;
    return {x:header.rect.x,w:header.rect.w,color:c.accent.customColor,slot:c.accent.slot,on:c.accent.visible};
  });
  const goTo=i=>p.evaluate(i=>go(i),i);
  await goTo(5);
  await p.evaluate(()=>select(Object.values(slide().cards)[0]));
  await p.fill('#hex','#7A1CA5');await p.press('#hex','Enter');
  const original=await heading();
  assert.equal(original.color,'#7A1CA5');
  assert.equal(await visible(),4);
  await p.click('#stripeOn');
  const single=await heading();
  assert.equal(single.x,20);
  assert.equal(single.w+20,original.w+original.x);
  assert.equal(await visible(),3);
  await p.keyboard.press('Control+z');
  assert.deepEqual(await heading(),original);
  await p.keyboard.press('Control+y');
  assert.deepEqual(await heading(),single);
  await p.click('#hideAccents');
  assert.equal(await visible(),0);
  await p.evaluate(()=>select(null));
  const grip=p.locator(active+'.bannerGrip.ghostGrip');
  const info=()=>grip.evaluate(el=>{
    const r=el.getBoundingClientRect(),st=getComputedStyle(el,'::after');
    return {hit:r.width,x:r.left+r.width/2,y:r.top+r.height/2,w:st.width,h:st.height,color:st.backgroundColor,opacity:+st.opacity};
  });
  await grip.hover();await p.waitForTimeout(200);
  const before=await info();
  assert(Math.abs(before.hit-16)<.01,JSON.stringify(before));
  assert.equal(before.w,'3.5px');assert.equal(before.h,'24px');
  assert.equal(before.color,'rgb(199, 199, 204)');assert.equal(before.opacity,1);
  await capture('page');
  await p.mouse.down();
  await p.mouse.move(before.x+44,before.y,{steps:6});
  await p.waitForSelector(active+'.bannerGrip.held');
  assert.equal((await info()).color,'rgb(0, 122, 255)');
  await p.mouse.up();
  const moved=await info();
  assert(Math.abs(moved.x-before.x-44)<1);
  await grip.dblclick();
  const ratio=await p.evaluate(()=>Object.values(slide().cards).find(c=>c.variant==='banner').bannerSplitRatio);
  assert(Math.abs(ratio-.175)<1e-6);
  await p.mouse.move(1,1);await p.waitForTimeout(200);assert.equal((await info()).opacity,0);
  const dst=await p.evaluate(async()=>{
    const original=pages[current],sheet=cleanSheet(current);
    if(sheet.querySelector('.stripe,.editOnly,.bannerGrip'))throw Error('Presenter/export control leak');
    const css=host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n');
    const blob=await rasterSlide(current,2,null,{sheet,original,project,host,nodeEl,css});
    const bitmap=await createImageBitmap(blob);
    const c=Object.values(slide().cards).find(c=>c.variant==='banner');
    const x=2*(c.rect.x+c.accent.rect.x+c.accent.rect.w/2),y=2*(c.rect.y+c.rect.h/2);
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
    ctx.drawImage(bitmap,Math.round(x)-2,Math.round(y)-10,4,20,0,0,4,20);
    const value=[bitmap.width,bitmap.height,Math.min(...ctx.getImageData(0,0,4,20).data)];
    bitmap.close();return value;
  });
  assert.deepEqual(dst,[1920,1080,255]);
  await p.click('#preview');
  await p.waitForSelector('#showCurrent .sheet');
  assert.equal(await p.locator('#showCurrent .stripe,#showCurrent .bannerGrip').count(),0);
  await p.keyboard.press('Escape');
  await p.waitForSelector('body.presenting',{state:'detached'});
  assert.equal(await p.evaluate(()=>current),5);
  await goTo(6);
  assert.equal(await visible(),3);
  assert.equal(await p.isChecked('#hideAccents'),false);
  await p.mouse.move(600,100);
  await capture('shown');
  await p.click('#hideAllAccents');
  assert.equal((await heading()).x,20);
  assert.equal(await p.locator('#deck .stripe').count(),0);
  await p.mouse.move(600,100);
  await capture('deck');
  await p.evaluate(async()=>{
    await host.hydrate();
    project=(await archive.open(archive.pack())).doc;
    redraw();
  });
  await ready(p);
  assert.equal(await p.locator('#deck .stripe').count(),0);
  await p.click('#hideAllAccents');
  assert.equal(await visible(),3);
  await goTo(5);
  assert.equal(await p.isChecked('#hideAccents'),true);
  assert.equal(await visible(),0);
  await p.click('#hideAccents');
  assert.deepEqual(await heading(),single);
  assert.equal(await visible(),3);
  await p.evaluate(()=>select(Object.values(slide().cards)[0]));
  await p.click('#stripeOn');assert.deepEqual(await heading(),original);
  for(const template of ['thank-you-minimal','section-divider']){
    await p.evaluate(t=>{project.slides.push(createSlide(t));current=project.slides.length-1;redraw()},template);
    assert.equal(await visible(),1);
    await p.click('#hideAccents');assert.equal(await visible(),0);
    await p.click('#hideAccents');assert.equal(await visible(),1);
    await p.click('#hideAllAccents');assert.equal(await visible(),0);
    await p.evaluate(()=>applyPreset((presets.findIndex(n=>project.theme.presetId===n.id)+1)%presets.length));
    assert.equal(await p.evaluate(()=>project.theme.hideAllAccents),true);
    await p.click('#hideAllAccents');assert.equal(await visible(),1);
  }
  console.log(name,JSON.stringify({original,single,before,delta:moved.x-before.x,ratio,png:dst}));
}
(async()=>{
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({viewport:{width:1600,height:980},offline:true});
      watch(p);await p.goto(pathToFileURL(resolve(process.env.ACCENT_WEB||'dist/index.html')).href);await ready(p);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  if(!process.argv.includes('--web'))await desktop(null,p=>exercise(p,'desktop'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
