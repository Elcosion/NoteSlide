'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {join}=require('node:path');
const source=fs.readFileSync(join(__dirname,'../src/core/table-merge.js'),'utf8');
const api=vm.runInNewContext(source+'\nTableMerge');
const rect=(row,col,rowSpan,colSpan)=>({row,col,rowSpan,colSpan});

test('merges require a bounded, integer, non-overlapping rectangular range',()=>{
  const good=rect(0,1,2,2);
  assert.ok(api.valid(undefined,3,3));
  assert.ok(api.valid([good,rect(2,0,1,3)],3,3));
  for(const m of [null,rect(0,0,1,1),rect(0,1,1.5,1),rect(1,1,2,1),
    rect(2,0,2,2),rect(-1,0,2,1),rect(0,3,1,2)])
    assert.equal(api.valid([good,m],3,3),false);
});

test('reverse drag expands through multiple touching merges, splitting recovers data',()=>{
  const table={rows:[['One','Two','Three'],['Four','Five','Six']],merges:[rect(1,1,1,2),rect(0,0,2,1)]};
  const range=api.region(table,0,1,1,0);
  assert.deepEqual({...range},rect(0,0,2,3));
  api.set(table,range,true);
  assert.equal(table.merges.length,1);
  assert.equal(api.at(table,1,2),table.merges[0]);
  api.set(table,range,false);
  assert.equal(api.at(table,1,2),undefined);
  assert.equal(table.rows[1][2],'Six');
});

test('row and column edits translate, grow, shrink or retire spans',()=>{
  const table={merges:[rect(1,1,2,2)]};
  const check=(...args)=>assert.deepEqual({...table.merges[0]},rect(...args));
  api.shift(table,'row',1,1);check(2,1,2,2);
  api.shift(table,'col',2,1);check(2,1,2,3);
  api.shift(table,'col',4,1);check(2,1,2,3);
  api.shift(table,'col',0,-1);check(2,0,2,3);
  api.shift(table,'row',2,-1);check(2,0,1,3);
  api.shift(table,'col',1,-1);check(2,0,1,2);
  api.shift(table,'col',0,-1);
  assert.equal(table.merges.length,0);
});
