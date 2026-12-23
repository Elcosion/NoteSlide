'use strict';
// Local, synthetic project only. Never opens an existing user document.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {pathToFileURL}=require('node:url'),zip=require('../src/vendor/fflate.js');
const base=path.resolve('output/v5.0');
fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,'talks-'));
const file=f=>path.join(dir,f);
console.log('Work',dir);
function verifySlides(data){
  const z=zip.unzipSync(data);
  const keys=Object.keys(z).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).sort();
  assert.deepEqual(keys.map(k=>zip.strFromU8(z[k]).match(/(?:Alpha|Bravo|Charlie)/)?.[0]),['Charlie','Alpha']);
}
async function smoke(channel){
  const c=await chromium.launchPersistentContext(file(channel),{channel,offline:true,headless:true,viewport:{width:1500,height:900}});
  const p=c.pages()[0],errors=[];
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>{console.error(e.stack);errors.push(e.message)});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,150))});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  const menu=async id=>{await p.click('#fileMenu');await p.click('#'+id)};
  try{
    await p.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await p.waitForSelector('body[data-ready]');
    await p.evaluate(async()=>{
      const slides=['Alpha','Bravo','Charlie'].map(title=>({layout:'blank',title,cards:[{body:'Synthetic study'}],notes:title+' notes'}));
      project=await globalThis.Headless.compile({slides},null);current=0;redraw();
    });
    await menu('manageVariants');
    await p.fill('#variantName','短版');
    await p.locator('.talkList input').nth(1).uncheck();
    await p.locator('.talkList [title=上移]').nth(2).click();
    await p.locator('.talkList [title=上移]').nth(1).click();
    await p.click('#variantSave');
    const order=()=>p.locator('#pages .thumb:visible .thumbHead strong').allTextContents();
    assert.deepEqual(await order(),['Charlie','Alpha']);
    await p.keyboard.press('Control+g');
    assert.deepEqual(await p.locator('#overview .overviewItem').evaluateAll(nodes=>nodes.map(n=>n.dataset.index)),['2','0']);
    await p.keyboard.press('ArrowRight');await p.keyboard.press('Delete');
    assert.equal(await p.evaluate(()=>project.slides.length),3);
    assert.equal(await p.locator('#overview .overviewItem').count(),1);
    await p.keyboard.press('Control+z');await p.keyboard.press('Escape');
    assert.deepEqual(await order(),['Charlie','Alpha']);
    await p.click('#next');assert.equal(await p.evaluate(()=>current),0);
    await p.click('#prev');assert.equal(await p.evaluate(()=>current),2);
    await p.click('#variantSwitch');await p.locator('#variantPicker button').first().click();
    assert.deepEqual(await order(),['Alpha','Bravo','Charlie']);
    await p.click('#variantSwitch');await p.locator('#variantPicker button').nth(1).click();
    await p.keyboard.press('F5');
    await p.waitForFunction(()=>isPresenting()&&$('showCurrent').textContent.includes('Charlie'));
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(()=>$('showCurrent').textContent.includes('Alpha'));
    await p.keyboard.press('Escape');await p.waitForFunction(()=>!isPresenting());
    const pptx=await p.evaluate(async()=>new Uint8Array(await powerPointBytes()).toBase64());
    verifySlides(Buffer.from(pptx,'base64'));
    const deck=await p.evaluate(()=>archive.pack(project).toBase64());
    fs.writeFileSync(file(channel+'.noteslide'),Buffer.from(deck,'base64'));
    await menu('historyFiles');await p.fill('#milestoneName','会前样稿');await p.click('#saveMilestone');
    await p.waitForSelector('#historyGrid .historyMini');
    assert.equal(await p.locator('.historyMini').count(),3);
    await p.keyboard.press('Escape');
    await p.evaluate(()=>{
      project.slides[0].notes='retain';project.slides[2].notes='changed';
    });
    await menu('historyFiles');await p.locator('#historyGrid button').nth(2).click();
    await p.click('#historyPage');
    const notes=()=>p.evaluate(()=>project.slides.map(s=>s.notes));
    await p.waitForFunction(()=>project.slides[2].notes==='Charlie notes');
    assert.deepEqual(await notes(),['retain','Bravo notes','Charlie notes']);
    await p.keyboard.press('Control+z');
    assert.deepEqual(await notes(),['retain','Bravo notes','changed']);
    assert.deepEqual(errors,[]);
    console.log(channel,'two-slide order, talk, PPTX, milestone restore/undo OK');
  }catch(e){console.log(await p.evaluate(()=>[$('status')?.textContent,$('timelineStatus')?.textContent]));throw e}
  finally{await c.close()}
}
function desktop(channel){
  const env={...process.env,TEMP:dir,TMP:dir};
  for(const key of ['APPDATA','LOCALAPPDATA','USERPROFILE'])fs.mkdirSync(env[key]=file(key));
  const exe=path.resolve('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe');
  const result=cp.spawnSync(exe,['--cli','render',file(channel+'.noteslide'),'--variant','短版','--pptx',file('short.pptx'),'--pdf',file('short.pdf'),'--handout',file('handout.pdf')],{cwd:dir,env,encoding:'utf8',timeout:60000,windowsHide:true});
  assert.equal(result.status,0,result.stdout+result.stderr);
  assert.equal(JSON.parse(result.stdout).slideCount,2);
  verifySlides(fs.readFileSync(file('short.pptx')));
  for(const f of ['short.pdf','handout.pdf'])assert.equal(fs.readFileSync(file(f)).subarray(0,4).toString(),'%PDF');
  console.log('CLI --variant PDF, handout, PPTX OK');
}
(async()=>{
  const browsers=process.argv.slice(2);
  for(const channel of browsers.length?browsers:['chrome','msedge'])await smoke(channel);
  desktop(browsers[0]||'chrome');
})().catch(e=>{console.error(e);process.exitCode=1});
