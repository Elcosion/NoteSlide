'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {parseMarkdown:parse}=require('../src/core/md-deck-parser.js');
const ctx=vm.createContext({crypto,structuredClone});
for(const id of ['core/table-merge','core/schema','core/sync','core/bento','core/layouts','core/migrate','core/ai-compiler','core/md-deck-exporter','render/table','ui/presets','ui/colors']){
  vm.runInContext(fs.readFileSync('src/'+id+'.js','utf8'),ctx,{filename:id});
}
const env=vm.runInContext('({makeTable,makeBlock,makePaper,presets,plain,Bento,rich,MarkdownExport})',ctx);
function build(input){
  const media=new Map();
  for(const s of input.slides)for(const c of [...(s.cards||[]),...(s.freeElements||[]),...(s.cards||[]).flatMap(c=>c.extraBlocks||[])]){
    if(c.image)media.set(c,{id:'synthetic',mimeType:'image/png',src:'data:image/png;base64,AA=='});
  }
  return ctx.compileAI(input,{...env,media});
}
const exportMD=doc=>env.MarkdownExport.files(doc,'images');
const clean=x=>JSON.parse(JSON.stringify(x));
test('Markdown round trip preserves authoring semantics, formulas, banner ID, locks and stable Bento references',()=>{
  const input=parse([
    '---',"title: 'Lab #12'","meetingAndDate: 'Week 5'",'surface: dark-keynote','theme: aurora','defaultRevealEnabled: true','---',
    'layout: blank','id: results','slideKey: headline','aiLock: {"lockImage":true}',"title: 'Peaks'","subtitle: 'Phase II'",
    'backup: true','reveal: false','notes: |-','  test','  ---','  more','citation: $x_i$',
    '### Signal {id=figure cardKey=plot tinted step=2 align=middle}','<!-- ns {"aiLock":{"lockLayout":true}} -->','![Trace](trace.png)',
    '### Model {id=model}','- **Fit** $x^2$','$$\\frac{1}{2}$$',
    '### Counts {id=table align=top}','| Label | N |','| :--- | ---: |','| A\\|B | $|n|$ | {highlight}','> Summary | $x \\leq 10$'
  ].join('\n'));
  const base=build(input),before=clean(base),{markdown,assets}=exportMD(base);
  assert.deepEqual(clean(base),before);
  assert.match(markdown,/!\[Trace\]\(images\/figure-synthetic\.png\)/);
  assert.deepEqual(clean(assets),[{name:'figure-synthetic.png',base64:'AA=='}]);
  assert.match(markdown,/\$\$\\frac\{1\}\{2\}\$\$/);
  assert.match(markdown,/\| \{highlight\}/);
  const parsed=parse(markdown);
  const rebuilt=build(parsed),page=rebuilt.slides[0];
  assert.deepEqual(clean(page.aiLock),{lockImage:true});
  assert.deepEqual(clean(page.cards.figure.aiLock),{lockLayout:true});
  assert.equal(page.slideKey,'headline');assert.equal(page.cards.figure.cardKey,'plot');
  assert.equal(page.cards.figure.tinted,true);assert.equal(page.cards.figure.revealStep,2);
  assert.equal(page.isBackup,true);assert.equal(page.revealEnabled,false);
  assert.equal(page.notes,'test\n---\nmore');
  assert.equal(page.id,'results');assert.equal(page.citation.blocks[0].runs[0].latex,'x_i');
  assert.equal(rebuilt.defaultRevealEnabled,true);
  assert.equal(rebuilt.theme.surface.presetId,'dark-keynote');
  assert.equal(rebuilt.theme.presetId,'aurora');
  const body=page.cards.model.blocks.find(b=>b.kind==='body').doc;
  assert.equal(body.blocks[0].listType,'bullet');assert.equal(body.blocks[0].runs[0].bold,true);
  assert.equal(body.blocks[1].runs[0].displayMode,true);
  const table=page.cards.table.blocks.find(b=>b.type==='table');
  assert.deepEqual(clean(table.highlightRows),[1]);assert.deepEqual(clean(table.colAligns),['left','right']);
  assert.equal(env.plain(table.rows[1][0]),'A|B');
  assert.equal(env.plain(table.rows[1][1]),'|n|');
  const compact=env.Bento.compact(structuredClone(page));
  assert.deepEqual(Object.keys(env.Bento.revive(compact).cards),Object.keys(base.slides[0].cards));
});
test('Markdown round trip keeps duplicate image references deduplicated, decimals, free elements and literal GUI text',()=>{
  const base=build({slides:[{layout:'blank',slideId:'demo',cards:[
    {cardId:'t',body:'test',table:[['x','y'],['42','12.00']],colAligns:['left','decimal']},
    {cardId:'p',image:'a.png',extraBlocks:[{image:'a.png'}]}],
    freeElements:[{elementId:'free',type:'free-text',rect:{x:50,y:56,w:60,h:84},text:'offset'}]}]});
  const literal=['# Header','---','> a | b','Paragraph','1. Hello','$1 and $2','**literal**','![alt](p.png)','|top|'].join('\n');
  base.slides[0].cards.t.blocks.find(b=>b.kind==='body').doc={blocks:literal.split('\n').map(line=>env.rich(line).blocks[0])};
  const data=exportMD(base);
  assert.equal(data.assets.length,1);
  const page=build(parse(data.markdown)).slides[0];
  assert.equal(page.freeElements[0].id,'free');
  assert.equal(page.id,'demo');
  assert.deepEqual(clean(page.cards.t.blocks.find(b=>b.type==='table').colAligns),['left','decimal']);
  assert.equal(env.plain(page.cards.t.blocks.find(b=>b.kind==='body').doc),literal);
  assert.equal(page.cards.p.blocks.filter(b=>b.type==='image').length,2);
});
test('Markdown handles all layout names, ID validation and unchanged global configuration',()=>{
  for(const layout of require('../ai/schema/ai-deck.schema.json').$defs.slide.properties.layout.enum){
    const doc=build({slides:[{layout,title:'Run 1'}]});
    const page=build(parse(exportMD(doc).markdown)).slides[0];
    assert.equal(page.sourceTemplate,layout);assert.equal(page.id,doc.slides[0].id);
    assert.deepEqual(Object.keys(page.cards),Object.keys(doc.slides[0].cards));
  }
  assert.throws(()=>build(parse('id: __proto__')),/ID/);
  assert.throws(()=>build(parse('id: sample\n### {id=sample}')),/ID/);
  assert.throws(()=>build(parse('aiLock: {"locked":123}')),/编辑锁/);
  assert.throws(()=>parse('### X\n<!-- ns {"__proto__":123} -->'),/附加属性/);
});
