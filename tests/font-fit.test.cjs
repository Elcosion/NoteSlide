'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const source=readFileSync(join(__dirname,'../src/layout/font-fit.js'),'utf8');
const {solve,minimum}=require('node:vm').runInNewContext(source+'\nFontFit', {}, {filename:require('node:url').pathToFileURL(join(__dirname,'../src/layout/font-fit.js')).href});

test('type floors protect slide headings, card titles, metrics and body text',()=>{
  const roles=['title','page-title','section-title','cover-title','thanks-title','metric','body','caption','cell'];
  const floors=[13,20,20,20,20,22,11,11,11];
  assert.deepEqual(roles.map(minimum),floors);
  assert.deepEqual(solve(roles.map(role=>({role,base:56})),batch=>batch.map(()=>false)),floors);
  assert.deepEqual(solve([{role:'metric',base:17}],batch=>batch.map(()=>false)),[17]);
});

test('binary search returns the largest fitting half-point in batched probes',()=>{
  const fields=[],limits=[];
  for(const [role,base] of [['metric',43],['title',19],['body',15.5],['page-title',31]]){
    for(let pt=minimum(role)-1;pt<=base+1;pt+=.125){
      fields.push({role,base});limits.push(pt);
    }
  }
  let passes=0;
  const sizes=solve(fields,batch=>{
    passes++;
    assert.equal(new Set(batch.map(item=>item.index)).size,batch.length);
    return batch.map(({index,pt})=>pt<=limits[index]);
  });
  assert(passes<=7);
  fields.forEach(({role,base},i)=>assert.equal(sizes[i],Math.min(base,Math.max(minimum(role),Math.floor(limits[i]*2)/2))));
});

test('matching slots shrink as a group, respond to deletion and never change design data',()=>{
  const fields=['A/body','A/body','A/body','A/title','B/body',undefined,undefined]
    .map(slot=>Object.freeze({role:'body',base:15,slot}));
  const limits=[20,12.2,14.9,15,15,11.8,17];
  const fit=()=>solve(fields,batch=>batch.map(({index,pt})=>pt<=limits[index]));
  assert.deepEqual(fit(),[12,12,12,15,15,11.5,15]);
  limits.fill(20);
  assert.deepEqual(fit(),fields.map(()=>15));
  assert.deepEqual(solve([],()=>assert.fail()),[]);
});
