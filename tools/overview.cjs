'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {desktop,ready,watch,errors,external}=require('./verify.cjs');
const {unzipSync}=require('../src/vendor/fflate.js');
const file=path.resolve('output/m7/inputs/m4_showcase.noteslide');
const data=JSON.parse(Buffer.from(unzipSync(fs.readFileSync(file))['project.json']));
const baseline=data.slides.map(s=>Object.values(s.cards).map(c=>c.syncGroupId||null));
const out=path.resolve('output/m7');
fs.mkdirSync(out,{recursive:true});
function model(){
  const source='core/schema core/sync core/bento core/layouts core/migrate ui/model ui/templates render/layout layout/seams'.split(' ').map(n=>fs.readFileSync('src/'+n+'.js','utf8')).join('\n');
  const api=new Function('sample',source+'\nreturn {Bento,Seams,layouts,createSlide,switchLayout,migrate}')(require('../src/cee.json'));
  const {Bento:B,Seams,layouts,createSlide,switchLayout,migrate}=api;
  const expected={'four-metrics':4,'three-column-cards':3,'two-figure-compare':2,'four-grid':4,'six-grid':6,'summary-split':2,
    'wide-figure-two-notes':2,'side-figure-notes':3};
  for(const kind of Object.keys(layouts)){
    const to=createSlide('blank');switchLayout(to,kind);
    for(const s of [createSlide(kind),to]){
      const ids=Object.values(s.cards).map(c=>c.syncGroupId).filter(Boolean);
      assert.equal(ids.length,expected[kind]||0,kind);
      assert.equal(new Set(ids).size,expected[kind]?1:0);
    }
  }
  const old=migrate(data);
  assert.deepEqual(old.slides.map(s=>Object.values(s.cards).map(c=>c.syncGroupId||null)),baseline);
  const s=createSlide('three-column-cards'),[first,second]=Object.values(s.cards);
  const order=B.layout(s).findIndex(g=>g.inner&&g.cardId===first.id),plan=Seams.capture(s,order);
  const before=second.contentTree.weights.slice();
  Seams.adjust(s,plan,8);assert.notDeepEqual(second.contentTree.weights,before);
  Seams.adjust(s,plan,20,true);
  assert.deepEqual(second.contentTree.weights,before);
  assert.notDeepEqual(first.contentTree.weights,before);
  assert.equal(first.syncGroupId,second.syncGroupId);
  Seams.adjust(s,plan,-6);
  assert.deepEqual(second.contentTree.weights,first.contentTree.weights);
  console.log('Templates 13×2 · active groups 8×2 · legacy group IDs unchanged · modifier change passed');
}
async function exercise(p,channel){
  const keyboard=k=>p.keyboard.press(k);
  const ctrl='Control',modifier={modifiers:[ctrl]};
  const root=p.locator('#overview'),tiles=root.locator('.overviewItem');
  const ids=()=>p.evaluate(()=>project.slides.map(s=>s.id));
  const original=await ids();
  const selection=()=>tiles.evaluateAll(nodes=>nodes.filter(t=>t.getAttribute('aria-selected')==='true').map(t=>+t.dataset.index));
  const selected=async arr=>assert.deepEqual(await selection(),arr);
  const backup=()=>p.locator('#overview .backup b').allTextContents();
  const originalGroups=await p.evaluate(()=>project.slides.map(s=>Object.values(s.cards).map(c=>c.syncGroupId||null)));
  assert.deepEqual(originalGroups,baseline);
  assert.equal(original.length,18);
  await keyboard('Control+g');
  await root.waitFor();
  await tiles.nth(11).click();
  await tiles.nth(16).click(modifier);
  await selected([11,16]);
  await p.click('#overviewBackup');
  assert.deepEqual(await backup(),['B1','B2']);
  assert.equal(await p.evaluate(()=>past.length),1);
  await p.mouse.move(1,1);
  await p.evaluate(async()=>{
    document.querySelector('.overviewScroll').scrollTop=0;
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('#overview img')].map(i=>i.decode()));
  });
  if(channel==='electron')await p.screenshot({path:path.resolve('output/m7/overview.png')});
  await keyboard('Control+z');assert.deepEqual(await backup(),[]);
  await keyboard('Control+y');assert.deepEqual(await backup(),['B1','B2']);
  await tiles.nth(11).click();await tiles.nth(16).click(modifier);
  await p.click('#overviewBackup');assert.deepEqual(await backup(),[]);
  const dims=[];
  for(const count of [3,6,5]){
    await p.locator('#overviewColumns').fill(String(count));
    dims.push(await tiles.evaluateAll(list=>list.filter(el=>el.offsetTop===list[0].offsetTop).length));
  }
  assert.deepEqual(dims,[3,6,5]);
  await tiles.nth(1).click();await tiles.nth(4).click({modifiers:['Shift']});
  await selected([1,2,3,4]);
  await p.click('#overviewCopy');
  const copied=await ids();assert.equal(copied.length,22);assert.equal(new Set(copied).size,22);
  await selected([5,6,7,8]);
  await p.evaluate(()=>archive.pack().byteLength);
  await keyboard('Control+z');assert.deepEqual(await ids(),original);
  await p.evaluate(()=>document.querySelector('.overviewScroll').scrollTop=0);
  const rect=async i=>tiles.nth(i).boundingBox();
  let a=await rect(0),b=await rect(6);
  await p.mouse.move(a.x-8,a.y-8);await p.mouse.down();
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:7});await p.mouse.up();
  await selected([0,1,5,6]);
  await p.click('#overviewDelete');assert.equal((await ids()).length,14);
  await keyboard('Control+z');assert.deepEqual(await ids(),original);
  await p.evaluate(()=>document.querySelector('.overviewScroll').scrollTop=0);
  a=await rect(1);b=await rect(11);
  await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:12});
  await p.waitForFunction(()=>document.querySelector('#overviewGrid.sorting'));
  await p.mouse.up();
  assert.equal((await ids())[11],original[1]);
  await keyboard('Control+z');assert.deepEqual(await ids(),original);
  await tiles.nth(7).dblclick();
  await root.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>current),7);
  await p.click('#overviewBottom');
  await tiles.nth(2).click();
  await keyboard('Escape');assert.equal(await p.evaluate(()=>current),2);
  await keyboard('Control+g');await tiles.nth(1).click();await keyboard('Enter');assert.equal(await p.evaluate(()=>current),1);
  await p.click('#overviewTop');
  await tiles.nth(5).click();
  await p.click('#overviewNew');
  await p.click('[data-layout="three-column-cards"]');
  await p.waitForFunction(()=>document.querySelectorAll('#overview .overviewItem').length===19);
  await keyboard('Escape');
  await root.waitFor({state:'hidden'});
  await p.waitForFunction(()=>{
    const el=document.querySelectorAll('#deck .active .pill.inner')[1];
    if(!el||document.querySelector('dialog[open]'))return false;
    const r=el.getBoundingClientRect();
    return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el&&!dragging;
  });
  assert.equal(await p.evaluate(()=>current),6);
  const heights=()=>p.evaluate(()=>Object.values(slide().cards).slice(0,3).map(c=>c.blocks.find(n=>n.type==='image').rect.h));
  const group=()=>p.evaluate(()=>Object.values(slide().cards).slice(0,3).map(c=>c.syncGroupId));
  const links=await group();
  assert(links[0]&&new Set(links).size===1);
  const drag=async (dy,alt=false)=>{
    const {x,y,width,height}=await p.locator('#deck .active .pill.inner').nth(1).boundingBox();
    if(alt)await p.keyboard.down('Alt');
    await p.mouse.move(x+width/2,y+height/2);await p.mouse.down();
    await p.mouse.move(x+width/2,y+height/2+dy,{steps:6});await p.mouse.up();
    if(alt)await p.keyboard.up('Alt');
  };
  const before=await heights();
  await drag(14);
  const joint=await heights();assert(joint[0]>before[0]);assert.equal(new Set(joint).size,1);
  await drag(-20,true);
  const free=await heights();assert(free[0]<joint[0]);assert.equal(free[1],joint[1]);
  assert.deepEqual(await group(),links);
  const reloaded=await p.evaluate(async()=>{
    await host.hydrate();
    const {doc}=await archive.open(archive.pack());
    return Object.values(doc.slides[current].cards).slice(0,3).map(c=>c.blocks.find(n=>n.type==='image').rect.h);
  });
  assert.deepEqual(reloaded,free);
  await drag(6);assert.equal(new Set(await heights()).size,1);
  await keyboard('Control+z');assert.deepEqual(await heights(),free);
  await keyboard('Control+z');assert.deepEqual(await heights(),joint);
  await keyboard('Control+z');assert.deepEqual(await heights(),before);
  await keyboard('Control+z');assert.deepEqual(await ids(),original);
  assert.deepEqual([...errors,...external],[]);
  const result={channel,oldSlides:original.length,backup:['B1','B2'],cols:dims,rect:[0,1,5,6],drag:[1,11],before,joint,free,reloaded,errors,external};
  console.log(result);
  fs.writeFileSync(path.join(out,'overview-'+channel+'.json'),JSON.stringify(result,null,2));
}
async function run(){
  model();
  if(process.argv.includes('--model'))return;
  await desktop(file,p=>exercise(p,'electron'));
  for(const channel of ['chrome','msedge']){
    const browser=await require('playwright').chromium.launch({channel});
    try{
      const p=await browser.newPage({offline:true,viewport:{width:1600,height:980}});
      watch(p);
      await p.goto(pathToFileURL('dist/index.html').href);
      await ready(p);
      await p.setInputFiles('#importFile',file);
      await p.waitForFunction(()=>project.slides.length===18&&!document.querySelector('main').inert);
      await ready(p);
      await exercise(p,channel);
    }finally{await browser.close()}
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
