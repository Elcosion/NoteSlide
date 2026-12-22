'use strict';
const {chromium}=require('playwright');
const {watch,ready,errors,external}=require('./verify.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path'),url=require('node:url');
const {unzipSync}=require('../src/vendor/fflate.js');
const art=path.resolve('artifacts/m5/m5_showcase.noteslide');
const report={};
async function trial(channel){
  const browser=await chromium.launch({channel});
  try{
    const p=await browser.newPage({offline:true,viewport:{width:1520,height:940}});
    watch(p);await p.goto(url.pathToFileURL('dist/index.html').href);
    await ready(p);
    await p.setInputFiles('#importFile',art);
    await p.waitForFunction(()=>pages.length===19&&host.idle());
    await ready(p);
    const pack=()=>p.evaluate(()=>archive.pack().toBase64());
    const input=unzipSync(fs.readFileSync(art));
    function compare(bytes){
      const output=unzipSync(Buffer.from(bytes,'base64'));
      assert.deepEqual(Object.keys(output).sort(),Object.keys(input).sort());
      for(const file of Object.keys(input)){
        if(file==='manifest.json')continue;
        if(file==='project.json')assert.deepEqual(JSON.parse(Buffer.from(input[file]).toString()),JSON.parse(Buffer.from(output[file]).toString()));
        else assert(Buffer.from(output[file]).equals(Buffer.from(input[file])),file);
      }
    }
    compare(await pack());
    await p.evaluate(()=>go(16));await p.waitForTimeout(850);
    await p.reload();await ready(p);await p.waitForFunction(()=>pages.length===19&&current===16);
    const stats=await p.evaluate(()=>{
      const within=s=>pages[current].querySelectorAll(s).length;
      return [pages.length,within('.annotationLayer g'),within('.dataTable'),within('.cell .katex'),within('.slideProgress'),textFits()];
    });
    assert.deepEqual(stats,[19,3,2,1,1,true]);compare(await pack());
    const result=await p.evaluate(async()=>{
      const copy=await archive.open(archive.pack());
      const n=Object.keys(project.assets).length;
      await mergeSlides(copy,[13,14,15,16],true);
      const count=project.slides.length;
      const equal=Object.keys(project.assets).length===n;
      const ids=Object.values(project.slides[current+1].cards).map(x=>x.syncGroupId);
      const distinct=ids.every(x=>x&&x===ids[0]&&x!==Object.values(copy.doc.slides[14].cards)[0].syncGroupId);
      const markers=allCards(project.slides[current+3]).find(n=>n.annotations).annotations.length;
      const back=(await archive.open(archive.pack())).doc;
      step();
      return [count,equal,distinct,markers,back.slides.length,project.slides.length];
    });
    assert.deepEqual(result,[23,true,true,3,23,19]);
    compare(await pack());
    // Intercept just the OS dialog, retaining the actual browser print CSS and DOM.
    await p.evaluate(()=>{window.print=()=>{
      window.printState=pages.map(x=>!x.classList.contains('omitFromPrint'));
    }});
    for(const include of [false,true]){
      const range=await p.evaluate(async all=>{
        await printSlides(all);
        return [window.printState,document.querySelectorAll('.omitFromPrint').length];
      },include);
      assert.deepEqual(range,[Array.from({length:19},(_,i)=>include||![9,10].includes(i)),0]);
    }
    const cards=p.locator('#deck .active .card');
    const select=i=>cards.nth(i).click({modifiers:['Control'],position:{x:22,y:6}});
    await select(0);await select(1);
    assert(await p.locator('#syncQuick').isDisabled());
    await p.evaluate(()=>go(14));await select(0);
    await p.click('#quick [data-add=table]');
    const sizes=()=>p.evaluate(()=>Object.values(slide().cards).filter(c=>c.syncGroupId).length);
    assert.equal(await sizes(),3);
    assert.match(await p.locator('#status').textContent(),/自动取消/);
    await p.keyboard.press('Control+z');assert.equal(await sizes(),4);
    compare(await pack());
    report[channel]={stats,result,printScope:[17,19],disabled:true,detachUndo:true};console.log(channel,stats,result,'sync guard and undo OK');
  }finally{await browser.close()}
}
(async()=>{
  for(const channel of ['chrome','msedge'])await trial(channel);
  assert.deepEqual([...errors,...external],[]);
  fs.writeFileSync('output/m5/web.json',JSON.stringify({report,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
