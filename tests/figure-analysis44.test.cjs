'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const A=vm.runInNewContext(fs.readFileSync('src/core/figure-analysis.js','utf8')+'\nFigureAnalysis');
const plots=(names,w=800)=>names.map(name=>({filename:name+'.png',width:w,height:440}));
test('before / after pairs and numbered runs sort naturally and remain complete',()=>{
  const data=plots(['run-10_before','run-2_after','run-10_after','run-2_before']);
  const {size,entries}=A.groups(data);
  assert.equal(size,2);
  assert.deepEqual(Array.from(entries,e=>e.asset),[data[3],data[1],data[0],data[2]]);
  assert.equal(A.pageTitle(entries.slice(0,2)),'run-2');
  assert.equal(A.pageTitle(A.groups(plots(['delta_-1.25V'])).entries),'delta -1.25V');
  assert.equal(A.groups(plots(['run04','run02','run03','run01'])).size,2);
});
test('grids and panoramic plots get different recommendations',()=>{
  const names=['A','B','C','D','E','F'];
  assert.equal(A.groups(plots(names.slice(0,4))).size,4);
  assert.equal(A.groups(plots(names)).size,6);
  assert.equal(A.groups(plots(names,1700)).size,1);
  assert.equal(A.groups(plots(['A_after','B_before','C_before','A_before'])).size,4);
});
test('effective DPI uses actual contained dimensions, cropped pixels and zoom',()=>{
  const frame={w:432,h:360};
  const res=A.dpi({width:1920,height:1080},frame);
  assert.equal(res.value,320);assert.equal(res.grade,'优秀');
  assert.equal(A.dpi({width:1920,height:1080},frame,1.6).value,200);
  assert.equal(A.dpi({width:960,height:1080},frame).value,216);
  assert.equal(A.dpi({width:320,height:180},frame).grade,'偏低');
  assert.equal(A.dpi({width:1920,height:1080},{w:0,h:1}),null);
});
const c={points:[{x:.1,y:.9,valueX:1,valueY:-5},{x:.9,y:.1,valueX:100,valueY:15}],logX:true,logY:false};
test('coordinate conversion supports log, reversed and linear axes in original-image space',()=>{
  const midpoint=A.estimate(c,.5,.5);
  assert.ok(Math.abs(midpoint.x-10)<1e-9);assert.equal(midpoint.y,5);
  assert.equal(A.estimate({...c,logX:false},.5,.5).x,50.5);
  const reverse={...c,points:[...c.points].reverse()};
  assert.ok(Math.abs(A.estimate(reverse,.5,.5).x-10)<1e-9);
  assert.equal(A.estimate(c,.1,.9).y,-5);
});
test('invalid ticks, degenerate scales and pointer positions outside the image give no estimate',()=>{
  assert.equal(A.estimate({...c,logY:true},.5,.5),null);
  assert.equal(A.estimate(c,-.01,.2),null);
  assert.equal(A.valid({...c,points:[c.points[0],{...c.points[1],x:.1}]}),false);
  assert.equal(A.valid({...c,points:[c.points[0],{...c.points[1],valueX:NaN}]}),false);
});
