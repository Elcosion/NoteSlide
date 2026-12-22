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

const detect=ink.detectHoldToSnapShape;
function sample(polyline){
  const out=[];
  for(let i=1;i<polyline.length;i++){
    const [x,y]=polyline[i-1],[u,v]=polyline[i];
    for(let j=0;j<8;j++)out.push([x+(u-x)*j/8,y+(v-y)*j/8,out.length*9]);
  }
  out.push([...polyline.at(-1),out.length*9]);
  return out;
}
test('Held four-corner loops become a 6pt rounded frame despite edge jitter and a small gap',()=>{
  const rect=[[0,1],[100,0],[100,60],[1,62],[0,3]];
  for(const trace of [rect,sample(rect),sample([[60,0],[166,2],[172,8],[170,76],[165,82],[7,80],[1,72],[0,7],[8,0],[46,2]])]){
    const path=detect(trace);
    assert.equal(path.shape,'rect');assert.equal((path.d.match(/ a 7.6 7.6/g)||[]).length,4);
    assert.equal((path.d.match(/ a 4.4 4.4/g)||[]).length,4);
    assert.equal(detect([...trace].reverse()).shape,'rect');
  }
  assert.equal(ink.render(normalized(sample(rect)),540,1,false).shape,'free');
  assert.notEqual(detect(rect.slice(0,3))?.shape,'rect');
  assert(!detect([[0,0],[45,40],[0,45],[45,0],[0,0]]));
});
test('Smooth ellipses keep their axes outside the 0.85 to 1.18 circle range',()=>{
  for(const ratio of [.35,.84,.85,1,1.18,1.19,3]){
    const loop=Array.from({length:41},(_,i)=>[50*ratio*Math.cos(i*Math.PI/20),50*Math.sin(i*Math.PI/20)]);
    const fix=detect(loop);
    assert.equal(fix.shape,'ellipse');
    const [,x,y]=fix.d.match(/ a (\S+) (\S+)/);
    assert.equal(x===y,ratio>=.85&&ratio<=1.18);
  }
});
test('Straight strokes snap within six degrees and leave oblique lines oblique',()=>{
  for(const angle of [-6,-2,2,6]){
    const rise=100*Math.tan(angle*Math.PI/180);
    for(const flip of [false,true]){
      const trace=y=>flip?[[20,0],[20+y,100]]:[[0,20],[100,20+y]];
      assert.equal(detect(trace(rise)).d,detect(trace(0)).d);
      assert.notEqual(detect(trace(rise*4)).d,detect(trace(0)).d);
    }
  }
});
test('The short return hook defines a symmetric arrow. Shallow retraces and right turns do not',()=>{
  const hook=angle=>[[10,20],[130,20],[130-18*Math.cos(angle*Math.PI/180),20+18*Math.sin(angle*Math.PI/180)]];
  for(const angle of [-65,-15,15,30,55,65]){
    const shape=detect(sample(hook(angle)));
    assert.equal(shape.shape,'arrow');
    assert.match(shape.d,/^M 130 20 .* Z$/);
  }
  for(const angle of [0,10,75,90])assert.notEqual(detect(sample(hook(angle)))?.shape,'arrow');
  const hooked=[[150,210],[150,70],[139,88],[150,70],[160,86]];
  assert.equal(detect(hooked).shape,'arrow');
  assert.notEqual(detect([[0,0],[50,5],[5,8]])?.shape,'arrow');
});

test('Classification across 256 synthetic examples with different aspect ratios, samples and jitter',()=>{
  const nPerKind={rect:0,ellipse:0,line:0,arrow:0};
  function check(name,points){
    assert.equal(detect(points)?.shape,name);
    nPerKind[name]++;
  }
  for(const n of [16,30,60,90])for(const [w,h] of [[110,110],[180,90],[160,240],[310,90]]){
    for(let phase=0;phase<4;phase++){
      const wiggle=j=>[1.2*Math.sin(j*3.7+phase),2.1*Math.cos(j*.8-phase)];
      const seq=Array.from({length:n+1},(_,i)=>i);
      check('ellipse',seq.map(i=>{
        const t=(i+phase)*2*Math.PI/n,[u,v]=wiggle(i);
        return [w*Math.cos(t)/2+u,h*Math.sin(t)/2+v];
      }));
      check('rect',seq.map(i=>{
        const t=4*i/n%4,[u,v]=wiggle(i);
        return [u+w*(t<1?t:t<2?1:t<3?3-t:0),v+h*(t<1?0:t<2?t-1:t<3?1:4-t)];
      }));
      const line=seq.map(i=>[i*w/n,i*(phase*7)/n+1.3*Math.sin(i*.13)]);
      check('line',line);check('arrow',[...line,[w-14,phase*7-11]]);
    }
  }
  assert.deepEqual(nPerKind,{rect:64,ellipse:64,line:64,arrow:64});
});
