'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {extendInkBounds,trimmedCrop}=vm.runInNewContext(
  fs.readFileSync('src/core/auto-trim.js','utf8')+';({extendInkBounds,trimmedCrop})');
const asset={width:100,height:100},full={...asset,left:0,top:0};
const blank=()=>({left:100,top:100,right:0,bottom:0});
test('near-white and transparency thresholds include 245 and 10',()=>{
  const b=blank();
  extendInkBounds(b,{width:2,height:1,data:[245,245,245,255,0,0,0,10]},0,0);
  assert.equal(trimmedCrop(b,full,asset),null);
  extendInkBounds(b,{width:2,height:1,data:[244,245,255,255,0,0,0,11]},23,27);
  assert.deepEqual(b,{left:23,top:27,right:25,bottom:28});
});
test('global bounds include thin lines in separate tiles, with four pixels of padding',()=>{
  const b=blank();
  for(const [x,y] of [[12,26],[78,88],[59,12]]){
    extendInkBounds(b,{width:1,height:1,data:[255,244,255,255]},x,y);
  }
  const rect={left:8,top:8,width:75,height:85};
  assert.deepEqual(structuredClone(trimmedCrop(b,full,asset)),{left:.08,right:.17,top:.08,bottom:.07});
  assert.equal(trimmedCrop(b,rect,asset),null);
});
test('blank, full bleed and already trimmed return no change',()=>{
  for(const m of [0,2,4]){
    assert.equal(trimmedCrop({left:m,right:100-m,top:m,bottom:100-m},full,asset),null);
  }
});
test('the minimum visible fraction stays archive-safe on tiny ink near every edge',()=>{
  for(const x of [0,12,230,276,777,995,1000]){
    const a={width:1001,height:1001},r={left:0,top:0,...a};
    const crop=trimmedCrop({left:x,top:x,right:x+1,bottom:x+1},r,a);
    assert(crop.left+crop.right<=.900000001&&crop.top+crop.bottom<=.900000001);
    assert(Math.round(crop.left*a.width)<=Math.max(x-4,0));
    assert(Math.round(crop.right*a.width)<=Math.max(996-x,0));
  }
});
test('a prior subpixel manual crop is retained on untouched axes',()=>{
  const prior={left:.9,right:0,top:.05,bottom:0};
  const a={width:15,height:100},r={left:14,top:5,width:1,height:95};
  const b={left:14,top:11,right:15,bottom:84};
  assert.deepEqual(structuredClone(trimmedCrop(b,r,a,prior)),{left:.9,right:0,top:.07,bottom:.12});
});
