'use strict';
// Run bare for point geometry and serialized payload checks. --web additionally
// drives real pointer gestures against the current single-file build.
const fs=require('node:fs'),assert=require('node:assert/strict');
const source='core/schema core/sync core/bento core/layouts core/migrate ui/model ui/templates render/layout layout/seams'.split(' ').map(name=>fs.readFileSync('src/'+name+'.js','utf8')).join('\n');
const {Bento:B,Seams,createSlide,rich,uid,allCards,project}=new Function('sample',source+
  '\nreturn {Bento,Seams,createSlide,rich,uid,allCards,project}')(require('../src/cee.json'));
const results={};
const near=(x,y)=>assert(Math.abs(x-y)<1e-6,x+' vs '+y);
const round=s=>B.revive(JSON.parse(JSON.stringify(B.compact(structuredClone(s)))));
const vertical=g=>!g.inner&&!g.header&&g.direction==='row';
const seams=s=>B.layout(s).filter(vertical);
const plan=(s,match)=>Seams.capture(s,B.layout(s).findIndex(match));
for(const layout of ['four-grid','six-grid','four-metrics']){
  const s=createSlide(layout);
  const initial=seams(s)[0].x;
  const follower=layout==='six-grid'?2:1;
  let test=plan(s,vertical);
  const linked=Seams.adjust(s,test,31);
  assert(linked.guide);
  near(seams(s)[0].x,initial+31);near(seams(s)[follower].x,initial+31);
  // Switching to Alt during the same gesture restores the follower exactly.
  Seams.adjust(s,test,41,true);
  near(seams(s)[0].x,initial+41);near(seams(s)[follower].x,initial);
  test=plan(s,vertical);
  assert(!Seams.adjust(s,test,-33.99).aligned);
  assert(Seams.adjust(s,test,-34).aligned);
  near(seams(s)[0].x,initial);
  Seams.adjust(s,plan(s,vertical),1.5,true);
  assert.equal(plan(s,vertical).linked.length,1);
  Seams.adjust(s,plan(s,vertical),50);
  near(seams(s)[0].x,seams(s)[follower].x);
  Seams.adjust(s,plan(s,vertical),null);
  near(seams(s)[0].x,initial);near(seams(s)[follower].x,initial);
  Seams.adjust(s,plan(s,vertical),5000);
  near(seams(s)[0].x,seams(s)[follower].x);
  assert(Object.values(s.cards).every(c=>c.rect.w>=139.999));
  results[layout]='coupled, Alt, 7 pt, 1.5 pt, reset, limits';
}
{
  const s=createSlide('three-column-cards');
  const [a,b,c,f]=Object.values(s.cards);
  B.resize(s,B.layout(s).find(g=>g.cardId===a.id),22);
  assert(!B.canSync([a,f]));
  assert(B.canSync([a,b,c]));
  assert(B.sync(s,[a,b,c]));
  near(a.blocks[2].rect.h,b.blocks[2].rect.h);
  Seams.adjust(s,plan(s,g=>g.cardId===b.id),-40);
  near(c.blocks[2].rect.h,b.blocks[2].rect.h);
  const dup=round(s);
  B.rekey(dup);
  const [first,second]=Object.values(dup.cards);
  assert.equal(first.syncGroupId,second.syncGroupId);assert.notEqual(a.syncGroupId,first.syncGroupId);
  B.addBlock(a,{type:'table',id:uid(),rows:[[rich('7.2')]],colWeights:[1],colAligns:['left'],hasHeaderRow:true});
  assert(!a.syncGroupId&&b.syncGroupId&&c.syncGroupId);
  assert(!B.canSync([a,b]));
  assert(allCards(round(s)).some(n=>n.type==='table'&&n.rows[0][0].blocks[0].runs[0].text==='7.2'));
  B.remove(s,c);assert(!b.syncGroupId);
  const candidate=B.copy(b);B.insert(s,candidate);
  assert(B.sync(s,[b,candidate]));B.toggle(candidate);
  assert(!candidate.syncGroupId&&!b.syncGroupId);
  Seams.adjust(s,plan(s,g=>g.cardId===f.id&&g.banner),null);
  near(f.bannerSplitRatio,.175);
  const paired=createSlide('single-figure-conclusion');
  const one=Object.values(paired.cards).at(-1),two=B.copy(one);
  assert(B.insert(paired,two));assert(B.dock(paired,two,one,'left'));
  assert(B.sync(paired,[one,two]));
  Seams.adjust(paired,plan(paired,vertical),50);
  Seams.adjust(paired,plan(paired,g=>g.banner&&g.cardId===one.id),45);
  near(one.bannerSplitRatio,two.bannerSplitRatio);
  results.sync='signature, drag, copied group IDs, table, structural detach, singleton, banner reset';
}
{
  let s=structuredClone(project.slides[5]);
  B.enableFonts(s);
  const old=Object.values(s.cards).at(-1),d=structuredClone(old.blocks.map(n=>n.doc));
  const title=s.elements[0].doc,subtitle=s.elements[1].doc;
  for(const key of ['title','subtitle','footer'])assert(B.setHeader(s,key,false));
  s=round(s);
  assert.equal(s.stashedFooterCard.id,old.id);
  near(B.bounds(s).y,24);
  for(const c of Object.values(s.cards)){near(c.rect.y,24);near(c.rect.h,468)}
  for(const key of ['footer','title','subtitle'])assert(B.setHeader(s,key,true));
  assert.deepEqual(s.cards[old.id].blocks.map(n=>n.doc),d);
  assert.deepEqual(s.elements[0].doc,title);assert.deepEqual(s.elements[1].doc,subtitle);
  assert(B.setHeader(s,'placement','left'));
  Seams.adjust(s,plan(s,vertical),18);
  const [a,b]=Object.values(s.cards);
  near(a.rect.y,123);near(s.elements[0].rect.w,a.rect.w);near(b.rect.y,24);
  Seams.adjust(s,plan(s,g=>g.header),-150);
  near(a.rect.y,108);near(b.rect.y,24);
  Seams.adjust(s,plan(s,g=>g.header),null);
  near(a.rect.y,123);near(b.rect.y,24);
  assert.equal(round(s).headerConfig.placement,'left');
  B.setHeader(s,'placement','full');
  near(b.rect.y,123);near(s.elements[0].rect.w,879);
  const blank=createSlide('blank');
  assert(!B.setHeader(blank,'placement','left'));
  assert(B.setHeader(blank,'footer',true));assert(B.header(blank).footer);
  results.layout='hidden fields, stashed banner, expanded canvas, left/full, live width, limits, reset';
}
{
  const raw=fs.readFileSync('output/m7/inputs/m3_showcase.noteslide');
  const p=JSON.parse(Buffer.from(require('../src/vendor/fflate.js').unzipSync(raw)['project.json']));
  function rects(s){
    const out=new Map();
    function visit(n){
      if(!n||typeof n!=='object')return;
      if(n.rect&&n.id)out.set(n.id,n.rect);
      for(const child of Object.values(n))visit(child);
    }
    visit(s);
    return out;
  }
  const before=rects(p);
  p.slides=p.slides.map(s=>round(B.revive(s)));
  const after=rects(p);
  assert.equal(before.size,after.size);
  let max=0;
  for(const [id,r] of before){
    for(const k of ['x','y','w','h']){
      near(r[k],after.get(id)[k]);max=Math.max(max,Math.abs(r[k]-after.get(id)[k]));
    }
  }
  results.m3={slides:p.slides.length,rectProperties:before.size*4,max};
}
console.log(JSON.stringify(results,null,2));

async function browserCheck(channel){
  if(channel==='electron'){
    const {desktop,errors,external}=require('./verify.cjs');
    await desktop(null,p=>gestures(p,channel));
    assert.deepEqual([...errors,...external],[]);
    return;
  }
  const browser=await require('playwright').chromium.launch({channel});
  try{
    const p=await browser.newPage({offline:true,viewport:{width:1600,height:980}});
    await gestures(p,channel);
  }finally{await browser.close()}
}
async function gestures(p,channel){
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    p.setDefaultTimeout(5500);
    if(channel!=='electron')await p.goto(require('node:url').pathToFileURL('dist/index.html').href);
    await p.waitForSelector('body[data-ready=true]');
    await p.evaluate(()=>{completeDeck();go(2)});
    const loc=selector=>p.locator('#deck .active '+selector);
    const scale=await p.evaluate(()=>pages[current].getBoundingClientRect().width/960);
    async function drag(target,dx,dy,alt=false,watch){
      const {x,y,width,height}=await target.boundingBox();
      const left=x+width/2,top=y+height/2;
      if(alt)await p.keyboard.down('Alt');
      await p.mouse.move(left,top);await p.mouse.down();
      await p.mouse.move(left+dx*scale,top+dy*scale,{steps:5});
      if(watch)await watch();
      await p.mouse.up();
      if(alt)await p.keyboard.up('Alt');
    }
    const state=()=>p.evaluate(()=>({
      x:Bento.layout(slide()).filter(g=>!g.inner&&!g.header&&g.direction==='row').map(g=>g.x),
      groups:Object.values(slide().cards).map(c=>c.syncGroupId),
      h:Object.values(slide().cards).map(c=>c.blocks.find(b=>b.type==='image')?.rect.h),
      footer:Object.values(slide().cards).at(-1).bannerSplitRatio,
      count:picked.length,history:past.length
    }));
    const divider=loc('.pill.row:not(.inner)').first();
    await drag(divider,38,0,false,()=>loc('.seamGuide').waitFor());
    const paired=await state();
    near(paired.x[0],paired.x[1]);assert.equal(paired.history,1);
    await drag(divider,46,0,true);
    const mixed=await state();
    assert(mixed.x[0]-mixed.x[1]>40);
    await drag(divider,-40,0,false,()=>loc('.seamGuide').waitFor());
    const snapped=await state();near(snapped.x[0],snapped.x[1]);
    await p.keyboard.press('Control+z');
    assert.deepEqual((await state()).x,mixed.x);
    await p.evaluate(()=>go(5));
    const card=loc('.card');
    for(let i=0;i<3;i++)await card.nth(i).click({position:{x:20,y:7},modifiers:['Control']});
    assert.equal((await state()).count,3);
    await p.locator('#syncQuick').click();
    assert.equal(await loc('.syncLink').count(),3);
    const h=(await state()).h;
    await drag(loc('.pill.inner').nth(1),0,17);
    const linked=await state();
    near(linked.h[0],linked.h[1]);near(linked.h[0],linked.h[2]);assert(linked.h[0]>h[0]+15);
    await p.keyboard.press('Delete');
    assert.equal((await state()).groups.length,1);
    await p.keyboard.press('Control+z');
    assert.deepEqual((await state()).groups,linked.groups);
    await card.first().hover();
    await loc('.syncLink').first().click();
    assert.equal(await loc('.syncLink').count(),2);
    await p.evaluate(()=>select(null));
    const banner=loc('.bannerGrip'),before=(await state()).footer;
    await drag(banner,32,0);
    assert((await state()).footer>before+.03);
    await banner.dblclick();near((await state()).footer,.175);
    await p.locator('#headerPlacement').selectOption('left');
    await drag(loc('.headerPill'),0,20);
    const y=await p.evaluate(()=>Object.values(slide().cards).map(c=>c.rect.y));
    assert(y[0]>140);near(y[1],24);
    for(const id of ['titleVisible','subtitleVisible','footerVisible'])await p.locator('#'+id).uncheck();
    const archiveResult=await p.evaluate(async()=>{
      const fixture=structuredClone(project),slide=fixture.slides[5];
      const picture=allCards(slide).find(b=>b.type==='image'&&b.imageAssetId);
      picture.annotations=[{id:uid(),type:'label',x:.4,y:.6,color:'#123456',fontSizePt:12,text:'Signal'}];
      const table=makeTable({id:uid()},2,2);
      table.rows[1][1]={blocks:[{runs:[{type:'math',latex:'v^2',displayMode:false}]}]};
      Bento.addBlock(slide.stashedFooterCard,table,null,'col');
      const packed=archive.pack(fixture);
      const {doc}=await archive.open(packed);
      const s=doc.slides[5];
      const copy=structuredClone(s);
      Bento.rekey(copy);
      doc.slides.push(copy);
      const back=(await archive.open(archive.pack(doc))).doc;
      const duplicate=back.slides.at(-1);
      const result={
        hidden:s.hiddenHeader.length,stashed:!!s.stashedFooterCard,
        rekeyed:s.stashedFooterCard.id!==duplicate.stashedFooterCard.id,
        top:Bento.bounds(s).y
      };
      for(const key of ['title','subtitle','footer'])Bento.setHeader(s,key,true);
      for(const key of Object.keys(layouts)){
        const test=structuredClone(duplicate);
        switchLayout(test,key);
        const raw=archive.pack({...back,slides:[test]});
        const page=(await archive.open(raw)).doc.slides[0];
        const nodes=allCards(page);
        if(!nodes.some(n=>n.annotations?.[0]?.text==='Signal'&&n.annotations[0].id!==picture.annotations[0].id))throw Error('annotation '+key);
        if(!nodes.some(n=>n.rows?.[1]?.[1].blocks[0].runs[0].latex==='v^2'))throw Error('table math '+key);
      }
      result.recovered=Object.keys(s.cards).length;
      return result;
    });
    assert.deepEqual(archiveResult,{hidden:2,stashed:true,rekeyed:true,top:24,recovered:4});
    assert.deepEqual(errors,[]);
    console.log(channel,paired.x,mixed.x,snapped.x,archiveResult);
}
(async()=>{
  if(process.argv.includes('--desktop'))await browserCheck('electron');
  if(process.argv.includes('--web'))for(const name of ['chrome','msedge'])await browserCheck(name);
})()
  .catch(e=>{console.error(e);process.exitCode=1});
