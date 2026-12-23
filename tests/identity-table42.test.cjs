'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {Identity,TableStyle,Privacy}=vm.runInNewContext(['schema','privacy','table-layout','table-style','identity']
  .map(name=>fs.readFileSync('src/core/'+name+'.js','utf8')).join('\n')+'\n;({Identity,TableStyle,Privacy})',{structuredClone});
test('identity palette skips transparent, black and white pixels and retains sampled hue',()=>{
  assert.equal(Identity.palette([0,0,0,255,255,255,255,255,88,44,22,16]),null);
  const palette=Identity.palette([0,0,0,255,19,90,155,255,19,91,155,255,255,255,255,255]);
  assert.equal(palette[0],'#135B9B');
  assert.equal(new Set(palette).size,6);
  assert(palette.every(x=>/^#[A-F0-9]{6}$/.test(x)));
});
test('both co-brand layouts stay inside the header and joint places a divider between the logos',()=>{
  const r={x:812,y:18,w:108,h:34};
  const pair=Identity.pair(r,'joint');
  assert(pair.primary.x>pair.divider.x&&pair.secondary.x+pair.secondary.w<pair.divider.x);
  assert.equal(pair.primary.x,r.x);
  const split=Identity.pair(r,'split');
  assert.equal(split.secondary.x,40);
  const header=Identity.header({x:40,y:24,w:880,h:30},split);
  assert.equal(header.x,160);assert.equal(header.x+header.w,800);
});
test('public audit identifies and drops both logos, badge, watermark and bar without mutating source',()=>{
  const src={identity:{secondaryAssetId:'second',badge:'Synthetic Lab',watermark:'all',bar:true},
    logo:{enabled:true,assetId:'first',showOnContent:true},slides:[{elements:[]}],meta:{},assets:{}};
  const doc=Privacy.prepare(src,{...Privacy.defaults,identity:true});
  assert.equal(Privacy.audit(src).identity,5);assert.equal(Privacy.audit(doc).identity,0);
  assert(!doc.identity&&!doc.logo);assert.equal(src.identity.secondaryAssetId,'second');
  const hidden=Privacy.prepare({...src,slides:[{hideLogo:true}]},{...Privacy.defaults,identity:false});
  assert(!hidden.identity.secondaryAssetId&&!hidden.identity.badge);
});
test('transpose moves merged regions and selected colors, and can transpose back without data loss',()=>{
  const t={rows:Array.from({length:3},()=>Array.from({length:2},()=>({blocks:[{runs:[]}]}))),
    highlightRows:[2],merges:[{row:0,col:1,rowSpan:2,colSpan:1}],rowHeightsPt:{2:28}};
  TableStyle.recolor(t,{row:0,col:1,rowSpan:2,colSpan:1},'cellFill','#123456');
  TableStyle.transpose(t);
  assert.equal(t.rows.length,2);assert.equal(t.rows[1][1].cellFill,'#123456');assert(!t.rows[1][2].cellFill);
  assert.equal(t.merges[0].colSpan,2);assert.deepEqual(t.highlightCols,[2]);assert(!t.rowHeightsPt);
  TableStyle.transpose(t);
  assert.equal(t.rows.length,3);assert.equal(t.merges[0].rowSpan,2);assert.deepEqual(t.highlightRows,[2]);
  assert(TableStyle.stripes({}));assert(!TableStyle.stripes({tableStyle:'three-line'}));
});
