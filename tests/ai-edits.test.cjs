'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({crypto,structuredClone});
for(const name of ['core/schema','core/sync','core/bento','core/layouts','core/migrate','core/table-merge',
  'core/magnifier','core/ai-compiler','core/ai-guard','core/ai-edits','render/table','render/annotation','ui/colors','ui/templates','ui/presets']){
  vm.runInContext(fs.readFileSync('src/'+name+'.js','utf8'),ctx,{filename:name});
}
const {AIEdit:A,plain,Bento,env}=vm.runInContext('({AIEdit,plain,Bento,env:{makeTable,makeBlock,makePaper,presets}})',ctx);
function fixture(){
  const image={image:'synthetic.png',caption:'Plot'};
  const table={table:[['A','B'],['x','1.2']]};
  const rect={x:50,y:60,w:120,h:30};
  const doc=ctx.compileAI({slides:[
    {layout:'blank',notes:'speaker',cards:[image,table],freeElements:[{type:'free-text',rect,text:'Remark'},{type:'free-table',rect,...table}]},
    {layout:'blank',title:'Other'}
  ]},{...env,media:new Map([[image,{id:'test',src:'synthetic'}]])});
  const [s]=doc.slides,[a,b]=ctx.aiCards(s);
  s.slideKey='result';a.cardKey='plot';b.cardKey='table';
  return {doc,s,a,b,table:b.blocks.find(n=>n.type==='table'),img:a.blocks.find(n=>n.type==='image')};
}
test('optimistic revision, including empty stale revisions, returns a typed conflict',()=>{
  A.checkRevision(undefined,'abc');
  A.checkRevision('abc','abc');
  for(const expected of ['','old'])assert.throws(()=>A.checkRevision(expected,'abc'),{code:'CONFLICT_REVISION'});
});
test('permanent IDs win over stale positions after reorder; missing and ambiguous keys fail closed',()=>{
  const {doc,s,a,b}=fixture();
  doc.slides.reverse();
  const e={index:1,cardIndex:1,slideId:s.id,cardId:b.id};
  A.resolve(doc,e);assert.equal(e.index,2);assert.equal(e.cardIndex,2);
  const alias={cardId:'plot'};A.resolve(doc,alias);assert.equal(alias.index,2);assert.equal(alias.cardIndex,1);
  assert.throws(()=>A.resolve(doc,{index:2,slideId:'missing'}));
  assert.throws(()=>A.resolve(doc,{slideId:doc.slides[0].id,cardId:a.id}));
  b.cardKey=a.cardKey;
  assert.throws(()=>A.resolve(doc,{slideKey:'result',cardKey:'plot'}),/别名重复/);
});
test('text and formulas use exact block and free-element IDs without overwriting unrelated runs',()=>{
  const {doc,s,a}=fixture(),n=a.blocks.find(b=>b.type==='text');
  n.doc.fontSizePt=14;
  A.apply(doc,{action:'update_text',slideId:s.id,cardId:a.id,blockIndex:a.blocks.indexOf(n)+1,text:'**Fit** $x_i$'});
  assert.equal(n.doc.fontSizePt,14);assert.equal(n.doc.blocks[0].runs[0].bold,true);
  assert.equal(n.doc.blocks[0].runs.at(-1).latex,'x_i');
  const e={action:'update_text',slideId:s.id,elementId:s.freeElements[0].id,text:'Revised'};
  A.apply(doc,e);assert.equal(plain(s.freeElements[0].doc),'Revised');
  assert.throws(()=>A.apply(doc,{...e,cardId:a.id}));
  assert.throws(()=>A.apply(doc,{...e,elementId:'missing'}));
  assert.equal(plain(doc.slides[1].elements[0].doc),'Other');
});
test('cell edit preserves table identity and adjacent data; table revision handles resizing and styles',()=>{
  const {doc,table:t}=fixture(),id=t.id;
  const e={action:'set_cell',slideKey:'result',cardKey:'table',row:2,col:2,value:'$3.0$'};
  A.apply(doc,e);assert.equal(plain(t.rows[1][1]),'3.0');assert.equal(plain(t.rows[1][0]),'x');
  assert.throws(()=>A.apply(doc,{...e,row:0}));
  A.apply(doc,{...e,action:'update_table',table:[['a','b','c'],[2,3,5]],colAligns:['center','right','decimal'],highlightRows:[1],hasHeaderRow:false});
  assert.equal(t.id,id);assert.equal(t.hasHeaderRow,false);assert.equal(t.colWeights.length,3);
  assert.equal(t.highlightRows[0],1);assert.equal(t.colAligns[2],'decimal');assert.equal(plain(t.rows[1][2]),'5');
  A.apply(doc,{...e,action:'update_table',hasHeaderRow:true});assert.equal(t.hasHeaderRow,true);
});
test('free tables accept exact cell edits and reject edits under a merged cell',()=>{
  const {doc,s}=fixture(),n=s.freeElements[1];
  const e={action:'set_cell',slideId:s.id,elementId:n.id,row:1,col:2,value:0};
  A.apply(doc,e);assert.equal(plain(n.table.rows[0][1]),'0');
  n.table.merges=[{row:0,col:0,rowSpan:1,colSpan:2}];
  assert.throws(()=>A.apply(doc,e),/左上角/);
  A.apply(doc,{...e,action:'update_table',table:[['one']]});
  assert.equal(n.table.merges.length,0);
});
test('normalized rect, arrow, label and magnifier update by id and reject bounds violations',()=>{
  const {doc,s,img}=fixture(),box={x:.1,y:.1,w:.3,h:.2};
  const add=annotation=>A.apply(doc,{action:'add_annotation',slideId:s.id,elementId:img.id,annotation});
  add({type:'rect',...box});add({type:'arrow',x1:0,y1:0,x2:.3,y2:.4});
  add({type:'label',x:.8,y:.1,text:'a'});add({type:'label',id:img.annotations[2].id,text:'b'});
  assert.equal(img.annotations.length,3);assert.equal(img.annotations[2].text,'b');
  add({type:'magnifier',source:box,target:{...box,y:.6}});
  assert.equal(img.magnifiers[0].shape,'rect');
  assert.throws(()=>add({type:'rect',...box,w:2}));
  assert.equal(img.annotations.length,3);
});
test('set_layout updates split weights and resets autoLayout, swap preserves permanent IDs',()=>{
  const {doc,s,a,b}=fixture();
  A.apply(doc,{action:'set_layout',slideId:s.id,weights:[1,3]});
  assert.deepEqual([...s.bento.weights],[1,3]);
  A.apply(doc,{action:'set_layout',slideId:s.id,cardId:a.id,weights:[2,1]});
  assert.equal(a.contentTree.autoLayout,false);
  A.apply(doc,{action:'set_layout',slideId:s.id,autoLayout:true});assert.equal(a.contentTree.autoLayout,true);
  A.apply(doc,{action:'move_card',slideId:s.id,cardId:a.id,targetCardId:b.id});
  assert.equal(ctx.aiCards(s)[0].id,b.id);
  A.apply(doc,{action:'move_card',slideId:s.id,cardId:a.id,targetCardId:b.id,position:'top'});
  assert.equal(ctx.aiCards(s)[0].id,a.id);
  assert.throws(()=>A.apply(doc,{action:'set_layout',slideId:s.id,weights:[0,1]}));
});
test('switching templates and compact/revive retain card aliases and AI permissions',()=>{
  const {doc,s,a}=fixture();a.aiLock={lockAnnotations:true};
  A.apply(doc,{action:'set_layout',slideId:s.id,layout:'two-figure-compare'});
  assert.equal(s.sourceTemplate,'two-figure-compare');
  const page=Bento.revive(Bento.compact(structuredClone(s)));
  assert.equal(page.cards[a.id].cardKey,'plot');assert.equal(page.cards[a.id].aiLock.lockAnnotations,true);
});
test('theme tool applies surface, palette and font choices',()=>{
  const {doc}=fixture();
  A.apply(doc,{action:'change_theme',surfacePreset:'swiss-paper',presetId:'coast',typography:{latinFont:'mono'}});
  assert.equal(doc.theme.surface.presetId,'swiss-paper');assert.equal(doc.theme.palette[0],'#006EE6');
  assert.equal(doc.typography.cjkFont,'serif');assert.equal(doc.typography.latinFont,'mono');
  assert.throws(()=>A.apply(doc,{action:'change_theme',palette:['#abcdef']}));
});
test('full locks guard edits, removal, lock clearing, theme and replacement via same asset ID',()=>{
  const {doc,s,a}=fixture();a.aiLock={locked:true};
  for(const fn of [
    d=>d.slides.shift(),
    d=>delete d.slides[0].cards[a.id].aiLock,
    d=>d.assets.test.src='replaced',
    d=>d.theme.palette.reverse(),
    d=>A.apply(d,{action:'update_text',slideId:s.id,cardId:a.id,text:'changed'})
  ]){
    const copy=structuredClone(doc);fn(copy);
    assert.throws(()=>A.guard(doc,copy),{code:'AI_LOCKED'});
  }
  const copy=structuredClone(doc);
  A.apply(copy,{action:'set_cell',slideId:s.id,cardKey:'table',row:2,col:2,value:'9'});
  assert.throws(()=>A.guard(doc,copy),{code:'DATA_INTEGRITY_VIOLATION'});
  A.guard(doc,copy,true);
  s.aiLock={locked:true};copy.slides[0].aiLock={locked:true};
  assert.throws(()=>A.guard(doc,copy),{code:'AI_LOCKED'});
});
test('granular locks protect only their field, including page notes and table values',()=>{
  const {doc,s,a}=fixture();
  const patches={
    lockImage:d=>d.assets.test.src='other',
    lockText:d=>d.slides[0].notes='new',
    lockAnnotations:d=>A.apply(d,{action:'add_annotation',slideId:s.id,cardId:a.id,annotation:{type:'label',x:.5,y:.5,text:'A'}}),
    lockLayout:d=>A.apply(d,{action:'set_layout',slideId:s.id,weights:[3,1]})
  };
  for(const [flag,fn] of Object.entries(patches)){
    s.aiLock={[flag]:true};
    const copy=structuredClone(doc);fn(copy);
    assert.throws(()=>A.guard(doc,copy),{code:'AI_LOCKED'});
    const other=structuredClone(doc);
    A.apply(other,{action:'set_cell',slideId:s.id,cardKey:'table',row:1,col:1,value:'B'});
    if(flag==='lockText')assert.throws(()=>A.guard(doc,other),{code:'AI_LOCKED'});
    else A.guard(doc,other);
  }
});
