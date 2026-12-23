'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const order=vm.runInNewContext(fs.readFileSync('src/core/variants.js','utf8')+'\nVariantOrder');
const {bindFiles,overwrite}=require('../electron/versions');
const {zipSync,strToU8}=require('../src/vendor/fflate');
const deck=()=>({slides:['a','b','c'].map(id=>({id})),variants:[{name:'短版',id:'brief',slideIds:['c','a']}],activeVariantId:'brief'});
test('variant filters by name or ID with stable order and shared slides',()=>{
  const d=deck();
  assert.deepEqual([...order.indices(d,'短版')],[2,0]);
  assert.deepEqual([...order.indices(d,'brief')],[2,0]);
  const view=order.projectDeck(d);
  assert.equal(view.slides[0],d.slides[2]);assert.equal(view.activeVariantId,null);
  assert.equal(d.slides.length,3);assert.equal(d.activeVariantId,'brief');
  assert.throws(()=>order.projectDeck(d,'missing'),/找不到/);
});
test('deleted pages and duplicate IDs cannot duplicate a projection or expose an empty talk',()=>{
  const d=deck();d.variants[0].slideIds=['c','c','missing'];
  assert.deepEqual([...order.indices(d)],[2]);
  d.slides.pop();assert.throws(()=>order.indices(d),/没有可用/);
});
test('variant drag preserves the relative order of the selection',()=>{
  const ids=['a','b','c','d','e'];
  assert.deepEqual(order.move(ids,['d','b'],'a',false),['b','d','a','c','e']);
  assert.deepEqual(ids,['a','b','c','d','e']);
});
test('named milestone survives rolling history with path-bound reads',()=>{
  const base=path.resolve('output/v4.1');fs.mkdirSync(base,{recursive:true});
  const home=fs.mkdtempSync(path.join(base,'pins-')),routes={},file=path.join(home,'demo.noteslide');
  bindFiles({app:{getPath:()=>home},handle:(id,fn)=>routes[id]=fn,lookup:()=>({file}),read:f=>fs.readFileSync(f)});
  const data=zipSync({'manifest.json':strToU8('{"slideCount":3}')});
  const call=(...args)=>routes.versions(null,'test',...args);
  const key=call('讨论 / 里程碑',data);
  for(let i=0;i<8;i++)overwrite(path.join(home,'backups'),file,()=>fs.writeFileSync(file,data));
  const items=call();assert.equal(items.length,6);
  const pin=items.find(x=>x.key===key);
  assert.equal(pin.name,'讨论 / 里程碑');assert.equal(pin.pages,3);
  assert.deepEqual(call(key),Buffer.from(data));assert.throws(()=>call('../'+key));
});
