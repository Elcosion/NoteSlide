'use strict';
const {desktop,ready,watch,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url'),fs=require('node:fs'),assert=require('node:assert/strict');
const log={};
async function exercise(p,name){
  console.log(name);
  const ev=fn=>p.evaluate(fn),key=k=>p.keyboard.press(k),deck=p.locator('#deck .active'),card=i=>deck.locator('.card').nth(i);
  const result=log[name]={};
  const pageState=()=>ev(()=>JSON.stringify(Bento.compact(structuredClone(slide()))));
  await ready(p);
  assert.equal(await ev(()=>project.schemaVersion),4);
  assert.equal(await p.locator('#insert button').count(),1);
  const stages=[['v1','src/project.json'],['v2','output/m7/inputs/m2a_edited.noteslide'],['v3','output/m7/inputs/m2b_free_demo.noteslide']];
  for(const [v,file] of stages){
    const bytes=fs.readFileSync(file).toString('base64');
    result[v]=await p.evaluate(async raw=>{
      const s=await archive.open(Uint8Array.fromBase64(raw));
      await host.hydrate(s.doc);
      const {doc}=await archive.open(archive.pack(s.doc));
      const before=project.slides.length;
      await mergeSlides(s,[doc.slides.length-1],true);
      const after=project.slides.length;
      const count=allCards(slide()).length;
      if(count!==allCards(doc.slides.at(-1)).length)throw Error('lost');
      archive.pack();
      step();
      if(after!==before+1||project.slides.length!==before)throw Error('undo');
      return [doc.schemaVersion,doc.slides.length,Object.keys(doc.assets).length];
    },bytes);
    assert.deepEqual(result[v].slice(0,2),[4,{v1:3,v2:12,v3:13}[v]]);
  }
  await ev(()=>go(5));await ready(p);
  const base=await pageState();
  const text=card(0).locator('.top').first();
  await text.click();assert(await ev(()=>editing===document.activeElement));
  await key('Control+a');await key('Delete');assert.equal(await ev(()=>plain(selected.doc)),'');
  await key('Control+z');assert.equal(await pageState(),base);
  await key('Escape');
  assert.equal(await ev(()=>selected?.type),'card');
  await key('Delete');assert.equal(await deck.locator('.card').count(),3);
  await key('Control+z');assert.equal(await pageState(),base);
  await card(0).locator('.slot').click();
  await key('Backspace');assert.equal(await deck.locator('.slot').count(),2);
  await key('Control+z');assert.equal(await pageState(),base);
  await card(0).hover();await card(0).locator('.blockGrip').last().click();
  assert(await ev(()=>owner&&selected.type==='text'));
  await key('Delete');assert.equal(await card(0).locator('.top').count(),0);
  await key('Control+z');assert.equal(await pageState(),base);
  await card(0).locator('.slot').dblclick();await key('Backspace');assert(await ev(()=>!!cropping));
  await key('Escape');assert.equal(await pageState(),base);
  await p.locator('#pages .thumb').nth(5).click();await key('Delete');
  assert.equal(await ev(()=>pages.length),8);await key('Control+z');assert.equal(await pageState(),base);
  result.l1to5=true;
  const scale=await ev(()=>pages[current].getBoundingClientRect().width/960);
  const gap=deck.locator('.pill.row:not(.inner)').first();
  const g=await gap.boundingBox();assert(g.width>=14&&g.height>=14);
  const x=g.x+g.width/2,y=g.y+g.height/2;
  const history=await ev(()=>past.length);
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+35*scale,y,{steps:6});
  await key('Escape');await p.mouse.up();assert.equal(await ev(()=>past.length),history);assert.equal(await pageState(),base);
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+45*scale,y,{steps:8});await p.mouse.up();
  assert.equal(await ev(()=>past.length),history+1);assert.notEqual(await pageState(),base);
  await gap.dblclick();assert(await ev(()=>Math.abs(Bento.layout(slide()).find(g=>!g.inner&&g.direction==='row').ratio-.5)<1e-5));
  await key('Control+z');await key('Control+z');assert.equal(await pageState(),base);
  result.gap=[g.width,g.height];
  // Five local drop zones, then all four outer bands, each independently undone.
  result.drops=[];
  for(const [edge,fx,fy] of [['center',.5,.5],['left',.14,.5],['right',.86,.5],['top',.5,.15],['bottom',.5,.85],['pageLeft',.01,.5],['pageRight',.99,.5],['pageTop',.5,.02],['pageBottom',.5,.98]]){
    const from=await card(0).boundingBox(),to=await card(1).boundingBox(),sheet=await deck.boundingBox();
    const r=edge.startsWith('page')?await ev(()=>Bento.bounds(slide())):null;
    const x=r?sheet.x+(r.x+r.w*fx)*scale:to.x+fx*to.width,y=r?sheet.y+(r.y+r.h*fy)*scale:to.y+fy*to.height;
    const at=await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.className,[from.x+from.width/2,from.y+5]);
    console.log('Dock',edge,at);
    await p.mouse.move(from.x+from.width/2,from.y+5);await p.mouse.down();await p.mouse.move(x,y,{steps:6});
    await deck.locator('.dockPreview').waitFor();
    await p.mouse.up();
    assert.notEqual(await pageState(),base,edge);await key('Control+z');assert.equal(await pageState(),base);
    result.drops.push(edge);
  }
  const editable=card(0).locator('.top');
  await editable.click();await key('Control+m');await p.fill('#latex','\\fr');await key('Space');
  assert((await p.inputValue('#latex')).startsWith('\\frac'));await key('Control+z');assert.equal(await p.inputValue('#latex'),'\\fr');
  await key('Escape');await editable.click();await p.click('#symbolsBtn');assert.equal(await p.locator('#symbols .symbolGroup button').count(),88);
  await key('Escape');
  await ev(()=>go(2));await p.evaluate(()=>togglePreview());await p.waitForSelector('body.preview');
  assert.equal(await deck.locator('.editOnly:visible').count(),0);
  if(name==='desktop')assert(await p.locator('#closeWindow').isVisible());
  await p.evaluate(()=>togglePreview());
  console.log(JSON.stringify(result));
}
async function main(){
  if(!process.argv.includes('--web'))await desktop(null,p=>exercise(p,'desktop'));
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true,viewport:{width:1440,height:960}});watch(p);
      await p.goto(pathToFileURL(resolve('dist/index.html')).href);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync('output/m7/editor.json',JSON.stringify({log,errors,external},null,2));
}
main().catch(e=>{console.error(e.stack.slice(0,1100));process.exitCode=1});
