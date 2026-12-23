'use strict';
const {test}=require('node:test');
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const code=['schema','pptx-session'].map(name=>fs.readFileSync('src/core/'+name+'.js','utf8')).join('\n');
const {PptxSession:P,rich}=vm.runInNewContext(code+'\n;({PptxSession,rich})',{structuredClone,crypto});

test('PowerPoint opening accepts uppercase native files and directs old .ppt to conversion',()=>{
  assert.equal(P.warning('Trip.PpTx',256*1024*1024),'');
  assert.match(P.warning('Trip.PPT',56),/另存为 .pptx/);
  assert.match(P.warning('large.pptx',256*1024*1024+1),/256 MiB/);
});
test('PowerPoint mode changes retain page identity, updated notes and image pair assets',()=>{
  const n={id:'e',type:'free-image',imageAssetId:'a',compareAssetId:'b',rect:{x:4,y:5,w:250,h:180}};
  const page={id:'original',elements:[],freeElements:[n],notes:'first',slideKey:'key',isBackup:true};
  const cache=P.snapshot(page,{a:{},b:{},unused:{}});
  assert.deepEqual(Object.keys(cache.assets),['a','b']);
  n.rect.x=45;
  const next=P.restore({...page,notes:'edit'},'native',cache);
  assert.equal(next.notes,'edit');assert.equal(next.id,'original');assert.equal(next.pptxMode,'native');
  assert.equal(next.freeElements[0].rect.x,4);assert.equal(next.isBackup,true);
  next.freeElements[0].rect.x=60;assert.equal(cache.slides[0].freeElements[0].rect.x,4);
});
test('First Bento layout uses current picture, edited title rich text and table data',()=>{
  const page={freeElements:[{id:'caption',type:'free-text',doc:rich('changed')},
    {id:'table',type:'free-table',table:{rows:[[rich('12 ± 1.2 ms')]]}},
    {type:'free-image',imageAssetId:'replacement'}]};
  const parts=P.nativeItems(page,{originals:new Map([['caption',{isTitle:true}]])});
  assert(parts[0].isTitle);assert.equal(parts[0].rich.blocks[0].runs[0].text,'changed');
  assert.equal(parts[1].table[0][0],'12 ± 1.2 ms');assert.equal(parts[2].image,'replacement');
});
