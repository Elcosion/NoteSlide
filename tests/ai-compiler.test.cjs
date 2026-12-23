'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({crypto,structuredClone});
for(const id of ['core/table-merge','core/schema','core/sync','core/bento','core/layouts','core/migrate','core/ai-compiler','render/table','ui/presets','ui/colors']){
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

test('3.2 uses explicit surfaces and honors overrides without changing a template',()=>{
  for(const [id,bg,radius,font] of [['apple-light','#FFFFFF',17,'sans'],['dark-keynote','#111113',16,'sans'],['swiss-paper','#FAF9F6',6,'serif']]){
    const input=[{layout:'blank'}];
    const template=compile(input,{theme:{surfacePreset:id},transition:'push'});
    assert.equal(template.theme.surface.canvasBg,bg);
    assert.equal(template.theme.surface.cardRadiusPt,radius);
    assert.equal(template.typography.latinFont,font);
    const next=compile(input,{}, {template});
    assert.equal(next.transition,'push');assert.equal(next.theme.surface.presetId,id);
    const explicit=compile(input,{theme:{surfacePreset:'swiss-paper'},transition:'none'},{template});
    assert.equal(explicit.transition,'none');assert.equal(explicit.typography.cjkFont,'serif');
    assert.equal(template.theme.surface.presetId,id);
  }
});
test('3.2 table rows, vertical alignment, tint and citation survive v4 compilation',()=>{
  const input=require('../ai/examples/spectrum.json');
  const [p]=compile([input.slides[0]]).slides;
  const [left,right]=ctx.aiCards(p);
  const table=left.blocks.find(b=>b.type==='table');
  assert.equal(table.verticalAlign,'auto');
  assert.deepEqual([...table.highlightRows],[2]);
  assert(right.tinted);
  assert.equal(p.citation.blocks[0].runs[0].sup,true);
  assert.equal(p.citation.blocks[0].runs[2].italic,true);
  assert.equal(Math.max(...Object.values(p.cards).map(c=>c.rect.y+c.rect.h)),476);
  p.citation=ctx.aiRich('  ');
  vm.runInContext('Bento',ctx).layout(p);
  assert.equal(Math.max(...Object.values(p.cards).map(c=>c.rect.y+c.rect.h)),492);
});
test('3.2 rejects unknown surfaces, unsupported transitions, invalid row indices and alignment',()=>{
  const card=props=>[{layout:'single-figure-conclusion',cards:[{table:[['A'],['B']],...props}]}];
  for(const highlightRows of [[-1],[2],[1.1],'1'])assert.throws(()=>compile(card({highlightRows})),/高亮/);
  assert.throws(()=>compile(card({verticalAlign:'sideways'})),/垂直/);
  assert.throws(()=>compile(card({}),{transition:'zoom'}),/动效/);
  assert.throws(()=>compile(card({}),{theme:{surfacePreset:'unregistered'}}),/母版/);
});
test('3.2 night rendering lightens black and preserves bright ink',()=>{
  assert.equal(ctx.nightInk('#000000'),'#b8b8b8');
  assert.equal(ctx.nightInk('#FFFFFF'),'#FFFFFF');
  assert.equal(ctx.blendHex('#ffffff','#000000',.05),'#f2f2f2');
});

test('v3.3 mixed free layers and table merges survive compilation, bounds and overlap are validated',()=>{
  const rect={x:20,y:30,w:260,h:120};
  const merge={row:0,col:0,rowSpan:1,colSpan:2};
  const grid={table:[['A','B'],['C','D']],merges:[merge],colAligns:['left','right'],colWeights:[2,1]};
  const image={type:'free-image',svg:'<svg/>',rect,shadow:true,zIndex:2};
  const source={layout:'blank',cards:[grid],freeElements:[{type:'free-text',rect,text:'**OK** $x$'},image,{type:'free-table',rect,...grid}]};
  const doc=compile([source],{},{media:new Map([[image,{id:'media'}]])});
  const slide=doc.slides[0],[text,pic,table]=slide.freeElements;
  assert.equal(doc.theme.hideAllAccents,true);
  assert.equal(text.doc.blocks[0].runs.at(-1).type,'math');assert.equal(pic.imageAssetId,'media');
  assert.equal(table.table.hasHeaderRow,true);assert.equal(table.table.colAligns[1],'right');
  assert.equal(table.table.merges[0].colSpan,2);assert.notEqual(table.id,table.table.id);
  assert.equal(slide.elements.find(c=>c.type==='card').blocks.find(b=>b.type==='table').merges[0].colSpan,2);
  assert.throws(()=>compile([{layout:'blank',freeElements:[{type:'free-text',rect:{...rect,x:890}}]}]),/画布/);
  assert.throws(()=>compile([{layout:'blank',cards:[{...grid,merges:[merge,merge]}]}]),/重叠/);
});
test('minimal paper is body-only and insertion presets have no forced step or image/table title',()=>{
  for(let i=0;i<=10;i++){
    const paper=deps.makePaper(i,true);
    assert(!paper.blocks.some(n=>n.kind==='step'));
    if([2,3,5,9,10].includes(i))assert(!paper.blocks.some(n=>n.kind==='title'));
    if(i===9){assert.equal(paper.blocks.length,1);assert.equal(paper.blocks[0].kind,'body');assert.equal(paper.accent.visible,false)}
  }
});
