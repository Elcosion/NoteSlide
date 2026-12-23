'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {pathToFileURL}=require('node:url'),{chromium,_electron}=require('playwright'),zip=require('../src/vendor/fflate.js');
const base=path.resolve('output/v5.0');
fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,'share-')),file=f=>path.join(dir,f);
const exe=path.resolve('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe');
console.log(dir);
const env={...process.env,TEMP:dir,TMP:dir,USERPROFILE:dir,HOME:dir,APPDATA:dir,LOCALAPPDATA:dir};
const failures=[];
function watch(p){
 p.on('pageerror',e=>failures.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))failures.push(r.url())});
 p.on('console',m=>{if(m.type()==='error')failures.push(m.text().slice(0,180))});
 p.setDefaultTimeout(8000);
}
async function exercise(p,html){
 const raw=fs.readFileSync(html,'utf8');
 assert.doesNotMatch(raw,/SECRET44|contenteditable|noteSlideHost|file:\/\/|<textarea|<input|<iframe|<script src=/i);
 assert.match(raw,/33\.4 ps/);
 assert.ok([...raw.matchAll(/data:image\/svg\+xml;base64,([\w+/=]+)/g)].some(m=>Buffer.from(m[1],'base64').toString().includes('@keyframes')));
 await p.goto(pathToFileURL(html).href);
 const key=s=>p.keyboard.press(s);
 assert.equal(await p.locator('#screen>.sheet').count(),5);
 await key('ArrowRight');
 const waiting=p.locator('#screen>.sheet:visible .waiting');
 const count=await waiting.count();assert.ok(count>=2);
 await key('ArrowRight');assert.ok(await waiting.count()<count);
 await p.waitForTimeout(250);
 const slot=p.locator('#screen>.sheet:visible .slot').first();
 await slot.click();assert.equal(await p.locator('#zoom').count(),1);await key('Escape');
 await p.mouse.move(560,400);await p.mouse.down();await p.mouse.move(740,410,{steps:8});await p.waitForTimeout(400);await p.mouse.up();
 assert.equal(await p.locator('.ink path').count(),1);
 await key('Control+z');assert.equal(await p.locator('.ink path').count(),0);
 await p.mouse.down();await p.waitForTimeout(470);assert.ok(await p.isVisible('#lens'));await p.mouse.up();
 assert.equal(await p.locator('#count').innerText(),'2 / 5');
 for(const k of ['p','l']){await key(k);await p.mouse.move(420+(k==='p'?0:30),250);assert.ok(await p.isVisible('#halo'))}
 await key('l');await key('g');await p.click('#tile2');assert.equal(await p.locator('#count').innerText(),'3 / 5');
 await p.mouse.wheel(0,300);await p.waitForFunction(()=>document.querySelector('#count').textContent==='4 / 5');
 await p.bringToFront();
 await p.evaluate(()=>document.addEventListener('fullscreenerror',()=>console.log('fullscreen error')));
 await key('f');await p.waitForFunction(()=>!!document.fullscreenElement);await key('f');
 assert.deepEqual(failures,[]);
}
async function editor(channel){
 const desktop=channel==='desktop';
 const c=desktop?await _electron.launch({executablePath:exe,args:['--headless-test','--user-data-dir='+file('desktop')],env}):
  await chromium.launchPersistentContext(file(channel),{channel,headless:true,offline:true,viewport:{width:1440,height:900},acceptDownloads:true});
 const p=desktop?await c.firstWindow():c.pages()[0];watch(p);
 try{
   if(desktop)await c.evaluate(({dialog},name)=>{dialog.showSaveDialog=async()=>({filePath:name,canceled:false})},file('synthetic.noteslide'));
   else await p.goto(pathToFileURL(path.resolve('dist/index.html')).href);
   await p.waitForSelector('body[data-ready]');
   await p.evaluate(()=>{
     const s=project.slides[1];
     project.slides[0].notes='SECRET44-private';
     s.revealEnabled=true;
     const b=Object.values(s.cards)[0].blocks.find(n=>n.imageAssetId);
     b.imageCrop={left:.1,top:.1,right:.1,bottom:.1};
     project.dataBindings={resolution:{formattedValue:'33.4 ps',rawValue:33.4,sourcePath:'C:/SECRET44-source/result.json',jsonPathOrCell:'res'}};
     project.slides[4].elements.find(n=>n.role==='thanks-subtitle').doc=rich('Result {{resolution}}');
     const backup=structuredClone(project.slides[4]);Bento.rekey(backup);backup.isBackup=true;
     backup.elements.find(n=>n.role==='thanks-title').doc=rich('SECRET44-backup');
     project.slides.push(backup);redraw();
   });
   if(desktop){
     await p.keyboard.press('Control+s');await p.waitForFunction(()=>!!host.sourcePath());
   }
   const dest=file(channel+'.html');
   for(const id of ['exportPlayer','extractAssets']){
     const downloaded=desktop?null:p.waitForEvent('download');
     if(id==='exportPlayer'){
       await p.click('#chooseFormat');await p.click('[data-format="exportPlayer"]');
     }else{
       await p.click('#fileMenu');await p.click('#exportOptions');await p.click('#extractAssets');
     }
     if(downloaded)await (await downloaded).saveAs(id==='exportPlayer'?dest:file(channel+'.zip'));
     await p.waitForFunction(()=>host.idle());
   }
   if(desktop){
     await p.click('#chooseFormat');await p.click('[data-format="pdf"]');await p.waitForFunction(()=>host.idle());
     const folder=file('synthetic_导出');
     for(const name of ['NoteSlide_present.html','synthetic.pdf','资产/outline.txt','资产/formulas.tex'])assert.ok(fs.statSync(path.join(folder,name)).size>0);
     console.log('desktop export OK');
   }else{
     const assets=zip.unzipSync(fs.readFileSync(file(channel+'.zip')));
     assert.ok(Object.keys(assets).some(n=>n.endsWith('.csv')));
     assert.ok(Object.keys(assets).filter(n=>n.endsWith('.svg')).length>=7);
     assert.match(zip.strFromU8(assets['formulas.tex']),/sigma/);
     await exercise(p,dest);
     console.log(channel,'OK');
   }
 }catch(e){console.log(await p.evaluate(()=>document.querySelector('#status')?.textContent),failures);throw e}
 finally{await c.close()}
}
function cli(args,ok=true){
 const r=cp.spawnSync(exe,['--cli',...args],{windowsHide:true,env,encoding:'utf8',timeout:45000});
 const result=JSON.parse(r.stdout);if(result.ok!==ok)console.log(result);
 assert.equal(r.status,ok?0:1);assert.equal(result.ok,ok);return result;
}
(async()=>{
 for(const channel of process.argv.slice(2).length?process.argv.slice(2):['chrome','msedge','desktop'])await editor(channel);
 const src=file('synthetic.noteslide'),out=file('public.noteslide');
 if(fs.existsSync(src)){
   const bad=cli(['audit-public',src],false);
   assert.ok(bad.issues.length);
   cli(['sanitize',src,'-o',out]);cli(['audit-public',out]);
   cli(['render',src,'--html-player',file('cli.html'),'--pdf',file('cli.pdf')]);
   assert.doesNotMatch(fs.readFileSync(file('cli.html'),'utf8'),/SECRET44/);
   console.log('CLI audit reject + accept, sanitize, HTML and PDF OK');
 }
 assert.deepEqual(failures,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
