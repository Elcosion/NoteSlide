'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({crypto,structuredClone});
for(const id of ['core/schema','core/sync','core/bento','core/layouts','core/migrate','core/ai-compiler','render/table','ui/presets','ui/colors']){
  const script=fs.readFileSync('src/'+id+'.js','utf8');
  vm.runInContext(script,ctx,{filename:id});
}
const plain=vm.runInContext('plain',ctx);
const deps=vm.runInContext('({makeTable,makeBlock,makePaper,presets})',ctx);
const compile=(slides,extra={},env={})=>ctx.compileAI({slides,...extra},{...deps,media:new Map(),...env});
const schema=require('../ai/schema/ai-deck.schema.json');
for(const layout of schema.$defs.slide.properties.layout.enum)test('AI layout '+layout,()=>{
  const {slides}=compile([{layout,title:'Title',subtitle:'Lead'}]);
  assert.equal(slides[0].sourceTemplate,layout);
  assert(slides[0].elements.some(n=>n.doc&&plain(n.doc)==='Title'));
});
test('rich text preserves Unicode, bullet, emphasis, numbered list and both math modes',()=>{
  const {blocks}=ctx.aiRich('- **粒子** $x_i$\n1. $$E=mc^2$$');
  assert.equal(blocks[0].listType,'bullet');assert(blocks[0].runs[0].bold);
  assert.equal(blocks[0].runs.at(-1).displayMode,false);
  assert.equal(blocks[1].listType,'number');assert(blocks[1].runs[0].displayMode);
});
test('template inheritance and explicit overrides leave source unchanged',()=>{
  const template={typography:{latinFont:'mono',cjkFont:'serif'},theme:{palette:Array(6).fill('#000000')},
    logo:{enabled:true,assetId:'logo'},assets:{logo:{id:'logo'}},progressBar:{enabled:true,slot:2},footer:{text:'Lab'}};
  const snapshot=structuredClone(template);
  const doc=compile([{layout:'blank',isBackup:true}],{typography:{cjkFont:'sans'},theme:{presetId:'bright'}},{template});
  assert.equal(doc.footer.text,'Lab');assert.equal(doc.assets.logo.id,'logo');assert.equal(doc.progressBar.slot,2);
  assert.equal(doc.typography.latinFont,'mono');assert.equal(doc.typography.cjkFont,'sans');
  assert.equal(doc.theme.palette[0],'#007AFF');assert(doc.slides[0].isBackup);assert.deepEqual(template,snapshot);
});
test('scientific table, SVG, original annotations and reveal groups',()=>{
  const data=require('../ai/examples/demo_ai_deck.json');
  const media=new Map(data.slides[1].cards.map((c,i)=>[c,{id:'id'+i,trim:{left:.1}}]));
  const doc=ctx.compileAI(data,{...deps,media});
  const [a,b]=ctx.aiCards(doc.slides[1]);
  assert.equal(a.revealStep,1);assert.equal(b.revealStep,2);
  assert.equal(doc.slides[1].elements.find(n=>n.variant==='banner').revealStep,3);
  const image=a.blocks.find(n=>n.type==='image');
  assert.equal(image.imageCrop.left,.1);assert.equal(image.annotations[1].type,'label');
  assert.equal(ctx.aiCards(doc.slides[2])[0].blocks.find(n=>n.type==='table').rows[1][3].blocks[0].runs[0].type,'math');
});
test('reject invalid layouts, malformed tables, missing assets and steps',()=>{
  assert.throws(()=>compile([]));
  assert.throws(()=>compile([{layout:'__proto__'}]));
  for(const card of [{image:'bad'},{table:[['1'],['2','3']]},{step:-2}]){
    assert.throws(()=>compile([{layout:'single-figure-conclusion',cards:[card]}]));
  }
});
test('no reveal data until enabled, explicit 0 stays visible',()=>{
  const list=compile([{layout:'blank',cards:[{title:'a',body:'A'},{title:'b',body:'B',step:0}]}]).slides[0];
  const [a,b]=ctx.aiCards(list);assert.equal(a.revealStep,undefined);assert.equal(b.revealStep,0);
});
