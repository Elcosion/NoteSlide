'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({structuredClone,crypto,TextDecoder});
for(const name of ['core/schema','core/sync','core/layouts','core/bento','render/table','ui/presets','core/privacy','core/placement'])
  vm.runInContext(fs.readFileSync('src/'+name+'.js','utf8'),ctx);
const {Bento:B,rich,makeBasicPaper:make,Placement:P,Privacy}=
  vm.runInContext('({Bento,rich,makeBasicPaper,Placement,Privacy})',ctx);
function setup(kind='image'){
  const s=B.createSlide('blank'),c=make(kind);
  assert.ok(B.insert(s,c,null));
  B.flow(s);B.layout(s,{});
  return {s,c,b:c.blocks[0]};
}

test('flow → free preserves geometry, annotations, crop, ROI and an empty restoration slot',()=>{
  const {s,c,b}=setup();
  Object.assign(b,{imageAssetId:'synthetic',annotations:[{id:'label'}],imageCrop:{x:.15,y:.2,w:.5,h:.5},magnifiers:[{id:'lens'}]});
  const r=P.absolute(c,b),original=structuredClone(b);
  const n=P.detach(s,c,b);
  assert.deepEqual({...n.rect},{...r});
  assert.equal(b.imageAssetId,undefined);
  assert.equal(P.origin(s,n).b,b);
  P.position(s,n,{...r,w:r.w/2});
  const back=P.attach(s,n,c);
  for(const k of ['annotations','magnifiers','imageCrop','imageAssetId'])assert.deepEqual(back[k],original[k]);
  assert.equal(s.freeElements.length,0);
  assert.equal(back.placement.mode,'flow');
  assert.deepEqual({...P.absolute(c,back)},{...r});
});

test('card-relative placements follow geometry, duplication, rekey, removal and unbinding',()=>{
  const {s,c,b}=setup('table'),n=P.anchor(P.detach(s,c,b),c);
  const before={...n.rect};
  c.rect={...c.rect,w:c.rect.w/2,x:c.rect.x+20};
  P.project(s);
  assert.equal(n.rect.w,before.w/2);
  assert.equal(n.table.rect.x,n.rect.x);
  const copy=B.copy(c);
  assert.ok(B.insert(s,copy,null));
  const [companion]=P.copyAnchors(s,c,s,copy);
  assert.notEqual(n.id,companion.id);
  assert.equal(P.origin(s,companion).c,copy);
  B.rekey(s);
  assert.equal(companion.placement.parentCardId,copy.id);
  assert.equal(P.origin(s,companion).c,copy);
  P.free(n);
  B.remove(s,copy);B.remove(s,c);
  assert.equal(s.freeElements.length,1);
  assert.equal(n.placement.mode,'free');
});

test('free images organize into 2/4/6 distinct Bento slots without losing assets',()=>{
  for(const count of [2,4,6]){
    const s=B.createSlide('blank');
    const items=Array.from({length:count},(_,i)=>P.append(s,P.free({id:'item'+i,type:'free-image',imageAssetId:'asset'+i,rect:{x:20,y:20,w:180,h:80}})));
    assert.ok(P.grid(s,items));
    B.flow(s);B.layout(s,{});
    assert.equal(s.freeElements.length,0);
    const cards=Object.values(s.cards);
    assert.equal(new Set(cards.map(c=>c.blocks[0].imageAssetId)).size,count);
    assert.equal(new Set(cards.map(c=>[c.rect.x,c.rect.y].join())).size,count);
  }
});

test('privacy audit removes dormant anchors, local paths and stale placement data',()=>{
  const {s,c,b}=setup('text');
  b.doc=rich('visible-sample');
  const n=P.anchor(P.detach(s,c,b),c);
  n.placement.oldText='private-stale';
  n.imageSource={localPath:'private-source'};
  const orphan=P.append(s,P.clone(n));
  orphan.placement.parentCardId='missing';
  orphan.doc=rich('private-orphan');
  const doc={slides:[s],meta:{},assets:{}};
  assert.ok(Privacy.audit(doc,()=>new Uint8Array()).hidden>0);
  const clean=Privacy.prepare(doc,Privacy.defaults);
  assert.match(JSON.stringify(doc),/private-orphan/);
  assert.doesNotMatch(JSON.stringify(clean),/private-/);
  assert.match(JSON.stringify(clean),/visible-sample/);
  assert.equal(Privacy.audit(clean,()=>new Uint8Array()).hidden,0);
});
