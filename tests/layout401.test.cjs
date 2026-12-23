'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({TextDecoder,crypto,structuredClone});
for(const name of ['schema','sync','layouts','bento','table-layout','pptx-importer'])
  vm.runInContext(fs.readFileSync('src/core/'+name+'.js','utf8'),ctx,{filename:name});
const {Bento:B,TableLayout:T,PptxImporter:P,rich}=vm.runInContext('({Bento,TableLayout,PptxImporter,rich})',ctx);
test('CJK, header and first 30 P90 determine bounded normalized widths',()=>{
  const rows=[['甲乙','test','X','长说明与记录'],...Array.from({length:31},(_,i)=>['1','2',i===30||i<3?'x'.repeat(100):'1','abc'])];
  const w=T.widths(rows);
  assert(Math.abs(w.reduce((a,b)=>a+b)-1)<1e-10);
  assert(w.every(v=>v>=.08&&v<=.45));
  assert(Math.abs(w[0]/w[1]-.9)<1e-10);
  assert(w[2]<w[0]&&w[3]===.45);
  assert(T.widths([['a','very long']]).every(v=>Math.abs(v-.5)<1e-10));
});
test('long table compacts, fits heights and preserves row overrides through edits',()=>{
  const n={hasHeaderRow:true,rows:Array.from({length:16},()=>[rich('3')]),rect:{h:380},rowHeightsPt:{0:32,1:25}};
  T.fit(n);
  assert(n.compact);
  const m=T.metrics(n);
  assert.equal(m.heights[0],32);assert.equal(m.heights[1],25);
  assert(Math.abs(m.total-380)<1e-8);
  assert(m.size>=10&&m.size<=13.5);
  T.shift(n,1,1);assert.equal(n.rowHeightsPt[2],25);
  T.shift(n,2,-1);assert.deepEqual({...n.rowHeightsPt},{0:32});
  T.fit(n,true);assert.equal(n.rowHeightsPt,undefined);
});
test('same-location 40% footer threshold, page number sequence and explicit placeholders',()=>{
  const text=(value,x,y,ph)=>({rect:{x,y},defaultFontSizePt:11,rich:rich(value),ph});
  const pages=Array.from({length:5},(_,i)=>({flags:{},elements:[
    text('body',25,210),text('run',25,i<2?502:420),text(String(i+1)+'/5',900,509),
    text('2026/11/0'+(i+1),50,12),text('once',i*75,503)
  ]}));
  pages[0].elements.push(text('explicit',32,320,'ftr'),text('2026/12/24',10,240,'dt'),text('31',22,130,'sldNum'));
  const result=P.extractFooter(pages);
  assert.equal(result.count,15);assert.equal(result.numbered,true);
  assert.match(result.text,/explicit/);assert.match(result.text,/run/);assert.match(result.text,/2026\/12\/24/);
  assert(!result.text.includes('once'));assert(pages.every(p=>p.elements.length>=2));
});
test('spacing inherits the project unless a slide requests a tighter grid',()=>{
  const s=B.createSlide('six-grid'),theme={density:'spacious',hideAllAccents:true};
  B.flow(s);B.layout(s,theme);
  assert.equal(B.bounds(s,theme).x,44);
  s.density='compact';B.layout(s,theme);
  const [a,b]=Object.values(s.cards).sort((a,b)=>a.rect.y-b.rect.y||a.rect.x-b.rect.x);
  assert.equal(a.rect.x,20);assert(Math.abs(b.rect.x-a.rect.x-a.rect.w-8)<.01);
  assert.equal(B.contentPadding(a,s,theme)[0],9);
  assert(!a.blocks.some(b=>b.kind==='title'));
  s.density='inherit';assert.equal(B.bounds(s,theme).x,44);
});
test('overflow aggregation counts repeated cells without repeating the text',()=>{
  assert.equal(T.summary([...Array(32).fill('单元格内容过紧'),'行高超限']),'32 处单元格内容过紧 · 行高超限');
});
