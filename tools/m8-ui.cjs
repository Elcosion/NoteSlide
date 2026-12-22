'use strict';
const {chromium}=require('playwright'),{watch,ready,desktop,errors,external}=require('./verify.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),{join,resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const out=resolve('artifacts/v3.1');
fs.mkdirSync(out,{recursive:true});
const log={external,errors};
async function exercise(p,channel){
  const snap=async name=>{
    if(channel!=='desktop'&&!process.env.NOTESLIDE_TEST_SHOTS)return;
    await p.waitForTimeout(240);
    await p.screenshot({path:join(out,name+'.png')});
  };
  const metrics=log[channel]={};
  const key=k=>p.keyboard.press(k),goto=i=>p.evaluate(i=>go(i),i);
  const thumb=i=>p.locator('#pages .thumb').nth(i);
  const ids=()=>p.evaluate(()=>project.slides.map(s=>s.id));
  const checkSet=async indices=>assert.deepEqual(await p.evaluate(()=>pageSet),indices);
  const edit='#deck .active ';
  await p.waitForTimeout(300);
  await p.click('#helpButton');await p.waitForSelector('#shortcuts[open]');await key('Escape');
  for(const [k,code] of [['?',''],['？',''],['/','Slash']]){
    await p.evaluate(([key,code])=>window.dispatchEvent(new KeyboardEvent('keydown',{key,code,shiftKey:!!code,bubbles:true})),[k,code]);
    await p.waitForSelector('#shortcuts[open]');await key('Escape');
  }
  await goto(3);
  const size=()=>p.evaluate(()=>{
    const c=Object.values(slide().cards)[0],image=c.blocks.find(b=>b.type==='image'),caption=c.blocks.find(Bento.isCaption);
    return {image:image.rect.h,caption:caption.rect.h,end:caption.rect.y+caption.rect.h-image.rect.y,doc:plain(caption.doc)};
  });
  const field=p.locator(edit+'.field[aria-label=图注]').first();
  const before=await size();await snap('caption_full');
  await field.click();await key('Control+a');await key('Backspace');await key('Escape');
  await p.waitForFunction(()=>Object.values(slide().cards)[0].blocks.find(Bento.isCaption).rect.h===0);
  const empty=await size();assert.equal(empty.caption,0);
  assert(empty.image>before.image&&Math.abs(empty.image-before.end)<.1);
  metrics.caption={before,empty};
  assert.equal(await p.evaluate(async()=>{
    await host.hydrate();
    const {doc}=await archive.open(archive.pack());
    const s=doc.slides[3];
    Bento.layout(s,doc.theme);
    return Object.values(s.cards)[0].blocks.find(Bento.isCaption).rect.h;
  }),0);
  const slot=p.locator(edit+'.slot').first();
  await slot.click();await p.mouse.move(10,10);await snap('caption_folded');
  await p.click(edit+'.addCaption');
  assert(await field.evaluate(el=>el===document.activeElement));
  await p.keyboard.insertText('示意图 1');await key('Escape');assert.equal((await size()).doc,'示意图 1');
  await key('Control+z');await p.waitForTimeout(300);
  assert.equal((await size()).caption,0);
  await key('Control+z');assert.equal((await size()).doc,before.doc);
  await goto(0);await p.waitForSelector('#historyToast',{state:'hidden'});
  await p.evaluate(()=>getSelection().removeAllRanges());
  const original=await ids();
  await thumb(0).click();await thumb(1).click({modifiers:['Shift']});
  await thumb(3).click({modifiers:['Control']});await checkSet([0,1,3]);
  await thumb(1).click({button:'right'});await p.waitForSelector('#bulkCopy');
  await snap('thumb_batch');
  await p.click('#toggleBackup');
  assert.deepEqual(await p.evaluate(()=>project.slides.map(s=>!!s.isBackup)),[true,true,false,true,false]);
  await key('Control+z');
  await p.waitForSelector('#historyToast',{state:'hidden'});
  await thumb(0).click();await thumb(1).click({modifiers:['Control']});
  const b1=await thumb(0).boundingBox(),b2=await thumb(3).boundingBox();
  await p.mouse.move(b1.x+b1.width*.5,b1.y+56);
  await p.mouse.down();
  await p.mouse.move(b2.x+b2.width*.6,b2.y+b2.height*.76,{steps:10});
  await p.mouse.move(b2.x+b2.width*.6+3,b2.y+b2.height*.76);
  await p.waitForSelector('.movingSet');await p.waitForSelector('.dropAfter');
  await snap('thumb_drag');
  await p.mouse.up();
  assert.deepEqual(await ids(),[2,3,0,1,4].map(i=>original[i]));
  await checkSet([2,3]);
  await key('Control+z');assert.deepEqual(await ids(),original);
  await thumb(0).click();await thumb(1).click({modifiers:['Shift']});await thumb(0).click({button:'right'});await p.click('#bulkCopy');
  assert.equal((await ids()).length,7);await checkSet([2,3]);
  await thumb(2).click({button:'right'});await p.click('#bulkRemove');assert.deepEqual(await ids(),original);
  await goto(1);await p.click('#revealEnabled');
  const badges=p.locator(edit+'.revealBadge');
  assert.deepEqual(await badges.allTextContents(),['1','2','3','4']);
  for(const [index,step] of [[0,0],[2,2]]){
    await badges.nth(index).click();await p.locator('.revealChoices button').nth(step).click();
  }
  assert.deepEqual(await badges.allTextContents(),['0','2','2','4']);
  await p.waitForSelector('#historyToast',{state:'hidden'});
  await snap('reveal_steps');
  assert.equal(await p.evaluate(()=>cleanSheet(current).querySelectorAll('.waiting,.revealBadge').length),0);
  await key('Shift+F5');await p.waitForSelector('#showCurrent[data-index="1"]');
  const waiting=async n=>assert.equal(await p.locator('#showCurrent .card.waiting').count(),n);
  await waiting(3);await key('ArrowRight');await waiting(1);
  await p.waitForTimeout(400);await snap('reveal_stage');
  await key('ArrowRight');await waiting(0);await key('ArrowLeft');await waiting(1);
  await key('ArrowRight');await key('ArrowRight');await p.waitForSelector('#showCurrent[data-index="2"]');
  await key('ArrowLeft');await p.waitForSelector('#showCurrent[data-index="1"]');await waiting(0);
  await key('Home');await p.waitForSelector('#showCurrent[data-index="0"]');
  await p.waitForTimeout(300);
  const r=await p.locator('#showCurrent .sheet').boundingBox();
  async function draw(points,hold){
    const move=([x,y])=>p.mouse.move(r.x+r.width*x,r.y+r.height*y);
    await move(points[0]);await p.mouse.down();await p.waitForTimeout(230);
    for(const xy of points.slice(1))await move(xy);
    if(hold)await p.waitForTimeout(450);
    await p.mouse.up();
  }
  for(const x of [.17,.83]){
    await draw(Array.from({length:45},(_,i)=>[x+(.106+.011*Math.cos(i*.4))*Math.cos(i*.142),.47+(.191+.014*Math.cos(i*.8))*Math.sin(i*.142)]),x>.5);
    await draw(Array.from({length:25},(_,i)=>[x-.12+i*.01,.754+.008*Math.sin(i*.48)-i*.001]),x>.5);
  }
  metrics.ink=await p.locator('#showInk path').evaluateAll(nodes=>nodes.map(n=>n.dataset.shape));
  assert.deepEqual(metrics.ink,['free','free','ellipse','line']);
  await snap('ink_comparison');
  await key('e');assert.equal(await p.locator('#showInk path').count(),0);
  await key('Escape');await p.waitForSelector('body.presenting',{state:'hidden'});
  console.log(channel,JSON.stringify(metrics));
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(null,(p)=>exercise(p,'desktop'));
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const browser=await chromium.launch({channel});
    try{
      const p=await browser.newPage({viewport:{width:1600,height:980},offline:true});watch(p);
      await p.goto(pathToFileURL(resolve(process.env.NOTESLIDE_UI_FILE||'dist/index.html')).href);await ready(p);
      await exercise(p,channel);
    }finally{await browser.close()}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const report='output/m8/interactions.json';
  const previous=fs.existsSync(report)?JSON.parse(fs.readFileSync(report,'utf8')):{};
  fs.writeFileSync(report,JSON.stringify({...previous,...log},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
