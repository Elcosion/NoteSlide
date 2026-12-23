'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({crypto,structuredClone,TextDecoder,Uint8Array:class extends Uint8Array {static fromBase64(s){return Buffer.from(s,"base64")}},storage:{source:a=>a.src}});
for(const path of ['core/schema','core/variants','core/privacy','host/archive','ui/figures41'])
  vm.runInContext(fs.readFileSync('src/'+path+'.js','utf8'),context);
const {Privacy,FigureSuite,createArchive}=vm.runInContext('({Privacy,FigureSuite,createArchive})',context);
test('figure labels advance beyond z and expose each presentation style',()=>{
  assert.equal(FigureSuite.label(25,'(a)'),'(z)');
  assert.equal(FigureSuite.label(26,'a)'),'aa)');
  assert.equal(FigureSuite.label(2,'Fig. 1'),'Fig. 3');
  assert.equal(FigureSuite.lensNumber(1),'②');
});
test('public copy keeps both crop references and omits all non-presented variants',()=>{
  const crop={left:.1,top:.2,right:.3,bottom:.1};
  const original={id:'b',imageAssetId:'one',compareAssetId:'two',imageCrop:crop};
  const slides=[{id:'private',elements:[]},{id:'public',elements:[original]}];
  const source={slides,meta:{},variants:[{id:'talk',name:'Talk',slideIds:['public']}],activeVariantId:'talk'};
  const doc=Privacy.prepare(source,Privacy.defaults);
  assert.deepEqual(doc.slides.map(s=>s.id).join(','),'public');
  assert(!doc.variants&&!doc.activeVariantId);
  const refs=Privacy.refs(doc);
  assert.equal(refs.length,2);
  for(const b of refs){
    assert.deepEqual(b.imageCrop,crop);
    b.imageAssetId+='-safe';Privacy.rebase(b,{width:100,height:100},{left:10,top:20,width:60,height:70});
  }
  const after=doc.slides[0].elements[0];
  assert.equal(after.imageAssetId,'one-safe');
  assert.equal(after.compareAssetId,'two-safe');
  assert(!after.imageCrop);
  assert.equal(original.compareAssetId,'two');
});
test('archive preserves and deduplicates comparison originals for normal and background saves',()=>{
  const slides=[{elements:[{imageAssetId:'a',compareAssetId:'b'},{imageAssetId:'b',compareAssetId:'c'}]}];
  const asset=(id,src)=>({id,mimeType:'image/png',src:'data:image/png;base64,'+src});
  const source={slides,assets:{a:asset('a','YQ=='),b:asset('b','Yg=='),c:asset('c','YQ==')}};
  const archive=createArchive(()=>source,()=>{});
  for(const defer of [false,true]){
    const {doc,files}=archive.state(source,defer);
    assert.equal(Object.keys(files).length,2);
    assert.equal(doc.slides[0].elements[1].compareAssetId,'a');
    assert.equal(doc.slides[0].elements[0].compareAssetId,'b');
    assert.equal(slides[0].elements[1].compareAssetId,'c');
  }
});

