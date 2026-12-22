'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ink=vm.runInNewContext(fs.readFileSync('src/core/ink-stroke.js','utf8')+';InkStroke');
const ring=Array.from({length:40},(_,i)=>[220+108*Math.cos(i*.157),142+77*Math.sin(i*.157),i*16]);
const normalized=ps=>ps.map(([x,y,t])=>[x/960,y/540,t]);
test('Closed quadratic ink drops repeated points and micro jitter',()=>{
  const raw=[[1,1,0],[2,1,10],[1,1,15],[1,2,20],...ring];
  assert.equal(ink.smooth(raw,1.5).length,41);
  const path=ink.render(normalized(raw),540,1.5,false);
  assert.equal(path.shape,'free');assert.match(path.d,/^M .* Q .* Z$/);assert(!path.d.includes('NaN'));
  assert(ink.render([[0,0,0]],540,1.5,false).d.endsWith('Z'));
});
test('Velocity controls width within 1.8–4.2 pt and both ends taper',()=>{
  const widths=time=>ink.smooth(Array.from({length:16},(_,i)=>[i*6,0,i*time]),1.5).map(p=>2*p[2]);
  const fast=widths(1),slow=widths(120);
  for(const seq of [fast,slow]){
    assert.equal(seq.at(-1),1.8);assert.equal(seq[0],1.8);assert(seq.every(w=>w>=1.8&&w<=4.2));
  }
  assert(slow[12]>fast[12]+1.5);
});
test('Only held strokes snap to ellipse, line or arrow',()=>{
  for(const [points,shape] of [[ring,'ellipse'],[[[0,0,0],[30,1,1],[81,0,2]],'line'],[[[0,0,0],[90,0,1],[78,8,2]],'arrow']]){
    const ps=normalized(points);
    assert.equal(ink.render(ps,540,1,false).shape,'free');
    assert.equal(ink.render(ps,540,1,true).shape,shape);
  }
  assert(!ink.geometry([[0,0],[10,0],[0,0]]));
  assert(!ink.geometry([[0,0],[45,66],[110,58],[145,0]]));
});
