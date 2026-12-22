'use strict';
const {desktop,watch,ready,field,write,destination,external,errors}=require('./verify.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),{resolve,join}=require('node:path'),{pathToFileURL}=require('node:url');
const {unzipSync}=require('../src/vendor/fflate.js');
const art=resolve('artifacts/v3.0.1'),work=resolve('output/v301'),log={errors,external};
const temp=fs.mkdtempSync(join(work,'run-'));
fs.mkdirSync(art,{recursive:true});
const menu=async(p,item)=>{await p.click('#fileMenu');await p.click('#'+item)};
async function pdf(p,ea,file){
  await destination(ea,file);
  await p.evaluate(()=>printSlides(true));
  assert.equal(await p.innerText('#status'),'PDF 已保存。');
  assert.equal(fs.readFileSync(file).toString('ascii',0,4),'%PDF');
}
async function exercise(p,ea,label){
  const data=log[label]={};
  const shot=async file=>{if(ea){await p.mouse.move(4,4);await p.waitForTimeout(300);await p.screenshot({path:join(art,file+'.png')})}};
  assert.equal(await p.evaluate(()=>project.meta.title),'快速上手教程');
  assert.deepEqual(await p.evaluate(()=>[pages.length,current,document.querySelectorAll('.overflow').length]),[5,0,0]);
  assert((await p.locator('#deck .sheet').nth(4).textContent()).includes('谢谢大家！'));
  data.cards=await p.evaluate(()=>Object.values(project.slides[1].cards).map(c=>c.syncGroupId).filter(Boolean));
  assert.equal(data.cards.length,3);assert.equal(new Set(data.cards).size,1);
  await shot('tutorial_cover');
  const wheel=(dy,id='viewport')=>p.evaluate(([dy,id])=>$(id).dispatchEvent(new WheelEvent('wheel',{deltaY:dy,bubbles:true,cancelable:true})),[dy,id]);
  const check=i=>p.waitForFunction(i=>current===i,i);
  await wheel(22);await check(0);await wheel(13);await check(1);await wheel(80);await check(1);
  await shot('tutorial_grid');
  const image=p.locator('#deck .active .slot img').first();
  const frame=await image.screenshot();await p.waitForTimeout(650);
  assert(!frame.equals(await image.screenshot()));
  assert(await p.evaluate(()=>Object.values(project.assets).every(a=>a.src!==frozenGraphic(a.src)&&!atob(frozenGraphic(a.src).split(',')[1]).includes('@keyframes'))));
  await p.keyboard.press('PageDown');await check(2);await shot('tutorial_lab');
  await p.keyboard.press('PageUp');await check(1);
  await p.mouse.move(730,490);await p.keyboard.down('Control');await p.mouse.wheel(0,-250);await p.keyboard.up('Control');
  await p.waitForFunction(()=>canvasView.zoom>1.2);
  await p.waitForTimeout(350);
  const y=await p.evaluate(()=>$('stage').style.translate);
  await wheel(130);await check(1);assert.notEqual(await p.evaluate(()=>$('stage').style.translate),y);
  await p.keyboard.press('Control+0');
  await menu(p,'about');await shot('about');
  assert(await p.evaluate(()=>$('aboutIcon').naturalWidth>0));
  if(ea){await p.click('#cache');await p.waitForFunction(()=>$('maintenanceStatus').textContent.includes('已清理'))}
  await p.keyboard.press('Escape');
  if(ea)await pdf(p,ea,join(art,'tutorial_export.pdf'));
  await p.evaluate(()=>setBackup([2],true));
  await p.click('#preview',{button:'right'});await p.waitForSelector('#showMenuPanel:popover-open');await p.keyboard.press('Escape');
  await p.click('#preview');await p.waitForSelector('#showCurrent[data-index="1"]');
  await p.waitForTimeout(400);
  const shown=i=>p.waitForFunction(i=>Number($('showCurrent').dataset.index)===i,i);
  await wheel(120,'showCurrent');await shown(3);
  await p.keyboard.press('PageUp');await shown(1);
  await p.locator('#showCurrent .slot').first().click();await p.waitForSelector('#zoomSheet');
  await p.waitForTimeout(400);
  const width=()=>p.locator('#zoomSheet').evaluate(e=>e.getBoundingClientRect().width);
  const w=await width();await wheel(-1000,'zoomSheet');data.zoom=await width()/w;
  assert(Math.abs(data.zoom-3)<.01);await wheel(1000,'zoomSheet');assert.equal(w,await width());
  await p.keyboard.press('Escape');await shown(1);
  const b=await p.locator('#showCurrent').boundingBox();
  await p.mouse.move(b.x+b.width*.35,b.y+b.height*.64);await p.mouse.down();await p.waitForTimeout(240);
  await p.mouse.move(b.x+b.width*.48,b.y+b.height*.68,{steps:10});
  await p.waitForSelector('#showInk path',{state:'attached'});
  await wheel(90,'showCurrent');await shown(1);await p.mouse.up();
  await p.keyboard.press('Escape');await p.waitForSelector('#presentation',{state:'hidden'});
  await p.waitForTimeout(400);
  const saveAll=async scale=>{
    await menu(p,'batchPNG');await p.uncheck('#batchBackup');await p.click('#batch'+scale);
    await p.waitForFunction(()=>$('status').textContent.includes('已导出 4 页'),null,{timeout:45000});
    await p.waitForFunction(()=>host.idle());
  };
  let files;
  if(ea){
    await ea.evaluate((_,v)=>globalThis.inputPath=v,temp);
    fs.writeFileSync(join(temp,'01_封面.png'),'existing');
    await saveAll(3);
    assert.equal(fs.readFileSync(join(temp,'01_封面.png'),'utf8'),'existing');
    files=Object.fromEntries(fs.readdirSync(temp).filter(n=>n!=='01_封面.png').map(n=>[n,fs.readFileSync(join(temp,n))]));
  }else{
    const request=p.waitForEvent('download');await saveAll(2);
    files=unzipSync(fs.readFileSync(await (await request).path()));
  }
  data.png=Object.keys(files);assert.equal(data.png.length,4);
  for(const b of Object.values(files)){
    const png=Buffer.from(b);assert.equal(png.readUInt32BE(16),ea?2880:1920);assert.equal(png.readUInt32BE(20),ea?1620:1080);
  }
  await p.evaluate(()=>setBackup([2],false));
  console.log(label,data);
}
async function saves(p,ea){
  await p.evaluate(()=>go(0));
  const file=join(temp,'版本 测试.noteslide');
  const edit=i=>field(p,'.field[contenteditable=true]','版本 '+i);
  const versions=[];
  for(let i=0;i<=7;i++){
    await edit(i);await write(p,ea,file);
    versions.push(fs.readFileSync(file));
  }
  await edit(8);await menu(p,'historyFiles');await p.waitForSelector('#versionList button');
  const items=await p.locator('#versionList button').allTextContents();
  assert.equal(items.length,5);assert(items.every(v=>v.includes('5 页')));
  const root=await ea.evaluate(({app})=>app.getPath('userData'));
  const {folder,entries}=require('../electron/versions');
  const dir=folder(join(root,'backups'),file);
  entries(dir).forEach((key,i)=>assert(versions[6-i].equals(fs.readFileSync(join(dir,key)))));
  await p.waitForTimeout(400);
  await p.screenshot({path:join(art,'history.png')});
  await p.locator('#versionList button').first().click();
  await p.waitForFunction(()=>document.title.includes('恢复版'));
  assert((await p.locator('#deck .active').innerText()).includes('版本 6'));
  await p.locator('.docTab').first().click();await p.waitForFunction(()=>!document.title.includes('恢复版'));
  assert((await p.locator('#deck .active').innerText()).includes('版本 8'));
  assert(versions[7].equals(fs.readFileSync(file)));
  log.saves=items;
}
async function showcase(p,ea){
  await menu(p,'examples');await p.click('#demo');await p.waitForFunction(()=>pages.length===9);await ready(p);
  await pdf(p,ea,join(work,'cee.pdf'));
  await p.evaluate(()=>go(4));await p.locator('#deck .active .slot').first().click();
  await p.click('#autoTrim');await p.waitForSelector('#resetCrop');await p.waitForTimeout(360);
  await p.evaluate(()=>{go(5);select(Object.values(slide().cards)[0])});await p.click('#stripeOn');
  await p.evaluate(()=>go(6));await p.click('#hideAccents');await p.waitForTimeout(300);
  await pdf(p,ea,join(work,'local.pdf'));
  await p.click('#hideAllAccents');await p.waitForTimeout(300);
  await pdf(p,ea,join(work,'global.pdf'));
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(null,async(p,ea)=>{
    await exercise(p,ea,'electron');await saves(p,ea);await showcase(p,ea);
  });
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const browser=await chromium.launch({channel});
    try{
      const p=await browser.newPage({viewport:{width:1600,height:980},offline:true});watch(p);
      await p.goto(pathToFileURL(resolve('dist/index.html')).href);await ready(p);
      await exercise(p,null,channel);
    }finally{await browser.close()}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(join(work,'checks.json'),JSON.stringify(log,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
