'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({crypto,structuredClone});
for(const name of ['schema','sync','layouts','bento','layout-candidates','clipboard-parser','equation-numbers']){
  vm.runInContext(fs.readFileSync('src/core/'+name+'.js','utf8'),context,{filename:name});
}
const [B,L,E,rich]=vm.runInContext('[Bento,LayoutCandidates,EquationNumbers,rich]',context);
const clone=x=>JSON.parse(JSON.stringify(x));
const slide=layout=>{
  const s=B.createSlide(layout);
  B.flow(s);B.layout(s,{});
  return s;
};
test('candidates: rank distinct geometries without changing any live document field',()=>{
  for(const type of ['three-column-cards','four-grid','six-grid','two-figure-compare','wide-figure-two-notes','summary-split']){
    const s=slide(type),before=JSON.stringify(s);
    const options=L.generate(s,{},{});
    assert(options.length>=3&&options.length<=5,type);
    assert.equal(before,JSON.stringify(s));
    assert(options.every((a,i)=>!i||options[i-1].score<=a.score));
    assert.equal(new Set(options.map(o=>JSON.stringify(o.boxes))).size,options.length);
    for(const o of options){
      const t=structuredClone(s);t.bento=o.tree;
      B.refresh(t);B.revive(clone(B.compact(t)));
      assert.deepEqual(Object.keys(t.cards).sort(),Object.keys(s.cards).sort());
    }
  }
});
test('candidate scoring uses image aspect, rows and text density',()=>{
  const metrics=L.describe({blocks:[{type:'image',imageAssetId:'wide'},{type:'table',rows:[['A','B'],['a','b']]},
    {type:'text',doc:rich('abc')}]},{wide:{width:1000,height:250}});
  assert.equal(metrics.ratio,4);assert.equal(metrics.rows,2);assert.equal(metrics.chars,3);
  assert(L.cost(metrics,{w:500,h:200})<L.cost(metrics,{w:200,h:500}));
});
test('locking one card freezes only touching outer seams, preserving geometry during reflow',()=>{
  const s=slide('four-grid'),[a,b,c]=Object.values(s.cards);
  a.layoutLocked=true;
  const before={...a.rect};
  const gaps=B.layout(s,{}).filter(g=>!g.inner);
  assert.equal(gaps.length,1);
  B.resize(s,gaps[0],38);B.layout(s,{});
  assert.deepEqual({...a.rect},before);
  assert(!B.dock(s,b,a,'center'));
  assert(!B.splitBlock(s,a,a.blocks[0]));
  assert(!B.mergeCards(s,[a,b]));
  const options=L.generate(s,{},{});
  assert(options.length>=3);
  for(const o of options){
    const {x,y,w,h}=o.boxes.find(n=>n.id===a.id);
    assert.deepEqual({x,y,w,h},before);
  }
  const d=B.copy(c);
  assert(B.insert(s,d,c));B.layout(s,{});
  assert.deepEqual({...a.rect},before);
  assert(B.mergeCards(s,[c,d]));B.layout(s,{});
  assert.deepEqual({...a.rect},before);
});
test('merge and split preserve reading order, block identities and serialization',()=>{
  const s=slide('three-column-cards'),[a,b]=Object.values(s.cards);
  const ids=[...a.blocks,...b.blocks].map(n=>n.id);
  assert.equal(B.mergeCards(s,[b,a]),a);
  assert.deepEqual([...a.blocks].map(n=>n.id),ids);
  const block=a.blocks[0],fresh=B.splitBlock(s,a,block);
  assert(fresh);
  assert.equal(fresh.blocks[0].id,block.id);
  assert(!a.blocks.some(n=>n.id===block.id));
  B.revive(clone(B.compact(s)));
});
test('display numbers and references follow page order, no mutation, ambiguity is explicit',()=>{
  const math=label=>({type:'math',numbered:true,displayMode:true,label,latex:'x'});
  const x=math('eq:x'),y=math('eq:y'),inline={...math('eq:z'),displayMode:false};
  const doc=(...runs)=>({blocks:[{runs}]});
  const first={elements:[{type:'card',blocks:[{id:'t',doc:doc(x,inline)}]}]};
  const second={elements:[],freeElements:[{table:{type:'table',id:'a',rows:[[doc(y)]]}}]};
  const before=JSON.stringify([first,second]);
  assert.equal(E.index([first,second]).byRun.get(x),1);
  const index=E.index([second,first]);
  assert.equal(index.byRun.get(x),2);assert.equal(index.labels.get('eq:y'),1);
  assert.equal(index.byRun.get(inline),undefined);
  assert.equal(JSON.stringify([first,second]),before);
  assert.equal(E.index([first,first]).labels.get('eq:x'),null);
  const parts=E.segments([{type:'text',text:'见 \\ref{eq:y} 和 \\ref{eq:x}。',bold:true}]);
  assert.deepEqual([...parts].map(r=>r.ref||r.text),['见 ','eq:y',' 和 ','eq:x','。']);
  assert(parts.every(r=>r.bold));
});
test('tabular: booktabs, escaped &, hline, optional line spacing, formula cells',()=>{
  const text='\\begin{tabular}{l|cr}\n\\toprule 样本 & $x$ & 值\\\\ \\midrule\nA\\&B & $x^2$ & $1.2\\pm 0.3$ \\\\[1pt] \\hline\nC & E & 2 \\\\ \\bottomrule\\end{tabular}';
  const parsed=context.parseClipboard({text});
  assert.equal(parsed.kind,'table');assert.equal(parsed.tabular,true);
  assert.deepEqual([...parsed.aligns],['left','center','right']);
  assert.equal(parsed.rows.length,3);
  assert.equal(context.tabularRuns(parsed.rows[1][0])[0].text,'A&B');
  assert.deepEqual(clone(context.tabularRuns(parsed.rows[1][2])),[{type:'math',displayMode:false,latex:'1.2\\pm 0.3'}]);
  assert.equal(context.parseTabular('\\begin{tabular}{cc}x&$1\\end{tabular}'),undefined);
  assert.equal(context.parseTabular('\\begin{tabular}{cc}x&1\\\\y\\end{tabular}'),undefined);
});
