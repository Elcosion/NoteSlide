'use strict';
// Exercise actual downloads and main-process writes on the isolated tutorial.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium,_electron}=require('playwright');
const dist=path.resolve('dist/index.html');
const exe=path.resolve(process.env.NOTESLIDE_EXE||'release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe');
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const base=path.resolve('output/v5.0'),output=path.resolve('artifacts/v5.0');
fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,'player-names-'));
const report={distSha256:sha(dist),executableSha256:sha(exe),cases:[],total:12};

async function setup(p,scenario){
  await p.waitForFunction(()=>document.body.dataset.ready&&host.idle()&&pages[1]);
  await p.evaluate(async()=>{completeDeck();await host.hydrate();await document.fonts.ready});
  const backup=scenario==='backup-cover';
  if(!backup)await p.evaluate(()=>deletePages());
  const role=backup?'cover-title':'page-title',value=backup?'PRIVATEX-COVER':'PRIVATEX-HIDDEN';
  const fields=p.locator('#deck .active .field');
  const index=await fields.evaluateAll((els,r)=>els.findIndex(e=>e.binding?.model.role===r),role);
  assert(index>=0,role);
  await fields.nth(index).click();
  await p.keyboard.press('Control+a');
  await p.keyboard.insertText(value);
  await p.keyboard.press('Escape');
  if(backup)await p.check('#backup');
  else await p.uncheck('#titleVisible');
  await p.waitForFunction(()=>host.idle());
  const state=await p.evaluate(()=>({title:project.meta.title,slide:project.slides[0],file:host.sourcePath()}));
  assert.equal(state.title,value);
  assert(!state.file);
  if(backup)assert(state.slide.isBackup);
  else assert(state.slide.hiddenHeader.some(n=>n.role==='page-title'));
}

async function run(platform,scenario){
  const desktop=platform==='electron',sub=path.join(dir,platform+'-'+scenario);
  fs.mkdirSync(sub);
  const file=n=>path.join(sub,n),saved=file('PRIVATEX-SOURCE.noteslide');
  const env={...process.env,TEMP:sub,TMP:sub,USERPROFILE:sub,HOME:sub,APPDATA:sub,LOCALAPPDATA:sub};
  const c=desktop?await _electron.launch({executablePath:exe,args:['--headless-test','--user-data-dir='+file('profile')],env}):
    await chromium.launchPersistentContext(file('profile'),{channel:platform,offline:true,headless:true,timeout:15000,acceptDownloads:true,viewport:{width:1480,height:920}});
  const errors=[];
  try{
    const p=desktop?await c.firstWindow():c.pages()[0];
    p.setDefaultTimeout(12000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))});
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url().slice(0,180))});
    if(desktop)await c.evaluate(({app,dialog},{sub,saved})=>{
      app.setPath('downloads',sub);
      dialog.showSaveDialog=async()=>({filePath:saved,canceled:false});
      dialog.showMessageBox=async()=>({response:2});
    },{sub,saved});
    else await p.goto(pathToFileURL(dist).href);
    await setup(p,scenario);
    for(const source of ['unsaved','saved']){
      if(source==='saved'){
        const download=desktop?null:p.waitForEvent('download');
        await p.keyboard.press('Control+s');
        if(download){
          await (await download).saveAs(saved);
          await p.waitForFunction(()=>host.idle());
          await p.setInputFiles('#importFile',saved);
        }
        await p.waitForFunction(()=>host.idle()&&host.sessionInfo().documentName==='PRIVATEX-SOURCE.noteslide');
        assert(fs.statSync(saved).size>0);
        if(desktop)assert.equal(await p.evaluate(()=>host.sourcePath()),saved);
      }
      const download=desktop?null:p.waitForEvent('download');
      await p.click('#chooseFormat');
      await p.click('[data-format="exportPlayer"]');
      let filename,actual;
      if(download){
        const d=await download;
        filename=d.suggestedFilename();
        actual=file(source+'.html');
        await d.saveAs(actual);
      }else{
        const folder=source==='saved'?file('PRIVATEX-SOURCE_导出'):sub;
        await p.waitForFunction(()=>host.idle()&&document.querySelector('#outputToast .outputName'));
        const names=fs.readdirSync(folder).filter(n=>n.endsWith('.html'));
        assert.equal(names.length,1);
        filename=names[0];actual=path.join(folder,filename);
        assert.equal(await p.locator('#outputToast .outputName').getAttribute('title'),filename);
      }
      await p.waitForFunction(()=>host.idle());
      const html=fs.readFileSync(actual,'utf8');
      const nameLeaks=(filename.match(/PRIVATEX/gi)||[]).length,bodyLeaks=(html.match(/PRIVATEX/gi)||[]).length;
      const visibleBody=html.includes('拖住便签顶边，移到另一张卡的边缘分栏');
      assert.equal(filename,'NoteSlide_present.html');
      assert.equal(nameLeaks,0);assert.equal(bodyLeaks,0);assert(visibleBody);
      report.cases.push({platform,source,scenario,filename,bytes:Buffer.byteLength(html),nameLeaks,bodyLeaks,visibleBody});
      console.log(platform,scenario,source,filename,'OK');
    }
    assert.deepEqual(errors,[]);
  }finally{await c.close()}
}
(async()=>{
  console.log(dir);
  for(const platform of ['chrome','msedge','electron'])
    for(const scenario of ['backup-cover','hidden-title'])await run(platform,scenario);
  assert.equal(sha(dist),report.distSha256);assert.equal(sha(exe),report.executableSha256);
  report.passed=report.cases.length;
  assert.equal(report.passed,report.total);
  fs.mkdirSync(output,{recursive:true});
  fs.writeFileSync(path.join(output,'player_names.json'),JSON.stringify(report,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1});
