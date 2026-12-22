'use strict';
const {desktop,ready,watch,destination,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),{resolve}=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const art=resolve('artifacts/v3.2'),out=resolve('output/v3.2'),file=art+'/dark_keynote_showcase.noteslide';
fs.mkdirSync(out,{recursive:true});
const report={errors,external};
async function check(p,channel,ea){
 const facts=report[channel]={};
 async function settle(){
   await ready(p);
   await p.evaluate(async()=>{AutoFit.flush();await document.fonts.ready;pages.forEach(refreshThumb)});
   await p.waitForTimeout(420);
 }
 async function inspect(){
  await settle();
  return p.evaluate(()=>{
   const page=pages[0],card=page.querySelector('.card'),cs=getComputedStyle(card);
   const el=page.querySelector('.citation'),grid=page.querySelector('.tableGrid');
   return {preset:project.theme.surface.presetId,screen:page.style.backgroundColor,mini:thumbs[0].style.backgroundColor,
     card:cs.backgroundColor,radius:+(parseFloat(cs.borderRadius)*.75).toFixed(3),shadow:cs.boxShadow,fonts:page.style.fontFamily,
     math:getComputedStyle(page.querySelector('.katex')).color,table:grid.clientHeight,
     citation:el?.dataset.box,script:el?.querySelectorAll('sup').length,italic:el?.querySelectorAll('[style*="italic"]').length,
     bottom:Math.max(...Object.values(slide().cards).map(c=>c.rect.y+c.rect.h)),
     bad:[...page.querySelectorAll('.overflow,.outside')].map(el=>el.textContent)}
  })
 }
 async function shot(k){
   const x=await inspect();
   assert.equal(x.preset,k);assert.equal(x.screen,x.mini);
   assert.equal(x.citation,'39.5,480,881,14');assert.equal(x.script,1);assert.equal(x.italic,1);
   assert(Math.abs(x.bottom-476)<.01);assert.deepEqual(x.bad,[]);
   facts[k]=x;
   if(ea){await p.mouse.move(8,104);await p.screenshot({path:art+'/surface_'+k+'.png'})}
   return x;
 }
 async function exportPdf(name){
   const path=art+'/'+name+'.pdf';
   await destination(ea,path);
   await p.click('#export');
   await p.waitForFunction(()=>!printing);
   assert.match(await p.textContent('#status'),/PDF 已保存/);
   assert.equal(fs.readFileSync(path).subarray(0,4).toString(),'%PDF')
 }
 const sw=k=>p.click('#surfaces [data-preset="'+k+'"]');
 const dark=await shot('dark-keynote');
 assert.equal(dark.screen,'rgb(17, 17, 19)');assert.equal(dark.radius,16);
 if(ea)await exportPdf('dark_keynote_showcase');
 await sw('swiss-paper');
 const swiss=await shot('swiss-paper');
 assert.equal(swiss.screen,'rgb(250, 249, 246)');assert.equal(swiss.radius,6);assert.match(swiss.fonts,/Serif/);
 if(ea)await exportPdf('swiss_paper_showcase');
 await sw('apple-light');
 const light=await shot('apple-light');assert.equal(light.radius,17);
 await p.keyboard.press('Control+z');assert.equal((await inspect()).preset,'swiss-paper');
 await p.keyboard.press('Control+z');assert.equal((await inspect()).preset,'dark-keynote');
 await p.fill('#citation','');await p.click('#stage',{position:{x:6,y:4}});
 const no=await inspect();assert.equal(no.citation,undefined);assert(Math.abs(no.bottom-492)<.01);
 await p.fill('#citation','Paper');await p.click('#deck .active .citation');
 await p.keyboard.press('Control+a');await p.keyboard.insertText('Changed');assert.equal(await p.inputValue('#citation'),'Changed');
 await p.keyboard.press('Control+a');await p.keyboard.press('Control+i');
 assert(await p.evaluate(()=>slide().citation.blocks[0].runs[0].italic));
 await p.keyboard.press('Escape');
 const card=p.locator('#deck .active .card').first();
 await card.click({position:{x:6,y:10},button:'right'});await p.click('#menuTint');
 assert(await p.isChecked('#tinted'));
 await p.click('#tinted');assert.equal(await p.isChecked('#tinted'),false);
 await p.keyboard.press('Control+z');assert(await p.evaluate(()=>Object.values(slide().cards)[0].tinted));
 for(const id of ['dark-keynote','swiss-paper','apple-light']){
   await p.click('#fileMenu');await p.click('#masters');await p.click('#masterGrid [data-preset="'+id+'"]');
   await p.waitForFunction(id=>pages.length===3&&project.theme.surface?.presetId===id,id);await settle();
   assert(await p.evaluate(()=>textFits()));
 }
 // Switch through the fixed closing page, then interact before the idle refresh.
 const navigation=await p.evaluate(async()=>{
   go(1);go(0);go(1);go(2);
   $('citation').focus();
   const instant=$('layoutOptions').hidden&&$('revealEnabled').disabled&&!$('arrange').hidden;
   go(1);
   $('backup').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
   const interactive=!$('layoutOptions').hidden&&!$('revealEnabled').disabled&&$('arrange').hidden;
   go(0);go(2);go(1);
   await new Promise(ok=>setTimeout(ok,120));
   const final=current===1&&!$('layoutOptions').hidden&&$('arrange').hidden;
   const accessible=pages.every((sheet,index)=>sheet.inert===(index!==current));
   return {instant,interactive,final,accessible};
 });
 assert(Object.values(navigation).every(Boolean),JSON.stringify(navigation));
 facts.navigation=navigation;
 console.log(channel,'surfaces, citation, tint, Undo and three official templates passed')
}
(async()=>{
 const tmp=fs.mkdtempSync(out+'/surface-')+'/光谱测量.noteslide';fs.copyFileSync(file,tmp);
 await desktop(tmp,(p,ea)=>check(p,'electron',ea));
 for(const channel of ['chrome','msedge']){
  const browser=await chromium.launch({channel});
  try{
   const p=await browser.newPage({viewport:{width:1440,height:900},offline:true});watch(p);
   await p.goto(pathToFileURL(resolve('dist/index.html')).href);
   await ready(p);
   await p.evaluate(async data=>{project=(await archive.open(Uint8Array.fromBase64(data))).doc;current=0;redraw()},fs.readFileSync(file).toString('base64'));
   await check(p,channel);
  }finally{await browser.close()}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 fs.writeFileSync(out+'/surfaces.json',JSON.stringify(report,null,2));
})().catch(e=>{console.error(e,errors,external);process.exitCode=1})
