'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {paths}=require('../electron/clipboard.js');
const context=vm.createContext({crypto,structuredClone});
for(const file of ['schema','sync','bento','layouts','migrate','clipboard-parser','commands']){
  const path='src/core/'+file+'.js';
  const code=fs.readFileSync(path,'utf8');
  assert.doesNotMatch(code,/\b(document|window|HTMLElement|navigator)\s*[.(]/);
  vm.runInContext(code,context,{filename:require('node:url').pathToFileURL(require('node:path').resolve(path)).href});
}
const read=s=>vm.runInContext(s,context);
const parse=input=>structuredClone(context.parseClipboard(typeof input==='string'?{text:input}:input));
const B=read('Bento');
for(const [name,input,expected] of [
  ['files win',{text:'a\tb\n1\t2',files:[{}]},'images'],
  ['svg','<svg viewBox="0 0 20 20"></svg>','svg'],
  ['empty','  ','empty'],['CSV','A,B\r\n1,2\r\n','table'],['TSV','A\tB\n3\t4','table'],
  ['single row','one\ttwo','text'],['ragged','x,y\nz','text'],['unclosed quote','a,b\nx,"oops','text'],
  ['pipe','| a | b |\n| c | d |','table'],['or','x | y','text'],
  ['dollar text','Costs $4 and $5','text'],['price','$123.45','text'],['mixed','结果 $x$ 已收敛','text'],
  ['bullet','- a\n- b','list'],['ordered','1. x\n2. y','list'],['dot','• x\n• y','list'],
  ['math','\\frac{a}{b}','math'],['math partial','\\partial x','math'],['currency','Total $12.50 incl. tax','text'],
  ['subscript sum','\\sum_{i=1}^n a_i','math'],['integral','\\int_0^1 x dx','math'],['subscript chi','\\chi_0','math'],
  ['quoted pipe in CSV','bar,pipe\n3,"a|b"','table'],['latex unknown','\\sumptuous gift','text'],['math prose','We study the \\chi distribution','text'],
  ['display','$$x^2$$','math'],['inline','$x^2$','math'],['bracket','\\[a + b\\]','math'],
  ['equation','\\begin{equation}a=b\\end{equation}','math'],['cases','\\begin{cases}a&b\\end{cases}','math']
])test(name,()=>assert.equal(parse(input).kind,expected));
test('HTML table, span, inline markup, entity and explicit line breaks',()=>{
  const {rows,aligns}=parse({text:'CSV',html:'<!--x--><table><tr><th>X</th><th>Y</th></tr><tr><td><b>A&amp;B</b><br>C</td><td>1.2e-3</td></tr></table>'});
  assert.deepEqual(rows,[['X','Y'],['A&B\nC','1.2e-3']]);assert.deepEqual(aligns,['left','right']);
  assert.deepEqual(parse({html:'<table><tr><td rowspan=2>A<td>5<tr><td>6</table>'}).rows,[['A','5'],['','6']]);
  assert.throws(()=>parse({html:'<table><tr><td colspan=100000>z</table>'}));
});
test('CSV quoting and Markdown alignment',()=>{
  assert.deepEqual(parse('A,B\n"x,y","5""6"').rows[1],['x,y','5"6']);
  assert.deepEqual(parse('| p | q |\n|:---:|---:|\n|left\\|right | 23|').aligns,['center','right']);
  assert.equal(parse('标题\n正文').title,'标题');
  assert.equal(parse('\\begin{align}a&=b\\end{align}').latex,'\\begin{aligned}a&=b\\end{aligned}');
});
test('wide CF_HDROP includes every item and malformed offsets are ignored',()=>{
  const names=['D:\\图 1.png','D:\\figure.jpg'];
  const body=Buffer.from(names.join('\0')+'\0\0','utf16le');
  const bytes=Buffer.concat([Buffer.alloc(20),body]);bytes.writeUInt32LE(20);bytes.writeUInt32LE(1,16);
  assert.deepEqual(paths(bytes,true),names);assert.deepEqual(paths(body,false),names);
  bytes.writeUInt32LE(2);assert.deepEqual(paths(bytes,true),[]);
});
for(const [file,count] of [['src/project.json',3],['src/cee.json',9],['tools/fixtures/m2b_free_demo.json',13],['tools/fixtures/m5_showcase.json',19]]){
  test('immutable v4 migration '+file,()=>{
    const doc=JSON.parse(fs.readFileSync(file)),original=structuredClone(doc);
    const v4=context.migrate(doc);assert.deepEqual(doc,original);
    assert.equal(v4.slides.length,count);assert.equal(v4.schemaVersion,4);
    for(const page of v4.slides){
      const rects=s=>Object.values(s.cards).map(c=>[c.id,c.rect,...c.blocks.map(b=>b.rect)]);
      const restored=B.revive(JSON.parse(JSON.stringify(B.compact(structuredClone(page)))));
      assert.equal(JSON.stringify(rects(page)),JSON.stringify(rects(restored)));
    }
  });
}
test('Bento topology, signature and copy independence',()=>{
  const page=context.migrate(require('../src/cee.json')).slides[2];
  const cards=Object.values(page.cards),[a,b]=cards;
  assert(B.canSync([a,b]));assert(B.sync(page,[a,b]));
  assert(B.canSync([a,B.copy(a)]));assert(!B.canSync([a,{...b,variant:'banner'}]));
  assert(B.dock(page,a,b,'center'));assert(B.unsync(page,[a,b]));
  const invalid=structuredClone(page);invalid.bento.weights[0]=0;assert.throws(()=>B.revive(invalid));
  assert(B.remove(page,a));assert.equal(Object.keys(page.cards).length,cards.length-1);
});
test('100-entry limit, group edits, undo, redo and branch',()=>{
  let state={past:[],future:[]};
  const cmd=(type,entry)=>state=context.dispatchHistory(state,{type,entry});
  for(let i=0;i<115;i++)cmd('edit',{i});
  assert.equal(state.past.length,100);cmd('edit',null);assert.equal(state.past.length,100);
  assert.equal(cmd('undo',{i:115}).restore.i,114);
  assert.equal(cmd('redo',{i:114}).restore.i,115);
  cmd('undo',{i:115});cmd('edit',{i:116});assert.equal(state.future.length,0);
});


const round=page=>B.revive(JSON.parse(JSON.stringify(B.compact(structuredClone(page)))));
test('minimal thank-you slide keeps its default title and subtitle after serialization',()=>{
  const page=B.createSlide('thank-you-minimal'),plain=read('plain');
  for(const s of [page,round(page)]){
    const text=role=>plain(s.elements.find(n=>n.role===role).doc);
    assert.equal(text('thanks-title'),'谢谢大家！');
    assert.equal(text('thanks-subtitle'),'欢迎各位老师和同学批评指正');
  }
});
test('13 templates have consistent v4 geometry and identities after a save round trip',()=>{
  const doc=context.migrate(require('../src/cee.json'));
  for(const name of Object.keys(read('layouts'))){
    const s=B.createSlide(name,false,doc),t=round(s);
    const ids=Object.keys(t.cards);
    B.rekey(t);
    assert.notEqual(s.id,t.id);
    assert(!ids.some(id=>t.cards[id]));
    assert(Object.values(t.cards).every(c=>c.rect.w>0&&c.rect.h>0));
    B.enableFonts(t);
    B.layout(t);
    round(t);
  }
});
for(const edge of ['left','right','top','bottom','center'])test('dock and resize '+edge,()=>{
  for(const outside of edge==='center'?[false]:[false,true]){
    const s=B.createSlide('three-column-cards');
    const [a,b]=Object.values(s.cards);
    assert(B.dock(s,a,outside?null:b,edge));
    for(const g of B.layout(s)){
      for(const dx of [-2000,2000,null]){
        B.resize(s,g,dx);const t=round(s);
        for(const c of Object.values(t.cards)){
          assert(c.rect.w>=139.99&&c.rect.h>=51.99);
          assert(c.blocks.every(n=>n.rect.h>0&&n.rect.w>0));
        }
      }
    }
  }
});
test('toggle page headers and restore exact banner content',()=>{
  const s=B.createSlide('blank');
  assert(B.setHeader(s,'footer',true));
  const id=Object.keys(s.cards)[0];
  for(const k of ['footer','title','subtitle'])assert(B.setHeader(s,k,false));
  assert.equal(B.bounds(s).y,24);
  for(const k of ['title','subtitle','footer'])assert(B.setHeader(s,k,true));
  assert(s.cards[id]);round(s);
  assert.equal(B.setHeader(B.createSlide('section-divider'),'title',true),false);
});
test('card editing, rearrangement, removal, recovery and duplicate IDs',()=>{
  const s=B.createSlide('blank'),a=Object.values(B.createSlide('three-column-cards').cards)[0];
  assert(B.insert(s,a));
  const c=B.copy(a);
  assert(B.insert(s,c,a));
  for(const dir of ['col','row']){
    const img=structuredClone(a.blocks.find(n=>n.type==='image'));
    img.id=crypto.randomUUID();
    B.addBlock(a,img,a.blocks.at(-1),dir);
    assert(a.blocks.includes(img));round(s);
    B.reorder(a,img,a.blocks.find(n=>n.kind==='body'),'left');
    B.removeBlock(a,img);assert(!a.blocks.includes(img));round(s);
  }
  B.toggle(a);round(s);B.toggle(a);round(s);
  assert(B.remove(s,c));s.stash=[c];B.recover(s);assert(s.cards[c.id]);round(s);
  const t=round(s);t.bento.children[1].cardId=t.bento.children[0].cardId;
  assert.throws(()=>round(t));
});
test('history labels and no-op restore',()=>{
  assert.equal(new Set(['','notes-a','footer','logo-x','typing'].map(context.historyLabel)).size,5);
  for(const type of ['undo','redo'])assert.equal(context.dispatchHistory({past:[],future:[]},{type}).restore,undefined);
});

test('legacy config guards reject invalid ratios, stale weights and repeated IDs',()=>{
  const legacy=context.legacyProject(structuredClone(require('../src/cee.json')));
  const validate=s=>{
    const ids=new Set();
    context.validateLegacySlide(s,{
      check:assert,unique:id=>{assert(!ids.has(id));ids.add(id)},
      validImage:c=>assert(c),validText:t=>assert(Array.isArray(t.blocks)),validAccent:c=>assert(c)
    });
  };
  for(const s of legacy.slides)validate(s);
  const page=legacy.slides.find(x=>x.layout==='three-column-cards');
  for(const config of [{mediaRatio:.9},{columnWeights:[0,1,2]},{visibleCount:99},{mediaOverrides:{hero:-1}}]){
    assert.throws(()=>validate({...page,layoutConfig:{...page.layoutConfig,...config}}));
  }
  const copy=structuredClone(page);copy.cards[1].id=copy.cards[0].id;assert.throws(()=>validate(copy));
  const memory={config:{visibleCount:2,columnWeights:[1,1],rowHeight:80}};
  validate({...page,layoutMemory:{'two-figure-compare':memory}});
});

for(const file of ['autofit','seams']){
  const path='src/layout/'+file+'.js';
  vm.runInContext(fs.readFileSync(path,'utf8'),context,{filename:require('node:url').pathToFileURL(require('node:path').resolve(path)).href});
}
const H=read('HeightFit'),seams=read('Seams');
function groupItem(needs,height=108,autoLayout=true){
  const metrics=new Map();
  const children=needs.map(need=>{
    const block={};
    if(need!=null)metrics.set(block,{min:12,need,flex:false});
    return {type:'block',block};
  });
  const node={type:'split',direction:'col',weights:children.map(()=>1),children,autoLayout};
  return {node,h:height,m:H.envelope(node,metrics)};
}
test('space first: largest need at each position, local Alt lock and stable second pass',()=>{
  const a=groupItem([10,40]),b=groupItem([30,20]),c=groupItem([98,70],108,false);
  assert(H.solve([a,b,c]));
  assert.deepEqual(a.node.weights,[45,55]);assert.deepEqual(b.node.weights,[45,55]);
  assert.deepEqual(c.node.weights,[1,1]);assert(!H.solve([a,b,c]));
});
test('text and media reserve readable space, nested branches fit their parent',()=>{
  for(const [needs,wanted] of [[[120,null],[65,35]],[[96,96],[50,50]],[[null,null],[50,50]]]){
    const a=groupItem(needs);
    H.solve([a]);assert.deepEqual([...a.node.weights],wanted);
  }
  const small=groupItem([12,null],20);H.solve([small]);assert(Math.abs(small.node.weights[0]/small.node.weights[1]-1.5)<1e-9);
  const nested=groupItem([56,24]);
  const root={type:'split',direction:'row',children:[nested.node,{type:'block',block:{}}],weights:[1,1]};
  H.solve([{node:root,h:108,m:H.envelope(root,new Map())}]);
  assert.deepEqual([...nested.node.weights],[50,50]);
});
test('aligned rows move together, Alt restores followers, nearest seam snaps and resets',()=>{
  const s=B.createSlide('four-grid');
  const i=B.layout(s).findIndex(g=>!g.inner&&!g.header&&g.direction==='row');
  const plan=seams.capture(s,i),x=plan.g.x;
  assert.equal(plan.linked.length,1);
  assert(seams.adjust(s,plan,35).guide);
  const solo=seams.adjust(s,plan,35,true);assert(!solo.guide);
  const detached=seams.capture(s,i);assert.equal(detached.linked.length,0);
  const snap=seams.adjust(s,detached,-30);assert(snap.aligned);
  assert(Math.abs(snap.active.x-x)<.001);assert(seams.adjust(s,seams.capture(s,i),null).guide);
});
test('Alt restores all automatic weights on synchronized siblings mid-gesture',()=>{
  const s=B.createSlide('three-column-cards');
  const plan=seams.capture(s,B.layout(s).findIndex(g=>g.inner));
  assert(plan.followers.length>0);
  const follower=Object.values(s.cards).find(c=>c.id!==plan.g.cardId);
  const before=JSON.stringify(follower.contentTree.weights);
  seams.adjust(s,plan,30);assert.notEqual(JSON.stringify(follower.contentTree.weights),before);
  seams.adjust(s,plan,45,true);assert.equal(JSON.stringify(follower.contentTree.weights),before);
});
