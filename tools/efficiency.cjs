'use strict';
const {desktop,ready,watch,errors,external,active}=require('./verify.cjs');
const {chromium}=require('playwright');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),fs=require('node:fs');
const sample=resolve('output/m7/inputs/m4_showcase.noteslide');
const results={};
async function find(p,key,term){
  await p.keyboard.press('Control+'+key);
  await p.waitForSelector('#findQuery');
  await p.fill('#findQuery',term);
}
const currentHit=p=>p.evaluate(()=>[current,$('findCount').textContent,$('findScope').textContent]);
const count=p=>p.evaluate(()=>Number($('findCount').textContent.split('/')[1]));
const change=p=>p.keyboard.press('Control+z');
async function scan(p,name){
  await find(p,'h','径迹');
  await p.fill('#replaceInput','粒子径迹');
  const total=await count(p);assert(total>10);
  const hit=await currentHit(p);
  assert.equal(hit[0],0);
  await p.press('#findQuery','Enter');
  assert.equal((await currentHit(p))[0],1);
  await p.press('#findQuery','Shift+Enter');
  assert.deepEqual(await currentHit(p),hit);
  for(let i=0;i<total;i++){
    const [page]=await currentHit(p);
    if(page===3)break;
    await p.press('#findQuery','Enter');
  }
  assert.equal((await currentHit(p))[0],3);
  const [orange,yellow]=await p.evaluate(()=>['ns-current','ns-match'].map(k=>[...CSS.highlights.get(k)].map(r=>r.toString())));
  assert.deepEqual(orange,['径迹']);assert(yellow.length>=2&&yellow.every(s=>s==='径迹'));
  if(name==='desktop'){
    await p.mouse.move(0,0);
    await p.waitForTimeout(500);
    await p.screenshot({path:'output/m7/find.png',scale:'css'});
  }
  await p.fill('#findQuery','欢迎各位老师和同学批评指正');assert.equal((await currentHit(p))[0],17);
  await p.fill('#findQuery','前向径迹的联合重建');assert.equal((await currentHit(p))[0],13);
  await p.fill('#findQuery','径迹重建专题');assert.equal(await count(p),1);
  assert((await currentHit(p))[2].includes('全稿页脚'));
  await p.fill('#replaceInput','测试专题');
  await p.click('#replaceCurrent');
  assert(await p.evaluate(()=>[...$('deck').querySelectorAll('.meeting')].every(el=>el.textContent.includes('测试专题'))));
  await change(p);
  assert(await p.evaluate(()=>project.footer.text.includes('径迹重建专题')));
  results[name]={matches:total,highlight:orange.length+yellow.length};
}
async function replace(p,name){
  await p.evaluate(()=>{
    completeDeck();
    project.slides[3].isBackup=true;
    const runs=[
      {type:'text',text:'A μ',bold:true,color:'accent'},
      {type:'text',text:'ScanB',italic:true},
      {type:'math',latex:'\\mu + \\text{Scan}',displayMode:false},
      {type:'text',text:'CμScan D'}
    ];
    const body=allCards(project.slides[3]).find(n=>n.kind==='body');
    body.doc={blocks:[{runs}]};
    const table=allCards(project.slides[16]).find(n=>n.type==='table');
    table.rows[0][0]=rich('μSCAN');
    project.slides[17].notes='讲者提示\\nμScan · 仅备注'.replace('\\n','\n');
    redraw();
  });
  const state=()=>p.evaluate(()=>({
    runs:allCards(project.slides[3]).find(n=>n.kind==='body').doc.blocks[0].runs,
    table:plain(allCards(project.slides[16]).find(n=>n.type==='table').rows[0][0]),
    notes:project.slides[17].notes,
    past:past.length
  }));
  const before=await state();
  await find(p,'f','BC');assert.equal(await count(p),0);
  assert(await p.isHidden('#replaceRow'));
  await p.fill('#findQuery','μScan');
  assert.equal(await count(p),3);
  assert((await currentHit(p))[2].includes('B1'));
  const range=await p.evaluate(()=>[...CSS.highlights.get('ns-current')][0].toString());
  assert.equal(range,'μScan');
  await p.check('#findCase');assert.equal(await count(p),2);
  await p.uncheck('#findCase');
  await p.check('#findNotes');assert.equal(await count(p),4);
  await p.click('#findPrev');
  assert.equal((await currentHit(p))[0],17);
  assert.equal(await p.textContent('#findNotesLayer mark.here'),'μScan');
  await p.click('#findPrev');
  assert((await currentHit(p))[2].includes('表格'));
  await p.click('#toggleReplace');
  await p.fill('#replaceInput','$7');
  await p.click('#replaceAll');
  const after=await state();
  assert.equal(after.past,before.past+1);
  assert.equal(after.table,'$7');
  assert.equal(after.notes,'讲者提示\n$7 · 仅备注');
  assert.deepEqual(after.runs.filter(r=>r.type==='math'),before.runs.filter(r=>r.type==='math'));
  assert.equal(after.runs[0].text,'A $7');
  assert.equal(after.runs[0].color,'accent');assert(after.runs[0].bold);
  assert.equal(after.runs[1].text,'B');assert(after.runs[1].italic);
  assert.equal(after.runs.at(-1).text,'C$7 D');
  assert.equal(await count(p),0);
  await change(p);assert.deepEqual(await state(),before);
  assert(await p.isHidden('#findBar'));
  assert(await p.evaluate(()=>!CSS.highlights.has('ns-current')&&!CSS.highlights.has('ns-match')));
  results[name].replace='4/4 · split runs, case, math atom, table, notes and undo';
}
async function painter(p,name){
  await p.evaluate(()=>{
    go(5);
    const cards=slide().elements.filter(n=>n.type==='card');
    const source=cards[0].blocks.find(b=>b.kind==='body');
    source.doc={fontSizePt:12.5,listType:'bullet',lineHeight:1.45,align:'center',blocks:[{runs:[
      {type:'text',text:'样式源',bold:true,italic:true,underline:true,color:'accent'}
    ]}]};
    for(const c of cards.slice(1,3))c.blocks.find(b=>b.kind==='body').doc=rich('原文保持');
    cards[0].accent.customColor='#8D037A';
    paint(current);
  });
  const body=i=>p.locator(active+'.card').nth(i).locator('.field.top').last();
  const values=()=>p.evaluate(()=>slide().elements.filter(n=>n.type==='card').slice(0,3).map(c=>{
    const d=c.blocks.find(n=>n.kind==='body').doc;
    return {text:plain(d),font:d.fontSizePt,list:d.listType,spacing:d.lineHeight,align:d.align,
      ...d.blocks[0].runs[0]};
  }));
  const before=await values();
  const assertTarget=async i=>{
    const all=await values();assert.deepEqual(all[i],{...all[0],text:'原文保持'});
  };
  await body(0).click();
  await p.click('#painter');await body(1).click();await assertTarget(1);
  assert.equal(await p.getAttribute('#painter','aria-pressed'),'false');
  await change(p);assert.deepEqual(await values(),before);
  await body(0).click();
  await p.dblclick('#painter');await body(1).click();await body(2).click();
  await assertTarget(1);await assertTarget(2);
  assert.equal(await p.getAttribute('#painter','aria-pressed'),'true');
  await p.keyboard.press('Escape');
  assert.equal(await p.getAttribute('#painter','aria-pressed'),'false');
  await change(p);await change(p);assert.deepEqual(await values(),before);
  await body(0).click();await p.keyboard.press('Control+Shift+c');
  await body(2).click();await p.keyboard.press('Control+Shift+v');await assertTarget(2);
  await change(p);assert.deepEqual(await values(),before);
  const card=i=>p.locator(active+'.card').nth(i).click({position:{x:13,y:8}});
  const slots=()=>p.evaluate(()=>slide().elements.filter(n=>n.type==='card').slice(0,3).map(c=>[c.accent.slot,c.accent.customColor,c.accent.visible]));
  const initial=await slots();
  await card(0);await p.click('#painter');await card(2);
  assert.deepEqual((await slots())[2],initial[0]);
  await change(p);assert.deepEqual(await slots(),initial);
  results[name].brush='single, locked, shortcuts, card accent, undo';
}
async function check(p,name){
  assert.equal(await p.evaluate(()=>pages.length),18);
  await scan(p,name);await replace(p,name);await painter(p,name);
  console.log(name,results[name]);
}
async function main(){
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true,viewport:{width:1600,height:980}});
      watch(p);await p.goto(pathToFileURL(resolve('dist/index.html')).href);await ready(p);
      await p.setInputFiles('#importFile',sample);
      await p.waitForFunction(()=>pages.length===18&&host.idle());await ready(p);
      await check(p,channel);
    }finally{await b.close()}
  }
  await desktop(sample,p=>check(p,'desktop'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync('output/m7/efficiency.json',JSON.stringify({results,errors,external},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
