'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {AIGuard:g,checkScientificDataIntegrity:check}=require('../src/core/ai-guard.js');
const {options}=require('../electron/cli-input.js');
const {branchFor}=require('../electron/watch-deck.js');
const rich=(...parts)=>({blocks:[{runs:parts.map(x=>typeof x==='string'?{type:'text',text:x}:x)}]});
const page=(text='73.6 ± 1.2 ps')=>({id:'s',elements:[{type:'text',id:'title',doc:rich(text)}]});
test('scientific guard groups ±, SI prefixes, powers, ranges and percentages without rounding',()=>{
  assert.deepEqual(g.tokens('73.6 ± 1.2 ps，1.60×10^5，96.92%，5°–30°，−2.2e-6 m/s²'),
    ['73.6±1.2ps','1.60×10^5','96.92%','5°','30°','-2.2e-6m/s²']);
  for(const next of ['73.6 ± 1.2 ns','73.6 ± 1.1 ps','73.6 + 1.2 ps','76.3 ± 1.2 ps','73.6 ± 1.20 ps','','73.6 ± 1.2 ps，1 V']){
    const result=check(page(),page(next));
    assert.equal(result.ok,false,next);
    assert.equal(result.code,'DATA_INTEGRITY_VIOLATION');
    assert.deepEqual(result.violations[0].before,['73.6±1.2ps']);
  }
  assert.equal(check(page(),page('读数为 73.6±1.2ps。')).ok,true);
  assert.equal(check({notes:'t (ps)'},{notes:'t (ns)'}).ok,false);
  assert.equal(check({title:'1.60×10^5'},{title:'1.60×10^6'}).ok,false);
});
test('format-only changes and benign layout edits pass; formula changes and split-run unit edits fail',()=>{
  const draft=page();
  draft.elements[0].doc=rich('73.6 ± ','1.2',' ps');
  draft.elements[0].rect={x:123};
  assert.equal(check(page(),draft).ok,true);
  draft.elements[0].doc.blocks[0].runs[2].text=' ns';
  assert.equal(check(page(),draft).ok,false);
  const a=page({type:'math',latex:'x+y'}),b=page({type:'math',latex:'x-y'});
  assert.equal(check(a,b).ok,false);
  assert.equal(check(a,b,{protectFormulas:false}).ok,true);
  assert.equal(check({notes:'$x$'},{notes:'$y$'}).ok,false);
  assert.equal(check(page('说明'),page('导语'),{allowProseEdits:false}).ok,false);
  assert.equal(check(page(),page('数据'),{protectNumbersAndUnits:false}).ok,true);
  assert.equal(check({...page(),sourceTemplate:'a'},{...page(),sourceTemplate:'b'},{allowLayoutChanges:false}).ok,false);
});
test('preserves cell, card, and slide identity even when totals match',()=>{
  const rows=[[rich('1'),rich('2')]],table={id:'t',type:'table',rows};
  for(const s of [
    {freeElements:[{type:'free-table',table}]},
    {elements:[{type:'card',blocks:[table]}]}
  ]){
    const old=structuredClone(s);
    rows[0].reverse();
    assert.equal(check(old,s).violations.length,2);
  }
  const source={slides:[{id:'intro'},page()]};
  const changed={slides:[{id:'intro'},page('0 ns')]};
  assert.throws(()=>g.enforce(source,changed),e=>e.code==='DATA_INTEGRITY_VIOLATION'&&e.violations[0].slideIndex===2);
  g.enforce(source,changed,true);
  assert.equal(g.compare(source,{slides:source.slides.toReversed()}).length,0);
  assert.equal(g.compare(source,{slides:[{id:'intro'}]})[0].slideIndex,2);
  assert.equal(g.compare({slides:[]},source)[0].slideIndex,2);
});
test('image protection includes comparison images, hidden elements and replacement bytes under unchanged IDs',()=>{
  const doc={slides:[{id:'s',stash:[{type:'image',id:'img',imageAssetId:'before',compareAssetId:'after'}]}],
    assets:{before:{src:'a'},after:{src:'b'}}};
  for(const id of ['before','after']){
    const other=structuredClone(doc);
    other.assets[id].src='changed';
    g.enforce(doc,other);
    doc.aiGuard=other.aiGuard={protectImages:true};
    assert.throws(()=>g.enforce(doc,other),{code:'DATA_INTEGRITY_VIOLATION'});
    delete doc.aiGuard;
  }
  assert.equal(check({freeElements:[{imageAssetId:'a'}]},{freeElements:[{imageAssetId:'b'}]},{protectImages:true}).ok,false);
});
test('sandbox branch is stable per local source generation and variant flags are scoped to exports',()=>{
  assert.equal(branchFor('study.noteslide','version'),branchFor('./study.noteslide','version'));
  assert.notEqual(branchFor('study.noteslide','version'),branchFor('study.noteslide','other'));
  assert.notEqual(branchFor('study.noteslide','version'),branchFor('draft.noteslide','version'));
  const flags=options('patch',['--sandbox','--allow-data-change','--slide','1','--set-notes','text']);
  assert.equal(flags['--sandbox'],true);assert.equal(flags['--allow-data-change'],true);
  assert.equal(options('render',['--variant','短版','--pdf','study.pdf'])['--variant'],'短版');
  assert.throws(()=>options('patch',['--variant','短版']));
  assert.throws(()=>options('render',['--allow-data-change']));
});

test('binding keys enjoy numeric protection across body and table runs',()=>{
  assert.equal(check(page('{{before}}'),page('{{after}}')).ok,false);
  const table=k=>({id:'s',elements:[{type:'table',id:'grid',rows:[[rich('{{',k,'}}')]]}]});
  assert.equal(check(table('before'),table('after')).ok,false);
  assert.equal(check(page('{{before}}'),page('Measured {{before}}')).ok,true);
});
test('scientific quantities retain SI prefixes, energy, chemistry, biology and novel suffixes',()=>{
  for(const prefix of ['q','r','y','z','a','f','p','n','µ','μ','u','m','c','d','da','h','k','M','G','T','P','E','Z','Y','R','Q']){
    const q='5 '+prefix+'M';
    assert.equal(check(page(q),page('5 M')).ok,false,q);
    assert.equal(check(page('dose ('+prefix+'M)'),page('dose (M)')).ok,false,q);
  }
  for(const [left,right] of [['5 mM','5 µM'],['4 kWh','4 MWh'],['3.5 kΩ','3.5 MΩ'],
    ['4.3 ± 0.1 mmol/L','4.3 ± 0.1 µmol/L'],['1.2e-4 CFU/mL','1.2e-4 PFU/mL'],
    ['2 kDa','2 Da'],['3 nkat','3 µkat'],['4 MWh','4 MW'],['2.0 mAh','2.0 Ah'],
    ['7.1 μg·mL⁻¹','7.1 ng·mL⁻¹'],['5 毫摩尔/升','5 微摩尔/升'],
    ['12 Qzx/arb','12 Qzx/other'],['10foo','10FOO'],['3 a.u.','3 m.u.'],['7 XY','7'],['5 毫安','5 微安'],['5 % w/v','5 % v/v'],['5 % (w/v)','5 % (v/v)'],
    ['5 mg/(kg·day)','5 mg/(kg·week)'],['2 мкм','2 мм'],['2 ㎏','2 ㎎'],['5 XY1A','5 XY1B'],
    ['2.0 Å','2.0 nm'],['0.18 Gy','0.18 Sv'],['5 unitsX','5 unitsY']]){
    assert.equal(check(page(left),page(right)).code,'DATA_INTEGRITY_VIOLATION',left+' → '+right);
  }
  assert.equal(check(page('今天的安全焦点'),page('研究重点')).ok,true);
  assert.equal(check(page('5 μM'),page('5µM')).ok,true);
  assert.equal(check(page('浓度为 5 mM'),page('5mM。')).ok,true);
  assert.equal(check(page('4 kWh'),page('4 MWh'),{protectNumbersAndUnits:false}).ok,true);
  const old=page();
  old.elements[0].doc=rich('4 k','Wh');
  assert.equal(check(old,page('4 MWh')).ok,false);
});