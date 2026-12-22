'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),fflate=require('../src/vendor/fflate.js');
const source=files=>files.split(' ').map(name=>fs.readFileSync('src/'+name+'.js','utf8')).join('\n');
const load=name=>JSON.parse(Buffer.from(fflate.unzipSync(fs.readFileSync(name==='m1b/cee_demo'?'artifacts/cee_demo.noteslide':'output/m7/inputs/'+name.split('/')[1]+'.noteslide'))['project.json']));
const {Bento:B,createSlide,layouts,migrate,legacyProject,expandSlide,allCards,makePaper,makeBlock,switchLayout}=new Function('sample',source('core/schema core/sync core/bento core/layouts core/migrate ui/model ui/templates render/layout ui/presets')+
  '\nreturn {Bento,createSlide,layouts,migrate,legacyProject,expandSlide,allCards,makePaper,makeBlock,switchLayout}')(require('../src/cee.json'));
const results={};
const round=s=>B.revive(JSON.parse(JSON.stringify(B.compact(structuredClone(s)))));
const near=(a,b)=>assert(Math.abs(a-b)<.000001,a+' vs '+b);
const nodes=s=>s.elements.filter(c=>c.type==='card');
let count=0;
function check(s){
  count++;
  const cards=nodes(s),ids=new Set(allCards(s).map(n=>n.id));
  assert.equal(ids.size,allCards(s).length);
  assert.equal(cards.length,Object.keys(s.cards).length);
  assert(s.elements.every(n=>n.type==='card'||n.type==='text'&&n.role));
  for(const c of cards){
    assert.equal(s.cards[c.id],c);
    assert(c.blocks.every(b=>['text','image'].includes(b.type)));
    for(const b of c.blocks){
      assert(b.rect.w>0&&b.rect.h>0);
      assert(b.rect.x>=-.001&&b.rect.x+b.rect.w<=c.rect.w+.001,'outside card x '+JSON.stringify(b.rect));
      assert(b.rect.y>=-.001&&b.rect.y+b.rect.h<=c.rect.h+.001,'outside card y '+JSON.stringify(b.rect));
    }
    assert(c.rect.w>=140-.001&&c.rect.h>=52-.001);
  }
  function visit(n){
    if(n.type==='leaf')return s.cards[n.cardId].rect;
    const row=n.direction==='row',[p,k,a,l]=row?['x','w','y','h']:['y','h','x','w'];
    assert(n.weights.every(w=>w>0&&isFinite(w))&&n.weights.length===n.children.length&&n.children.length>=2);
    const children=n.children.map(visit),r={...children[0]};
    for(const c of children.slice(1)){
      near(c[a],r[a]);near(c[l],r[l]);
      near(r[p]+r[k]+(n.gap??(row?14.5:14)),c[p]);
      r[k]=c[p]+c[k]-r[p];
    }
    return r;
  }
  if(!cards.length){assert(!s.bento);return}
  const outer=visit(s.bento);
  for(const [k,x] of Object.entries(B.bounds(s)))near(outer[k],x);
}
function summary(s){
  const rows=allCards(s).filter(n=>n.type!=='card').map(b=>{
    if(b.type==='math')return b.latex;
    if(b.type==='image')return JSON.stringify([b.imageAssetId,b.imageTransform,b.imageCrop]);
    return b.doc.blocks.map(p=>p.runs.map(r=>r.type==='math'?r.latex:r.text).join('')).join('\n');
  });
  return rows.sort();
}
for(const [name,doc] of Object.entries({v1:require('../src/project.json'),cee:load('m1b/cee_demo'),m2a:load('m2a/m2a_edited'),m2b:load('m2b/m2b_free_demo')})){
  const p=migrate(doc),old=doc.schemaVersion===3?doc.slides:legacyProject(doc).slides.map(expandSlide);
  assert.equal(p.schemaVersion,4);
  let max=0,compared=0;
  p.slides.forEach((s,i)=>{
    const original=old[i],back=round(s);
    assert.deepEqual(summary(s),summary(original));
    assert.deepEqual(summary(back),summary(s));
    assert.equal(s.notes,original.notes);
    check(s);check(back);
    if(doc.schemaVersion===3&&s.sourceTemplate==='blank')return;
    for(const n of allCards({...original,stash:[]})){
      const el=n.type==='card'?back.cards[n.id]:allCards(back).find(t=>t.id===n.id)||
        (n.role?back.elements.find(t=>n.role===t.role):null)||
        back.cards[original.elements.find(c=>c.blocks?.includes(n)).id].blocks.find(t=>t.kind===n.kind);
      for(const key of ['x','y','w','h']){
        max=Math.max(max,Math.abs(n.rect[key]-el.rect[key]));compared++;
        near(n.rect[key],el.rect[key]);
        if(n.accent)near(n.accent.rect[key],el.accent.rect[key]);
      }
    }
  });
  results[name]={slides:p.slides.length,compared,max};
}
for(const layout of Object.keys(layouts)){
  const s=createSlide(layout);check(s);check(round(s));
  for(const l of Object.keys(layouts)){
    const c=structuredClone(s);switchLayout(c,l);check(round(c));
  }
}
for(let i=0;i<10;i++){
  const s=createSlide('blank'),c=makePaper(i);
  assert(B.insert(s,c));check(round(s));
  for(const d of ['col','row']){
    const b=makeBlock('image',100,100);
    B.addBlock(c,b,null,d);check(round(s));
    B.removeBlock(c,b);check(round(s));
  }
  B.toggle(c);check(round(s));B.toggle(c);check(round(s));
}
const s=createSlide('blank');
for(const i of [1,8,2,3,4,5]){
  assert(B.insert(s,makePaper(i)));
  check(s);
}
assert.equal(s.bento.children[0].children.length,4);
assert.equal(s.bento.children.at(-1).type,'leaf');
for(const edge of ['left','right','top','bottom','center']){
  for(const page of edge==='center'?[false]:[false,true]){
    const sheet=createSlide('three-column-cards');
    const [a,b]=nodes(sheet);
    assert(B.dock(sheet,a,page?null:b,edge));check(sheet);
    for(const handle of B.layout(sheet)){
      for(const delta of [1000,-1000,null]){
        B.resize(sheet,handle,delta);check(sheet);
      }
    }
    const copy=round(sheet);
    B.rekey(copy);check(copy);
    assert(!allCards(sheet).some(c=>allCards(copy).some(x=>x.id===c.id)));
    while(nodes(sheet).length){B.remove(sheet,nodes(sheet)[0]);check(sheet)}
  }
}
// Stress heterogeneous real content and repeated edits in one document.
const old=migrate(load('m2b/m2b_free_demo'));
for(const original of old.slides){
  const docs=summary(original).filter(Boolean);
  for(const l of Object.keys(layouts)){
    const target=structuredClone(original);
    switchLayout(target,l);
    const restored=round(target);
    check(restored);
    const payload=summary(restored);
    for(const str of docs){
      const i=payload.indexOf(str);
      assert(i>=0,'lost '+str+' in '+l);
      payload.splice(i,1);
    }
  }
}
let seed=112358;
const random=()=>((seed=seed*16807%2147483647)/2147483647);
const choice=list=>list[Math.floor(random()*list.length)];
const edges=['left','right','top','bottom','center'];
const stats={insert:0,reject:0,remove:0,dock:0,resize:0};
let sheet=createSlide('blank');
for(let i=0;i<1000;i++){
  const cards=nodes(sheet),c=choice(cards),n=choice(cards),p=random();
  if(cards.length<2||p<.22){
    if(B.insert(sheet,makePaper(Math.floor(random()*10)),c))stats.insert++;
    else stats.reject++;
  }else if(p<.39){
    B.remove(sheet,c);stats.remove++;
  }else if(p<.63){
    if(B.dock(sheet,c,random()<.4?null:n,choice(edges)))stats.dock++;
  }else if(p<.85){
    const g=choice(B.layout(sheet));
    B.resize(sheet,g,(random()-.5)*1000);stats.resize++;
  }else if(p<.93)B.toggle(c);
  else if(c.blocks.length&&p<.96)B.removeBlock(c,choice(c.blocks));
  else B.addBlock(c,makeBlock('image',100,100),choice(c.blocks),choice(['row','col']));
  check(sheet);
  if(i%11===0){sheet=round(sheet);check(sheet)}
}
results.stress=stats;
const broken=structuredClone(s);
broken.bento.weights[0]=0;
assert.throws(()=>B.revive(broken));
// Exercise the same graph codec as a tear-off. A title edit replaces its
// RichTextDoc; the JSON representation must use the latest document.
const {encode,decode}=new Function(source('ui/tabs')+'\nreturn TabStore')();
const active=structuredClone(old),sample=nodes(active.slides[5])[0];
sample.blocks.find(b=>b.role==='title'||b.kind==='title').doc={blocks:[{runs:[{type:'text',color:'#BB5577',text:'edited title'}]}]};
const session={project:active,overrides:new Map([['k',1]]),history:{past:[old],future:[]}};
const decoded=decode(encode(session));
assert.equal(decoded.overrides.get('k'),1);
for(const doc of [decoded.project,...decoded.history.past])doc.slides.forEach(check);
assert.deepEqual(summary(round(decoded.project.slides[5])),summary(active.slides[5]));
const duplicate=structuredClone(decoded.project.slides[5]);
B.rekey(duplicate);decoded.project.slides.push(duplicate);
const left=nodes(duplicate)[0],right=nodes(duplicate)[1];
assert(B.dock(duplicate,left,right,'center'));
assert(duplicate.cards[left.id]===left);
assert.equal(round(duplicate).cards[left.id].blocks.find(b=>b.role==='title'||b.kind==='title').doc.blocks[0].runs[0].text,'edited title');
results.invariants=count;
console.log(JSON.stringify(results,null,2));

// --web additionally exercises the production ZIP and offline decode path.
// Requires the same Playwright and installed Chrome as the integration tests.
async function checkBrowser(){
  const {pathToFileURL}=require('node:url');
  const browser=await require('playwright').chromium.launch({channel:'chrome'});
  try{
    const p=await browser.newPage({offline:true}),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await p.goto(pathToFileURL('dist/index.html').href);
    await p.waitForSelector('body[data-ready=true]');
    await p.setInputFiles('#importFile','output/m7/inputs/m2b_free_demo.noteslide');
    await p.waitForFunction(()=>project.slides.length===13);
    const report=await p.evaluate(async()=>{
      completeDeck();go(12);await document.fonts.ready;
      const prev=project,raw=archive.pack(),{doc}=await archive.open(raw);
      const digest=n=>n.type==='text'?n.doc.blocks.map(b=>b.runs):n.type==='image'?[n.imageAssetId,n.imageCrop,n.imageTransform]:null;
      const sig=s=>allCards(s).map(digest).filter(x=>x&&x[0]?.length).map(x=>JSON.stringify(x)).sort();
      const a=Object.keys(prev.assets);
      if(a.some(id=>prev.assets[id].src!==doc.assets[id]?.src))throw Error('asset mismatch');
      const check=(s,t)=>{
        const payload=sig(t);
        for(const r of sig(s)){
          const i=payload.indexOf(r);
          if(i<0)throw Error('payload lost '+r);payload.splice(i,1);
        }
        if(s.notes!==t.notes)throw Error('notes');
      };
      let trials=0;
      for(const [idx,s] of doc.slides.entries()){
        check(prev.slides[idx],s);
        for(const key of Object.keys(layouts)){
          const copy=structuredClone(s);
          switchLayout(copy,key);
          const packed=archive.pack({...doc,slides:[copy]});
          const parsed=JSON.parse(new TextDecoder().decode(fflate.unzipSync(packed)['project.json']));
          const t=migrate(parsed).slides[0];
          check(s,t);
          trials++;
        }
      }
      return {trials,assets:a.length,fit:textFits()};
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(report,{trials:13*Object.keys(layouts).length,assets:13,fit:true});
    console.log('Chrome offline V3 → V4',report);
  }finally{await browser.close()}
}
if(process.argv.includes('--web'))checkBrowser().catch(err=>{console.error(err);process.exitCode=1});
