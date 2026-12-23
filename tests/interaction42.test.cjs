'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({structuredClone,crypto});
for(const name of ['schema','sync','layouts','bento','variants','page-tools'])
  vm.runInContext(fs.readFileSync('src/core/'+name+'.js','utf8'),ctx);
const {Bento:B,PageTools:T,plain,rich,allCards}=vm.runInContext('({Bento,PageTools,plain,rich,allCards})',ctx);

test('v4.2 forced spacing takes precedence without overwriting authored spacing',()=>{
  const page={density:'compact'},theme={density:'spacious',forceDensity:true};
  assert.equal(B.density(page,theme).margin,44);
  theme.forceDensity=false;
  assert.equal(B.density(page,theme).margin,20);
  assert.equal(page.density,'compact');
});

test('inline number has a separate 10 pt gutter, stacked option and no blank gutter',()=>{
  const s=B.createSlide('three-column-cards'),c=Object.values(s.cards)[0];
  const title=c.blocks.find(b=>b.kind==='title');
  c.step.doc=rich('01');title.doc=rich('Line one and line two');
  const theme={hideAllAccents:true};
  B.flow(s);B.layout(s,theme);
  assert.equal(c.step.rect.y,title.rect.y);
  assert.equal(title.rect.x-c.step.rect.x-c.step.rect.w,10);
  const first=title.rect.y;
  c.stepLayout='stacked';B.layout(s,theme);
  assert(title.rect.y>first);
  c.stepLayout='inline';c.step.doc=rich();B.flow(s);B.layout(s,theme);
  assert.equal(c.step,undefined);assert(title.rect.x<=20);
  title.doc=rich();B.flow(s);B.layout(s,theme);
  assert(!c.blocks.includes(title));
});

test('exchange moves image provenance and crop with the image, layout copy removes payload',()=>{
  const s=B.createSlide('three-column-cards'),[l,r]=Object.values(s.cards);
  const image=c=>c.blocks.find(n=>n.type==='image'),title=c=>c.blocks.find(n=>n.kind==='title');
  const a=image(l),b=image(r);
  title(l).doc=rich('first');title(r).doc=rich('second');
  s.notes='internal';s.citation=rich('private');
  Object.assign(a,{imageAssetId:'id1',imageCrop:{left:.2},imageSource:{localPath:'private'},annotations:[{id:'ann'}],magnifiers:[{id:'roi'}]});
  b.imageAssetId='id2';b.compareAssetId='id3';
  const before=a.rect;
  T.exchange(a,b,l,r);
  assert.equal(a.imageAssetId,'id2');assert.equal(a.compareAssetId,'id3');
  assert.equal(a.rect,before);assert.equal(b.annotations[0].id,'ann');
  assert.equal(b.imageCrop.left,.2);assert.equal(plain(title(l).doc),'second');
  const copy=T.blankCopy(s);
  assert.notEqual(copy.id,s.id);assert.equal(copy.notes,'');
  assert(!/private|internal|first|second|imageAssetId|compareAssetId|imageCrop|magnifiers|annotations/.test(JSON.stringify(copy)));
  assert.equal(allCards(copy).filter(n=>n.type==='image').length,3);
  assert.equal(s.notes,'internal');assert.equal(b.imageSource.localPath,'private');
});

test('page jump resolves main and backup numbers within variant order',()=>{
  const d={slides:['a','b','c','d','e'].map((id,i)=>({id,isBackup:i>1})),variants:[{id:'short',slideIds:['b','d','c','a']}],activeVariantId:'short'};
  assert.equal(T.locate(d,'1'),1);assert.equal(T.locate(d,'B1'),3);
  assert.equal(T.locate(d,' b02 '),2);assert.equal(T.locate(d,'B3'),-1);
  assert.equal(T.locate(d,'1.2'),-1);assert.equal(T.locate(d,'0'),-1);
});
