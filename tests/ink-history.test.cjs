'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {join}=require('node:path');
const source=fs.readFileSync(join(__dirname,'../src/core/ink-history.js'),'utf8');
const history=vm.runInNewContext(source+'\ncreateInkHistory');
function session(){
  const h=history(),ink=new Map();
  function start(page,zoom=''){
    const key=page+':'+zoom,line={points:[]};
    if(!ink.has(key))ink.set(key,[]);
    ink.get(key).push(line);
    h.begin(page,key,line);
    return line;
  }
  return {ink,start,undo:page=>h.step(page,ink,false),redo:page=>h.step(page,ink,true),clear:page=>h.clear(page,ink)};
}

test('a finished stroke and its final snap remain one reversible action',()=>{
  const {start,ink,undo,redo}=session();
  const line=start(0);
  line.points.push([.4,.1],[.4,.5]);line.snap='line';
  assert.ok(undo(0));
  assert.equal(ink.size,0);
  assert.ok(redo(0));
  assert.deepEqual(ink.get('0:')[0],line);
  assert.equal(redo(0),false);
});

test('undo clear restores the slide and enlarged figures without changing other pages',()=>{
  const {start,ink,undo,redo,clear}=session();
  start(1);start(1,'fig');start(10);
  clear(1);clear(1);
  assert.deepEqual([...ink.keys()],['10:']);
  assert.ok(undo(1));
  assert.equal(ink.size,3);
  assert.ok(undo(1));assert.equal(ink.has('1:fig'),false);
  assert.ok(redo(1));assert.ok(redo(1));
  assert.deepEqual([...ink.keys()],['10:']);
  assert.ok(undo(1));assert.equal(ink.get('1:fig').length,1);
});

test('new ink invalidates only this slide’s redo stack',()=>{
  const {start,undo,redo}=session();
  start(1);start(2);
  undo(1);undo(2);
  start(1);
  assert.equal(redo(1),false);assert.ok(redo(2));
  assert.equal(undo(3),false);
});
