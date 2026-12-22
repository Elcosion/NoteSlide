'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const {desktop,watch,ready,errors,external}=require('./verify.cjs');
const out='output/m7',results={};
async function trial(p,channel){
  const key=s=>p.keyboard.press(s),ev=f=>p.evaluate(f);
  const v=p.locator('#viewport'),stage=p.locator('#stage');
  const a=await stage.boundingBox();
  await v.hover();await p.keyboard.down('Control');await p.mouse.wheel(0,-800);await p.waitForTimeout(110);await p.mouse.wheel(0,-800);
  await p.keyboard.up('Control');
  await p.waitForFunction(()=>canvasView.zoom>1.85);await p.waitForTimeout(385);
  const b=await stage.boundingBox();
  const center=await v.boundingBox(),x=center.x+center.width/2,y=center.y+center.height/2;
  await p.mouse.move(x,y);await p.keyboard.down('Space');await p.mouse.down();await p.mouse.move(x+45,y+12,{steps:4});await p.mouse.up();await p.keyboard.up('Space');
  const c=await stage.boundingBox();assert(Math.abs(c.x-b.x-45)<1&&Math.abs(c.y-b.y-12)<1,JSON.stringify([a,b,c]));
  await p.click('#zoomButton');await p.getByRole('button',{name:'250%',exact:true}).click();
  await p.waitForFunction(()=>canvasView.zoom===2.5);
  await p.click('#zoomButton');await p.getByRole('button',{name:'50%',exact:true}).click();
  await p.waitForFunction(()=>canvasView.zoom===.5);
  await key('Control+0');assert.deepEqual(await stage.boundingBox(),a);
  await key('?');await p.waitForSelector('#shortcuts');await key('Escape');
  const cards=p.locator('#deck .active .card');
  const menu=()=>cards.first().click({position:{x:12,y:10},button:'right'});
  const ids=()=>ev(()=>Object.keys(slide().cards)),before=await ids();
  await menu();await p.click('#menuCopy');assert.equal((await ids()).length,before.length+1);
  await menu();await key('Control+z');assert.deepEqual(await ids(),before);
  assert.equal(await p.locator('#smartMenu:popover-open').count(),0);
  assert.match(await p.locator('#historyToast').textContent(),/已撤销：复制便签/);
  await key('Control+y');assert.match(await p.locator('#historyToast').textContent(),/已重做：复制便签/);
  await key('Control+z');await p.waitForTimeout(1070);assert(!await p.isVisible('#historyToast'));
  await menu();await p.click('#smartMenu [data-slot="3"]');
  assert.equal(await cards.first().evaluate(el=>el.nodeModel.accent.slot),3);await key('Control+z');
  await menu();await p.click('#menuDelete');assert.equal((await ids()).length,before.length-1);await key('Control+z');
  const drop=async(file,selector)=>{
    await p.evaluate(()=>{const el=document.createElement('input');el.id='dropTest';el.type='file';document.body.append(el)});
    await p.setInputFiles('#dropTest',path.resolve(file));
    await p.evaluate(selector=>{
      const dt=new DataTransfer();dt.items.add($('dropTest').files[0]);$('dropTest').remove();
      document.querySelector(selector).dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
    },selector);
    await p.waitForFunction(()=>host.idle());
  };
  await drop('src/assets/image2.png','#pages');
  assert.deepEqual(await ev(()=>[pages.length,slide().sourceTemplate,slideTitle(slide())]),[10,'single-figure-conclusion','image2']);
  await key('Control+z');assert.deepEqual(await ids(),before);
  await drop('artifacts/m6/m6_showcase.noteslide','#deck .active .slot');
  const stats=await ev(()=>[pages.length,project.typography?.cjkFont,$('status').textContent]);
  assert.deepEqual(stats.slice(0,2),[3,'serif'],JSON.stringify(stats));
  await ready(p);
  assert.equal(await ev(()=>document.querySelectorAll('#deck .katex').length),1);
  assert.equal(await ev(()=>textFits()),true);
  await key('Control+Tab');assert.deepEqual(await ids(),before);
  await key('Control+Tab');assert.equal(await ev(()=>pages.length),3);
  if(channel!=='desktop'){
    await p.waitForTimeout(1100);await p.reload();await ready(p);
    await p.waitForFunction(()=>pages.length===3&&project.typography?.cjkFont==='serif');
    const result=await ev(async()=>{
      const state=await archive.open(archive.pack());
      return [state.doc.slides[2].isBackup,state.doc.typography,Object.keys(state.doc.assets).length];
    });
    assert.deepEqual(result,[true,{cjkFont:'serif',latinFont:'serif'},5]);
  }
  results[channel]={fit:a.width,zoom:b.width,pan:[c.x-b.x,c.y-b.y],dropped:stats,menu:true,undo:true};
  console.log(channel,results[channel]);
}
(async()=>{
  await desktop(null,p=>trial(p,'desktop'));
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true,viewport:{width:1440,height:900}});
      watch(p);await p.goto(pathToFileURL(path.resolve('dist/index.html')).href);await ready(p);await trial(p,channel);
    }finally{await b.close()}
  }
  assert.deepEqual([...errors,...external],[]);
  fs.writeFileSync(out+'/interactions.json',JSON.stringify({results,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
