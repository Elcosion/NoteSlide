'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {desktop,watch,ready,external,errors}=require('./verify.cjs');
const out=path.resolve('output/m7'),results={};
fs.mkdirSync(out,{recursive:true});
const source=path.resolve('artifacts/cee_demo.noteslide');
const near=(a,b,t=.05)=>assert(Math.abs(a-b)<=t,a+' != '+b);
function legacy(){
  const fflate=require('../src/vendor/fflate.js');
  const v2=JSON.parse(Buffer.from(fflate.unzipSync(fs.readFileSync(source))['project.json']));
  const src='core/schema core/sync core/bento core/layouts core/migrate ui/model ui/templates render/layout layout/seams'.split(' ').map(x=>fs.readFileSync('src/'+x+'.js','utf8')).join('\n');
  const {migrate,Bento,expandSlide,legacyProject,layouts,createSlide,switchLayout,Seams}=new Function('sample',src+
    '\nreturn {migrate,Bento,expandSlide,legacyProject,layouts,createSlide,switchLayout,Seams}')(v2);
  let count=0;
  for(const old of [require('../src/project.json'),v2]){
    const saved=JSON.stringify(old),expanded=legacyProject(old).slides.map(expandSlide);
    const migrated=migrate(old);
    assert.equal(saved,JSON.stringify(old));
    const compact=structuredClone(migrated);
    compact.slides.forEach(Bento.compact);
    const v3={...old,schemaVersion:3,slides:expanded};
    for(const p of [migrated,migrate(v3),migrate(JSON.parse(JSON.stringify(compact)))]){
      assert.equal(p.schemaVersion,4);
      for(const [i,s] of p.slides.entries())for(const b of expanded[i].elements){
        const owner=b.type==='card'?s.cards[b.id]:s.elements.find(n=>n.role===b.role);
        for(const [j,t] of [b,...b.blocks||[]].entries()){
          const obj=[owner,...owner.blocks||[]][j];
          assert.equal(t.type,obj.type);
          assert.deepEqual(t.doc,obj.doc);
          assert.equal(t.imageAssetId,obj.imageAssetId);
          for(const k of Object.keys(t.rect))near(t.rect[k],obj.rect[k],.000001);
          count++;
        }
      }
    }
  }
  for(const name in layouts){
    const s=createSlide('blank');
    switchLayout(s,name);
    const check=n=>{if(n?.type==='split'){assert.equal(n.autoLayout,true);n.children.forEach(check)}};
    for(const test of [s,createSlide(name)])Object.values(test.cards).forEach(c=>check(c.contentTree));
  }
  const s=createSlide('four-metrics'),[c,d]=Object.values(s.cards);
  const plan=Seams.capture(s,Bento.layout(s).findIndex(g=>g.inner&&g.cardId===c.id));
  const before=d.contentTree.weights.slice();
  Seams.adjust(s,plan,6);
  assert.equal(d.contentTree.autoLayout,false);
  Seams.adjust(s,plan,16,true);
  assert.equal(c.contentTree.autoLayout,false);
  assert.equal(d.contentTree.autoLayout,true);
  assert.deepEqual(d.contentTree.weights,before);
  Seams.adjust(s,plan,null,true);
  assert.equal(c.contentTree.autoLayout,true);
  assert.equal(d.contentTree.autoLayout,true);
  c.contentTree.autoLayout='false';
  assert.throws(()=>Bento.revive(s));
  return {comparisons:count,templates:Object.keys(layouts).length*2};
}
async function exercise(p,label){
  const result=results[label]={};
  const wait=()=>p.waitForTimeout(200);
  const legacy=await p.evaluate(()=>{
    const geometry=()=>JSON.stringify(project.slides.map(s=>allCards(s).map(c=>c.rect)));
    const before=geometry();
    for(const page of pages)changed(page,0);
    AutoFit.flush();
    return {count:project.slides.length,unchanged:geometry()===before};
  });
  if(legacy.count===9)assert(legacy.unchanged);
  result.legacy=legacy;
  const layout=async kind=>{
    await p.evaluate(kind=>{
      const s=createSlide(kind);
      if(kind==='four-metrics'){
        s.elements.find(b=>b.role==='page-title').doc=rich('材料性能对比');
        s.elements.find(b=>b.role==='page-subtitle').doc=rich('同一组便签 · 按最长说明自动对齐指标与说明');
      }
      for(const [i,c] of Object.values(s.cards).entries()){
        for(const b of c.blocks){
          if(b.kind==='metric')b.doc=rich(['43%','72%','95%','86%'][i]);
          if(b.kind==='title'&&kind==='four-metrics')b.doc=rich(['透过率','衍射效率','稳定性','光电转换率'][i]);
          if(b.kind==='body'||b.kind==='caption')b.doc=rich((kind==='four-metrics'&&['波长 450 nm','室温 25 °C','初始样品','相对基准样品'][i])||'同步测量');
        }
      }
      project.slides.push(s);current=project.slides.length-1;redraw();
    },kind);
    await p.evaluate(()=>document.fonts.ready);
    await wait();
  };
  const read=()=>p.evaluate(()=>{
    const cs=Object.values(slide().cards).filter(c=>c.syncGroupId);
    return cs.map(c=>{
      const t=c.contentTree,[first,second]=t.children.map(n=>n.block);
      const natural=b=>b.type==='text'?[...nodeEl(b).querySelectorAll('.para')].reduce((a,p)=>a+p.offsetHeight*.75,0):0;
      return {first:first.rect.h,second:second.rect.h,auto:t.autoLayout,weights:t.weights,
        need:[natural(first),natural(second)],overflow:nodeEl(second).classList.contains('overflow')};
    });
  });
  function aligned(cards,auto=true){
    for(const c of cards){
      assert.equal(c.auto,auto);
      assert.deepEqual(c.weights,cards[0].weights);
      near(cards[0].first,c.first);near(cards[0].second,c.second);
    }
  }
  const type=async(i,lines)=>{
    await p.evaluate(i=>enterText(Object.values(slide().cards)[i].contentTree.children[1].block,true),i);
    for(const [j,line] of lines.entries()){
      if(j)await p.keyboard.press('Enter');
      await p.keyboard.insertText(line);
    }
    await wait();
    assert.equal(await p.evaluate(()=>editing===document.activeElement&&editing.contains(getSelection().anchorNode)),true);
    return read();
  };
  const seam=p.locator('#deck .active .pill.inner.col').first();
  async function drag(alt){
    const r=await seam.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
    if(alt)await p.keyboard.down('Alt');
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y-9,{steps:4});await p.mouse.up();
    if(alt)await p.keyboard.up('Alt');
    await wait();
    return read();
  }
  await layout('four-metrics');
  const one=await read();
  assert.equal(one.length,4);aligned(one);
  const two=await type(2,['连续照射 24 小时后','相对初始强度的保留比例']);
  await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await p.screenshot({path:path.join(out,'autofit-'+label+'.png')});
  aligned(two);assert(two.every(c=>!c.overflow));
  assert(two[0].first<one[0].first-8);
  near(two[2].first-two[2].need[0],two[2].second-two[2].need[1],1.5);
  const back=await type(2,['同步测量']);
  aligned(back);near(one[0].first,back[0].first);
  const manual=await drag(false);
  aligned(manual,false);assert(manual[0].first<one[0].first-5);
  await p.keyboard.press('Control+z');await wait();
  const undone=await read();aligned(undone);near(undone[0].first,one[0].first);
  await p.keyboard.press('Control+y');await wait();
  const redone=await read();aligned(redone,false);near(redone[0].first,manual[0].first);
  const held=await type(2,['同步测量','增加一行']);
  aligned(held,false);near(manual[0].first,held[0].first);
  const flags=await p.evaluate(async()=>{
    const doc=(await archive.open(archive.pack())).doc;
    return Object.values(doc.slides[current].cards).map(c=>c.contentTree.autoLayout);
  });
  assert.deepEqual(flags,[false,false,false,false]);
  await seam.dblclick();await wait();aligned(await read());near((await read())[0].first,two[0].first);
  const solo=await drag(true);
  assert.equal(solo[0].auto,false);aligned(solo.slice(1));near(solo[1].first,two[0].first);
  assert(solo[0].first<solo[1].first-4);
  await seam.dblclick();await wait();aligned(await read());
  const over=await type(2,Array(10).fill('溢出保护'));
  aligned(over);assert(over[2].overflow);assert(over[2].first>54);
  result.text={one:one[0],two:two[2],manual:manual[0],alt:solo[0],overflow:over[2]};
  await layout('three-column-cards');
  const short=await read(),long=await type(0,['图注','第二行']);
  aligned(short);aligned(long);
  assert(short[0].first-long[0].first>18);near(short[0].first+short[0].second,long[0].first+long[0].second);
  const timing=await p.evaluate(()=>{
    const t=Object.values(slide().cards)[0].contentTree;
    const old=t.weights;setFormat('fontSizePt',19);
    return {before:old,immediate:t.weights};
  });
  assert.deepEqual(timing.before,timing.immediate);
  await wait();
  const big=await read();aligned(big);
  assert(big[0].second>long[0].second+8);
  await p.evaluate(()=>{
    const d=rich('高分式');d.listType='number';d.lineHeight=1.45;
    d.blocks.push({runs:[{type:'math',latex:'\\frac{\\sum_i x_i}{\\sqrt{N}}',displayMode:true}]});
    applyDoc(d,[0,0]);
  });
  await wait();
  const equation=await read();aligned(equation);
  assert(!equation[0].overflow&&equation[0].second>long[0].second);
  const many=await type(0,Array(12).fill('混排限高'));
  aligned(many);assert(many[0].overflow);
  near(many[0].second/(many[0].first+many[0].second),.65,.001);
  await p.evaluate(()=>applyDoc(rich('图注'),[0,0])); // restore the original spacing and list style
  const shrunk=await type(0,['图注']);
  near(shrunk[0].second,short[0].second);
  result.media={short:short[0],long:long[0],font19:big[0],equation:equation[0],overflow:many[0]};
  const mixed=await p.evaluate(()=>{
    clearEditing();
    const c=Object.values(slide().cards)[0];
    Bento.addBlock(c,makeBlock('table',120,44));
    paint(current);AutoFit.flush();
    const t=c.contentTree;
    return t.children.map(n=>[n.block.type,n.block.rect.h]);
  });
  assert.deepEqual(mixed.map(x=>x[0]),['image','text','table']);
  near(mixed[0][1],mixed[2][1]);result.mixed=mixed;
  const nested=await p.evaluate(()=>{
    const c=Object.values(slide().cards)[0],img=c.blocks.find(b=>b.type==='image');
    const other=makeBlock('image',120,44);
    Bento.addBlock(c,other,img,'row');
    const body=makeBlock('body',120,44);
    body.doc=rich('新说明');
    Bento.addBlock(c,body,other,'col');
    paint(current);AutoFit.flush();
    const root=c.contentTree,row=root.children[0],inner=row.children[1];
    const id=Bento.layout(slide()).findIndex(g=>g.node===inner);
    Seams.adjust(slide(),Seams.capture(slide(),id),-7);
    paint(current);AutoFit.flush();
    return {flags:[root.autoLayout,row.autoLayout,inner.autoLayout],
      heights:c.blocks.map(b=>b.rect.h)};
  });
  assert.deepEqual(nested.flags,[true,true,false]);
  assert(nested.heights.every(n=>n>0&&Number.isFinite(n)));
  result.nested=nested;
  console.log(label,JSON.stringify(result));
}
(async()=>{
  results.migration=legacy();console.log('legacy',results.migration);
  if(process.argv.includes('--model'))return;
  for(const channel of ['chrome','msedge']){
    const browser=await chromium.launch({channel});
    try{
      const page=await browser.newPage({viewport:{width:1600,height:980},offline:true});
      watch(page);await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);await ready(page);
      await exercise(page,channel);
    }finally{await browser.close()}
  }
  if(!process.argv.includes('--web'))await desktop(source,p=>exercise(p,'electron'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(path.join(out,'autofit.json'),JSON.stringify({results,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
