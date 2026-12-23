'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {libraryStore}=require('../electron/library');
const gesture=vm.runInNewContext(fs.readFileSync('src/core/show-gesture.js','utf8')+'\nShowGesture');
test('show gesture commits exactly once at 8px / 400ms and ignores later movement',()=>{
  assert.equal(gesture.next('pending',399,8),'pending');
  assert.equal(gesture.next('pending',400,8),'magnifier');
  assert.equal(gesture.next('pending',3,8.001),'pen');
  assert.equal(gesture.next('magnifier',840,600),'magnifier');
  assert.equal(gesture.next('pen',500,0),'pen');
});
test('lens stays on screen and the wheel cannot escape its zoom bounds',()=>{
  assert.equal(gesture.place(0,1100),6);
  assert.equal(gesture.place(500,1100),390);
  assert.equal(gesture.place(1100,1100),874);
  assert.equal(gesture.scale(2.5,3000),1.5);
  assert.equal(gesture.scale(2.5,-3000),5);
});
function library(){
  const tmp=path.resolve('output/v4.2/tests');fs.mkdirSync(tmp,{recursive:true});
  const dir=fs.mkdtempSync(path.join(tmp,'materials-'));
  const use=()=>libraryStore(dir,fs.writeFileSync);
  const add=name=>use()('add',{name,tags:'',type:'page',bytes:Buffer.from('PKsynthetic')});
  return {dir,use,add};
}
test('material names and recency survive reload, mixed invalid batch keeps every asset',()=>{
  const {use,add}=library();
  const a=add('a'),b=add('b');
  use()('rename',{id:a.id,name:'  Revised  '});
  use()('touch',{id:a.id});
  assert.throws(()=>use()('rename',{id:a.id,name:' '}));
  assert.throws(()=>use()('remove',[a.id,'../outside']));
  assert.throws(()=>use()('remove',[a.id,crypto.randomUUID()]));
  assert.equal(use()('list')?.find(n=>n.id===a.id).name,'Revised');
  assert.equal(use()('list').length,2);
  assert.equal(use()('get',b.id).toString(),'PKsynthetic');
});
test('material cleanup is confined to selected generated entries and removes stored bytes',()=>{
  const {dir,use,add}=library();
  const a=add('one'),b=add('two'),c=add('keep');
  assert.throws(()=>libraryStore(dir,()=>{throw Error('write failure')})('remove',[c.id]));
  use()('remove',[a.id,b.id]);
  assert.deepEqual(fs.readdirSync(path.join(dir,'assets')),[c.id+'.noteslide']);
  assert.deepEqual(use()('list').map(n=>n.id),[c.id]);
  assert.throws(()=>use()('get',a.id));
  assert.equal(use()('get',c.id).toString(),'PKsynthetic');
});