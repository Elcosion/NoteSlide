'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const root='output/v4.0',art='artifacts/v4.0';
fs.mkdirSync(root,{recursive:true});fs.mkdirSync(art,{recursive:true});
const local=pathToFileURL(path.resolve('dist/index.html')).href;
async function check(channel){
  const context=await chromium.launchPersistentContext(fs.mkdtempSync(path.resolve(root,channel+'-')),{channel,offline:true,acceptDownloads:true,timeout:22000,viewport:{width:1520,height:950}});
  const errors=[],external=[];
  try{
    const p=await context.newPage();p.setDefaultTimeout(12000);
    p.on('pageerror',e=>{console.log(e);errors.push(e.message)});
    p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,200));console.log(errors.at(-1))}});
    p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))external.push(r.url().slice(0,100))});
    await p.goto(local);await p.waitForSelector('body[data-ready]');
    const startup=await p.evaluate(async()=>{
      completeDeck();await host.hydrate();await document.fonts.ready;AutoFit.flush();
      pages.forEach(check);
      return {count:pages.length,over:[...document.querySelectorAll('#deck .overflow')].map(el=>el.textContent.slice(0,24)),heavy:Object.keys(globalThis).filter(k=>k.startsWith('ns:')),text:document.querySelector('#deck').textContent};
    });
    console.log(channel,'startup',startup.count,startup.over,startup.heavy);
    assert.equal(startup.count,5);assert.deepEqual(startup.heavy,[]);
    for(const s of ['放大镜','Backspace','Markdown','MCP','脱敏','素材库','自由元素','对齐多图绘图区','深浅色'])assert(startup.text.includes(s),s);
    await p.evaluate(()=>go(1));
    const pageInk=()=>p.evaluate(()=>{const f=document.querySelector('#deck>.active .card');return [getComputedStyle(f).backgroundColor,getComputedStyle(f.querySelector('.field')).color]});
    const ink=await pageInk();
    await p.click('#settings');await p.click('#uiTheme [value=dark]');await p.keyboard.press('Escape');
    await p.waitForSelector('html[data-ui-theme=dark]');assert.deepEqual(await pageInk(),ink);
    await p.waitForTimeout(430);await p.screenshot({path:art+'/dark_editor_'+channel+'.png'});
    await p.click('#settings');await p.click('#uiTheme [value=system]');await p.keyboard.press('Escape');
    await p.emulateMedia({colorScheme:'light'});await p.waitForSelector('html[data-ui-theme=light]');
    await p.emulateMedia({colorScheme:'dark'});await p.waitForSelector('html[data-ui-theme=dark]');
    const results=await p.evaluate(async()=>{
      const bytes=await powerPointBytes();
      const tpl=await extractPowerPointTemplate(bytes);
      const imported=await importedPowerPoint(bytes,'native',false,'Offline');
      return [bytes.length,tpl.doc.slides.length,imported.doc.slides.length,(await pdfLibrary()).getDocument instanceof Function];
    });
    assert(results[0]>4000);assert.deepEqual(results.slice(1),[3,5,true]);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(startup.over,[]);
    return {channel,errors,external,results,ink,slides:startup.count,overflows:startup.over};
  }finally{await context.close()}
}
(async()=>{const log=[];for(const channel of ['chrome','msedge'])log.push(await check(channel));fs.writeFileSync(art+'/web.json',JSON.stringify(log,null,2))})().catch(e=>{console.error(e);process.exitCode=1});
