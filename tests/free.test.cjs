'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const geometry=vm.runInNewContext(fs.readFileSync('src/core/free.js','utf8')+';FreeGeometry');
const r={x:300,y:200,w:120,h:60},empty={x:[],y:[]};
test('eight free resize handles keep opposite edges fixed and never invert',()=>{
  for(const dir of ['n','ne','e','se','s','sw','w','nw']){
    for(const delta of [-1000,15,1000]){
      const {rect:b}=geometry.transform(r,dir,delta,delta,empty);
      assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=960&&b.y+b.h<=540);
      assert.ok(b.w>=24&&b.h>=18);
      if(dir.includes('w'))assert.equal(b.x+b.w,420);else assert.equal(b.x,300);
      if(dir.includes('n'))assert.equal(b.y+b.h,260);else assert.equal(b.y,200);
      if(delta===15){
        assert.equal(b.w,dir.includes('w')?105:dir.includes('e')?135:120);
        assert.equal(b.h,dir.includes('n')?45:dir.includes('s')?75:60);
      }
    }
  }
});
test('image corner lock follows either axis, shift and side handles resize independently',()=>{
  for(const d of ['nw','ne','se','sw']){
    for(const [x,y] of [[15,10],[0,40],[-300,80],[500,-800]]){
      const b=geometry.transform(r,d,x,y,empty,true).rect;
      assert.equal(b.w,2*b.h);
      assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=960&&b.y+b.h<=540);
    }
  }
  assert.equal(geometry.transform(r,'sw',0,40,empty,false).rect.w,120);
  assert.equal(geometry.transform(r,'s',0,40,empty,true).rect.w,120);
});
test('snap guides match page center, margins and sibling edges without preventing overlap',()=>{
  const targets=geometry.guides([{x:596,y:200,w:80,h:60}]);
  const move=(dx,dy,snap=targets)=>geometry.transform(r,'move',dx,dy,snap);
  assert.equal(move(117,39).x,480);
  assert.equal(move(-261,-177).x,39.5);
  assert.equal(move(294,2).x,596);
  assert.equal(move(294,2).rect.y,200);
  assert.equal(move(294,2,empty).rect.x,594);
  assert.equal(move(294,2,empty).y,undefined);
  assert.equal(geometry.transform(r,'e',173,0,targets).rect.w,296);
});
test('stack operations preserve sibling order and leave input unchanged',()=>{
  const [a,b,c,d]=[1,1,3,4].map(zIndex=>({zIndex})),start=[d,a,c,b];
  for(const [action,result] of [['up',[a,c,b,d]],['down',[b,a,c,d]],['front',[a,c,d,b]],['back',[b,a,c,d]]]){
    const stacked=geometry.stack(start,b,action);
    assert.ok(result.every((item,i)=>stacked[i]===item));
  }
  assert.equal(start[0],d);
});
test('asset and selection traversal includes free images, text and inner table nodes only',()=>{
  const allCards=vm.runInNewContext(fs.readFileSync('src/core/schema.js','utf8')+';allCards');
  const image={type:'free-image',imageAssetId:'asset'},text={type:'free-text'},table={type:'table'};
  const slide={elements:[],freeElements:[image,text,{type:'free-table',table}]};
  assert.deepEqual(Array.from(allCards(slide)),[image,text,table]);
  assert.deepEqual(Array.from(allCards({elements:[]})),[]);
});

test('multi-select geometry preserves end bounds and normalizes dimensions without mutating input',()=>{
  const input=[{x:0,y:40,w:80,h:80},{x:36,y:120,w:140,h:50},{x:900,y:500,w:60,h:40}];
  const pos=key=>geometry.arrange(input,key);
  for(const key of ['left','center','right','top','middle','bottom','width','height','spreadX','spreadY']){
    for(const b of pos(key))assert(b.x>=0&&b.x+b.w<=960&&b.y>=0&&b.y+b.h<=540);
  }
  assert.equal(pos('width')[2].x,880);
  assert.equal(pos('height')[2].y,460);
  assert.equal(pos('center')[0].x,440);
  assert.equal(pos('right')[1].x,820);
  assert.equal(pos('spreadX')[1].x,420);
  assert.equal(pos('spreadY')[1].y,285);
  assert.equal(input[1].x,36);
  assert.equal(input[1].y,120);
});
