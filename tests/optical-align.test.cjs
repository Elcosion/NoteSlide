'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const load=(file,expression,context={})=>vm.runInNewContext(readFileSync(join(__dirname,'../src/',file),'utf8')+'\n'+expression,context, {filename:file});
const {align}=load('layout/autofit.js','HeightFit');
const validTable=load('render/table.js','validTable');
const shiftHighlights=load('ui/tables.js','shiftHighlights',{TableLayout:load('core/table-layout.js','TableLayout')});
const slot=(content,height=100)=>({content,height});

test('optical inset uses 45% of spare height below the exact 72% cutoff',()=>{
  assert.equal(align([slot(40)]),27);
  assert.equal(align([slot(71)]),29*.45);
  for(const h of [72,80,100,115])assert.equal(align([slot(h)]),0);
  assert.equal(align([slot(0,0)]),0);
});

test('synchronized optical slots reserve one inset, even with an individually resized block',()=>{
  const pair=[slot(25),slot(58)];
  assert.equal(align(pair),42*.45);
  assert.equal(align(pair.reverse()),42*.45);
  assert.equal(align(pair.concat(slot(65,90))),0);
  assert.equal(align(pair.concat(slot(20,50))),30*.45);
});

test('manual alignment overrides auto without pushing oversized content above the frame',()=>{
  assert.equal(align([slot(80)],'top'),0);
  assert.equal(align([slot(80)],'middle'),10);
  assert.equal(align([slot(80)],'bottom'),20);
  assert.equal(align([slot(105)],'bottom'),0);
});

test('table row emphasis survives insertion and deletion, dropping only removed rows',()=>{
  const t={highlightRows:[0,2,4]};
  shiftHighlights(t,1,1);assert.deepEqual(t.highlightRows,[0,3,5]);
  shiftHighlights(t,3,-1);assert.deepEqual(t.highlightRows,[0,4]);
  shiftHighlights(t,0,-1);assert.deepEqual(t.highlightRows,[3]);
});

test('archives accept legacy and highlighted tables and reject invalid positions',()=>{
  const sample={rows:[[{}],[{}]],colWeights:[1],colAligns:['left'],hasHeaderRow:true};
  const valid=t=>validTable({...sample,...t},()=>{});
  assert.ok(valid({}));
  assert.ok(valid({verticalAlign:'auto',highlightRows:[0,1]}));
  for(const rows of [[-1],[2],[1.2],['1'],{}])assert.equal(valid({highlightRows:rows}),false);
  assert.equal(valid({verticalAlign:'left'}),false);
});
