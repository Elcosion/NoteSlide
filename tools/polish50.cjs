'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,_electron}=require('playwright');
const output='artifacts/v5.0/',base=fs.mkdtempSync(path.resolve('output/v5.0/polish-'));
const desktop=path.resolve('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe');
const rows=[],errors=[];
async function measure(platform){
  const win=platform==='electron',dir=path.join(base,platform);
  fs.mkdirSync(dir);
  const app=win?await _electron.launch({executablePath:desktop,args:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--headless-test','--user-data-dir='+dir+'/app'],
    env:{...process.env,APPDATA:dir,LOCALAPPDATA:dir,USERPROFILE:dir,HOME:dir,TEMP:dir,TMP:dir}}):
    await chromium.launchPersistentContext(dir,{channel:platform,offline:true,headless:true});
  try{
    const p=win?await app.firstWindow():app.pages()[0];
    p.setDefaultTimeout(12000);
    async function capture(name){
      const file=path.join(dir,name+'.png');
      if(win)fs.writeFileSync(file,await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG()));
      else await p.screenshot({path:file});
    }
    p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
    if(!win)await p.goto(require('node:url').pathToFileURL(path.resolve('dist/index.html')).href);
    await p.waitForSelector('#fileMenu');
    for(const [width,height] of [[1366,768],[1536,864],[1920,1080]]){
      await p.setViewportSize({width,height});
      await p.click('#fileMenu');
      await p.waitForTimeout(350);
      const result=await p.evaluate(()=>{
        const box=id=>document.getElementById(id).getBoundingClientRect();
        const menu=document.getElementById('filePanel');
        return {width:innerWidth,height:innerHeight,menu:[menu.scrollHeight,menu.clientHeight],menuTop:box('filePanel').top,menuEdge:box('filePanel').bottom,
          pdfGap:box('pngGroup').left-box('pdfGroup').right,aiGap:box('quickAI').left-box('pngGroup').right,panes:{}};
      });
      assert.equal(result.width,width);assert.equal(result.height,height);
      if(width===1366&&!win)await capture('menu');
      await p.keyboard.press('Escape');await p.click('#settings');
      for(const id of ['general','data','about','ai','expanded']){
        await p.locator(id==='expanded'?'.aiPrefs summary':'#'+id+'Tab').evaluate(el=>el.click());
        await p.waitForTimeout(230);
        result.panes[id]=await p.evaluate(()=>{
          const d=document.querySelector('#settingsDialog'),t=d.querySelector('[role=tabpanel]:not([hidden])');
          return [t.scrollHeight,t.clientHeight,d.scrollHeight,d.clientHeight];
        });
        if(width===1366&&!win)await capture(id);
      }
      await p.click('.aiPrefs summary');await p.click('#settingsClose');
      rows.push({platform,...result});console.log(JSON.stringify(rows.at(-1)));
    }
    await p.click('#fileMenu');await p.click('#blank');
    await p.waitForFunction(()=>pages.length===1&&host.idle());
    const surface=await p.evaluate(()=>project.theme.surface.presetId);
    console.log(platform,surface);
    if(!process.argv.includes('--baseline'))assert.equal(surface,'apple-light');
  }finally{
    if(win)await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
}
(async()=>{
  console.log(base);
  for(const platform of process.argv.includes('--baseline')?['electron']:['electron','chrome','msedge'])await measure(platform);
  assert.deepEqual(errors,[]);
  if(process.argv.includes('--baseline'))return;
  for(const r of rows){
    assert(r.menu[0]<=r.menu[1]&&r.menuTop>=0&&r.menuEdge<=r.height&&r.pdfGap>=0&&r.pdfGap<=6&&r.aiGap>r.pdfGap);
    for(const [name,[sh,ch,sd,cd]] of Object.entries(r.panes))assert(sh<=ch&&sd<=cd,r.platform+' '+r.width+' '+name);
  }
  fs.writeFileSync(output+'polish_ui.json',JSON.stringify({rows,errors,blank:'apple-light'},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
