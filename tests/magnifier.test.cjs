'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const inset=vm.runInNewContext(fs.readFileSync('src/core/magnifier.js','utf8')+';Inset');
const source={x:.1,y:.2,w:.2,h:.1},target={x:.5,y:.4,w:.45,h:.45};
const entry={id:'m1',shape:'rect',source,target};
test('Rectangle and circle samples must remain normalized to their source image',()=>{
  assert(inset.valid([entry,{...entry,id:'m2',shape:'circle',borderColor:'#1d1d1d',lineWidthPt:2,showConnectors:false}]));
  for(const invalid of [{shape:'square'},{source:{...source,w:0}},{target:{...target,x:NaN}},{target:{...target,y:.8}},
    {lineWidthPt:0},{borderColor:'url(#x)'},{showConnectors:1},{source:null},{id:''}])
    assert(!inset.valid([{...entry,...invalid}]));
  assert(!inset.valid([entry,entry]));
});
test('Isotropic source pixels preserve a circular ROI on a wide asset',()=>{
  const asset={width:1600,height:400};
  const r=inset.pixels(source,asset);
  assert.deepEqual({...inset.norm(r,asset)},source);
  const fit=inset.fit(r,1);
  assert.equal(fit.w,40);assert.equal(fit.h,40);
  assert.equal(fit.x+fit.w/2,r.x+r.w/2);
});
test('Empty quadrants take precedence over busy corners, source and existing target',()=>{
  const bounds={x:80,y:40,w:380,h:200},src={x:110,y:60,w:32,h:30};
  const r=inset.place(src,bounds,[{x:80,y:140,w:150,h:100}],b=>b.y>140?.6:0);
  assert(r.x>260&&r.y<140);
  assert(r.w>src.w&&r.x+r.w<460&&r.y+r.h<240);
  assert.equal(r.w/r.h,src.w/src.h);
});
test('Circle connector endpoints lie on the circumferences and are tangent',()=>{
  const a={x:15,y:10,w:40,h:40},b={x:140,y:100,w:128,h:128};
  const lines=inset.tangents(a,b,true);
  assert.equal(lines.length,2);
  for(const {x1,y1,x2,y2} of lines){
    assert(Math.abs(Math.hypot(x1-35,y1-30)-20)<1e-6);
    assert(Math.abs(Math.hypot(x2-204,y2-164)-64)<1e-6);
    assert(Math.abs((x1-35)*(x2-x1)+(y1-30)*(y2-y1))<1e-6);
  }
  assert.equal(inset.tangents(a,a,true).length,0);
});
test('Rectangle supports join outer corners even for perfectly level samples',()=>{
  const a={x:0,y:0,w:20,h:20};
  for(const b of [{...a,x:50},{...a,y:80},{...a,x:55,y:75,w:50,h:50}]){
    const lines=inset.tangents(a,b,false);
    assert.equal(lines.length,2);
    assert(lines.every(({x1,y1,x2,y2})=>[0,20].includes(x1)&&[0,20].includes(y1)&&[b.x,b.x+b.w].includes(x2)&&[b.y,b.y+b.h].includes(y2)));
  }
  assert.equal(inset.tangents(a,a,false).length,0);
});
