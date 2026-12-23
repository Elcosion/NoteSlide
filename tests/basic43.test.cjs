'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({structuredClone,crypto,TextDecoder});
for(const name of ['core/schema','core/sync','core/layouts','core/bento','render/table','ui/presets','core/privacy'])
  vm.runInContext(fs.readFileSync('src/'+name+'.js','utf8'),ctx);
const {Bento:B,rich,makeBasicPaper:make,basicPaperNames:names,Privacy:P}=
  vm.runInContext('({Bento,rich,makeBasicPaper,basicPaperNames,Privacy})',ctx);

test('v4.3 six basic papers contain only their requested blocks',()=>{
  const kinds={text:['body'],image:['image'],table:['table'],'title-body':['title','body'],'title-image':['title','image'],'image-caption':['image','caption']};
  assert.deepEqual(Object.keys(names),Object.keys(kinds));
  for(const [kind,expected] of Object.entries(kinds)){
    const c=make(kind);
    assert.deepEqual(Array.from(c.blocks,n=>n.kind||n.type),expected);
    assert.equal(c.accent.visible,false);
  }
});

test('fit and custom sizes center in the original slot without moving siblings',()=>{
  const s=B.createSlide('blank'),a=make('text'),b=make('image');
  a.blocks[0].doc=rich('Short');
  assert.ok(B.insert(s,a,null));
  assert.ok(B.insert(s,b,null));
  B.flow(s);B.layout(s,{});
  const slot={...a.rect},other={...b.rect};
  a.paperSize={mode:'fit'};B.layout(s,{});
  assert.ok(a.rect.w<slot.w&&a.rect.h<slot.h);
  assert.equal(a.rect.x+a.rect.w/2,slot.x+slot.w/2);
  assert.equal(a.rect.y+a.rect.h/2,slot.y+slot.h/2);
  a.paperSize={mode:'custom',w:190,h:100};B.layout(s,{});
  assert.equal(a.rect.w,190);assert.equal(a.rect.h,100);
  assert.deepEqual({...b.rect},other);
  a.paperSize={mode:'custom',w:900,h:540};B.layout(s,{});
  assert.deepEqual({...a.rect},slot);
  delete a.paperSize;B.layout(s,{});
  assert.deepEqual({...a.rect},slot);
});

test('stored hidden parts must be counted, removed only from public copy',()=>{
  const s=B.createSlide('blank'),c=make('text');
  c.blocks[0].doc=rich('visible-label');
  c.hiddenParts={title:{doc:rich('private-label')}};
  B.insert(s,c,null);
  const doc={slides:[s],meta:{},assets:{}};
  assert.ok(P.audit(doc,()=>new Uint8Array()).hidden>0);
  const copy=P.prepare(doc,P.defaults);
  assert.doesNotMatch(JSON.stringify(copy),/private-label/);
  assert.match(JSON.stringify(copy),/visible-label/);
  assert.match(JSON.stringify(doc),/private-label/);
  assert.equal(P.audit(copy,()=>new Uint8Array()).hidden,0);
});
