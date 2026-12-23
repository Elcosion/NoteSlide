'use strict';
// All files, app state and input images are synthetic. Repeated runs always
// generate to a fresh directory; the public export itself is create-only.
const {chromium,_electron}=require('playwright'),path=require('node:path'),fs=require('node:fs'),cp=require('node:child_process');
const assert=require('node:assert/strict'),zip=require('../src/vendor/fflate.js');
const root=path.resolve('output/v4.0/privacy'),art=path.resolve('artifacts/v4.0');
for(const p of [root,art])fs.mkdirSync(p,{recursive:true});
const exe=path.resolve(process.env.NOTESLIDE_EXE||'release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const cwd=fs.mkdtempSync(path.join(root,'run-'));
const file=n=>path.join(cwd,n),artifact=n=>path.join(art,n);
const env={...process.env,USERPROFILE:file('user'),LOCALAPPDATA:file('local'),APPDATA:file('app'),TMP:file('temp'),TEMP:file('temp')};
for(const p of [env.USERPROFILE,env.APPDATA,env.LOCALAPPDATA,env.TEMP])fs.mkdirSync(p,{recursive:true});
const read=p=>fs.readFileSync(p),write=(p,s)=>fs.writeFileSync(p,s);
const py=src=>cp.execFileSync(process.env.PYTHON||'python',['-c',src],{cwd,windowsHide:true,encoding:'utf8'});
const raw=(...args)=>cp.spawnSync(exe,['--cli',...args],{env,cwd,timeout:60000,encoding:'utf8',windowsHide:true});
function cli(...args){
  const r=raw(...args);assert.equal(r.status,0,r.stdout||r.stderr);
  return JSON.parse(r.stdout);
}
const source=file('Synthetic.noteslide'),dest=file('sanitized_public.noteslide');
function setup(){
  py(String.raw`
from PIL import Image, ImageDraw
img=Image.new("RGB",(1024,768),(255,0,255))
d=ImageDraw.Draw(img)
d.rectangle((128,96,895,671),"white")
for x in range(215,865,100):d.line((x,140,x,576),"#E0E6EE",2)
for y in range(176,578,100):d.line((215,y,840,y),"#E0E6EE",2)
d.line([(215,140),(215,576),(840,576)],"#172F54",4)
d.line([(215,576),(415,457),(615,338),(815,219)],"#007AFF",9)
for x,y in [(215,576),(415,457),(615,338),(815,219)]:d.ellipse((x-10,y-10,x+10,y+10),"#007AFF")
exif=Image.Exif();exif[315]="HIDDEN_EXIF";img.save("trace.png",exif=exif)
Image.new("RGB",(9,8),"red").save("orphan.png")
`);
  const s={layout:'blank',title:'合成信号在不同时间窗中的变化',subtitle:'方法演示 · 模拟数据',notes:'HIDDEN_STAGE_NOTES',cards:[
    {title:'采样曲线',image:'trace.png',imageCrop:{left:.125,right:.125,top:.125,bottom:.125},annotations:[{type:'rect',x:.4,y:.31,w:.2,h:.22,color:'#E45124'}]},
    {title:'模拟读数',table:[['时间窗','幅值'],['1 s','0.25'],['2 s','0.50'],['3 s','0.75']],body:'归一化幅值 $A(t)=t/4$'}
  ]};
  write(file('input.json'),JSON.stringify({meta:{title:'合成信号'},slides:[s,{layout:'blank',title:'HIDDEN_BACKUP',isBackup:true,cards:[{body:'备用'}]}]}));
  cli('build','input.json','-o',source);
  const z=zip.unzipSync(read(source)),d=JSON.parse(zip.strFromU8(z['project.json']));
  d.meta.author='HIDDEN_AUTHOR';d.meta.sourcePath='D:/example/HIDDEN_FILENAME';d.meta.custom='PRIVATE_METADATA';
  const a=Object.values(d.assets)[0];
  d.assets.orphan={...a,id:'orphan',filename:'unused.png',src:'assets/orphan.png'};
  z['assets/orphan.png']=read(file('orphan.png'));
  z['project.json']=zip.strToU8(JSON.stringify(d));
  write(source,zip.zipSync(z,{level:0}));
  const before=read(source);
  const {audit}=cli('sanitize',source,'-o',dest);
  assert.equal(raw('sanitize',source,'-o',source).status,1);
  assert.equal(raw('sanitize',source,'-o',dest).status,1);
  assert.deepEqual(read(source),before);
  for(const key of ['notes','backups','crops','paths','metadata','orphans','author'])assert(audit.before[key]>=1,key);
  for(const v of Object.values(audit.after))assert.equal(v,0);
  const report=JSON.parse(py(String.raw`
from PIL import Image
from zipfile import ZipFile
from io import BytesIO
import json, hashlib
def digest(path):return hashlib.sha256(open(path,'rb').read()).hexdigest()
def stats(path):
 with ZipFile(path) as z:
  names=[n for n in z.namelist() if n.startswith("assets/")]
  data=b''.join(z.read(k) for k in z.namelist())
  im=Image.open(BytesIO(z.read([n for n in names if not n.endswith("orphan.png")][0])))
  return dict(sha256=digest(path),images=len(names),size=list(im.size),exifTags=len(im.getexif()),privatePixels=im.convert("RGB").getcolors(2**20) and sum(n for n,c in im.convert("RGB").getcolors(2**20) if c==(255,0,255)),markers=[k for k in ["HIDDEN_STAGE_NOTES","HIDDEN_BACKUP","HIDDEN_AUTHOR","HIDDEN_FILENAME","PRIVATE_METADATA","HIDDEN_EXIF","localPath","imageSource","orphan.png"] if k.encode() in data])
a=stats("Synthetic.noteslide");b=stats("sanitized_public.noteslide")
assert a["exifTags"] and a["privatePixels"]>0 and len(a["markers"])==9
assert b["size"]==[768,576] and b["exifTags"]==b["privatePixels"]==0 and not b["markers"] and b["images"]==1
print(json.dumps(dict(before=a,after=b)))
`));
  const inspected=cli('inspect',dest);
  assert.equal(inspected.slideCount,1);
  const image=inspected.slides[0].cards[0].blocks.find(b=>b.type==='image');
  assert.equal(image.crop,undefined);
  assert(Math.abs(image.annotations[0].x-(.4-.125)/.75)<.0001);
  const evidence={...audit,sourceUnchanged:true,overwriteRejected:true,croppedAnnotationRemapped:true,independentPixelCheck:report};
  write(artifact('sanitize_audit.json'),JSON.stringify(evidence,null,2));
  fs.copyFileSync(dest,artifact('sanitized_public.noteslide'));
  console.log('Sanitize verified',JSON.stringify(evidence));
}
function monitor(p){
  p.setDefaultTimeout(8500);
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.log('page error',e.message)});
  p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url().slice(0,120))});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160))});
  return errors;
}
async function favorites(p){
  const save=async(selector,name,button='#saveMaterial')=>{
    console.log('save',name);
    await p.locator(selector).first().click({button:'right'});
    await p.click(button);
    await p.fill('#entryName',name);await p.fill('#entryTags','模拟信号');
    await p.click('#entrySave');
    await p.waitForFunction(()=>host.idle());
  };
  await save('#deck .active .slot','线性采样曲线');
  await save('#deck .active .cell','时间窗和幅值');
  await save('#deck .active .math','归一化幅值公式');
  await save('#deck .active .card .field','曲线与标注');
  await save('#pages .thumb','信号演示整页','#pageFavorite');
  await p.click('#materialLibrary');
  await p.waitForFunction(()=>document.querySelectorAll('#materialDrawer [data-kind]').length===5);
  await p.screenshot({path:artifact('personal_library.png')});
  await p.fill('#materialDrawer input','幅值公式');
  assert.equal(await p.locator('#materialDrawer [data-kind]').count(),1);
  await p.click('#closeLibrary');
}
async function desktop(){
  const profile=file('profile');
  for(const pass of [1,2]){
    const app=await _electron.launch({executablePath:exe,args:['--user-data-dir='+profile,'--headless-test',source],env,timeout:30000});
    try{
      const p=await app.firstWindow(),errors=monitor(p);
      await app.evaluate(({BrowserWindow,dialog})=>{BrowserWindow.getAllWindows()[0].setContentSize(1450,898);dialog.showMessageBox=async()=>({response:2})});
      await p.waitForFunction(()=>document.body.dataset.ready&&project.slides.length===2);
      if(pass===1){
        await p.click('#fileMenu');await p.click('#sanitize');await p.waitForSelector('#publicAudit');
        await p.screenshot({path:artifact('sanitize_dialog.png')});
        await p.keyboard.press('Escape');
        await favorites(p);
      }else{
        await p.click('#newTab');await p.waitForFunction(()=>project.slides.length===1);
        for(const kind of ['page','card','image','formula','table']){
          console.log('insert',kind);
          await p.click('#materialLibrary');
          const row=p.locator('#materialDrawer [data-kind="'+kind+'"]');
          if(kind==='image')await row.dragTo(p.locator('#deck .active'),{targetPosition:{x:400,y:214}});
          else await row.click();
          await p.waitForFunction(()=>host.idle()&&past.length>0);
          assert(await p.evaluate(k=>k==='page'?project.slides.length===2:allCards(slide()).some(b=>k==='image'?b.imageAssetId&&b.annotations?.length:k==='formula'?b.doc?.blocks.some(x=>x.runs.some(r=>r.type==='math')):b.type===k),kind));
          await p.keyboard.press('Control+z');await p.waitForFunction(()=>past.length===0);
        }
      }
      assert.deepEqual(errors,[]);
    }finally{await app.close()}
  }
  assert.equal(JSON.parse(read(path.join(profile,'library/index.json'))).length,5);
  console.log('Desktop persistence, insertion and Undo OK.');
}
async function web(){
  const browser=await chromium.launchPersistentContext(file('chrome'),{channel:'chrome',offline:true,acceptDownloads:true,timeout:18000});
  try{
    const p=await browser.newPage(),errors=monitor(p);
    await p.goto(require('node:url').pathToFileURL(path.resolve('dist/index.html')).href);
    await p.waitForFunction(()=>document.body.dataset.ready);
    await p.locator('#pages .thumb').first().click({button:'right'});
    await p.click('#pageFavorite');await p.click('#entrySave');await p.waitForFunction(()=>host.idle());
    await p.reload();await p.waitForFunction(()=>document.body.dataset.ready);
    await p.click('#materialLibrary');await p.click('#materialDrawer [data-kind="page"]');
    await p.waitForFunction(()=>host.idle()&&past.length>0);
    await p.keyboard.press('Control+z');
    await p.click('#fileMenu');await p.click('#sanitize');
    const downloaded=p.waitForEvent('download');await p.click('#makePublic');
    const bytes=read(await (await downloaded).path());
    const doc=JSON.parse(zip.strFromU8(zip.unzipSync(bytes)['project.json']));
    assert(doc.slides.every(s=>!s.notes&&!s.isBackup));assert.deepEqual(errors,[]);
    console.log('Chrome IndexedDB reload + copy verified offline.');
  }finally{await browser.close()}
}
(async()=>{console.log(cwd);setup();if(!process.env.CLI_ONLY){await desktop();await web()}})().catch(e=>{console.error(e);process.exitCode=1});
