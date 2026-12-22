'use strict';
const {chromium,_electron}=require('playwright');
const {resolve,join}=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {zipSync,unzipSync}=require('../src/vendor/fflate.js');
process.chdir(resolve(__dirname,'..'));
const work=resolve('output/v3.2/regression'),art=work;
for(const dir of [work,art]) fs.mkdirSync(dir,{recursive:true});
const exe=resolve('release/NoteSlide-win32-x64-3.2.0/NoteSlide.exe'),profile=join(work,'profile-'+Date.now());
const demo=join(art,'cee_demo.noteslide'),edited=join(art,'m1b_edited.noteslide');
const log=[],errors=[], external=[];
const active='#deck .active ';
const all=['cover-minimal','three-column-cards','two-figure-compare','single-figure-conclusion',
 'four-metrics','four-grid','six-grid','wide-figure-two-notes','side-figure-notes','summary-split'];
function report(...args){console.log(...args);log.push(args)}
const json=(name,data)=>fs.writeFileSync(join(work,name+'.json'),JSON.stringify(data,null,2));
function watch(p){
  p.setDefaultTimeout(6000);
  p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url())) external.push(r.url().slice(0,100))});
  p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  p.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,120));errors.push(m.text().slice(0,120))}});
}
async function ready(p){
  await p.waitForSelector('body[data-ready]');
  await p.evaluate(async()=>{completeDeck();await host.hydrate();await document.fonts.ready;await Promise.all([...$('deck').querySelectorAll('img')].map(i=>i.decode()));pages.forEach(check)});
}
const state=p=>p.evaluate(async()=>{await host.hydrate();return archive.state().doc});
async function desktop(file,fn,response=2){
  const ea=await _electron.launch({executablePath:exe,args:['--headless-test','--user-data-dir='+profile,...(file?[file]:[])],timeout:20000});
  try{
    const info=await ea.evaluate(({app,dialog},response)=>{
      globalThis.calls=[];
      globalThis.answer=response;
      dialog.showSaveDialog=async(win,o)=>{calls.push(o.title);return {filePath:globalThis.outPath,canceled:!globalThis.outPath}};
      dialog.showOpenDialog=async()=>({filePaths:[globalThis.inputPath],canceled:false});
      dialog.showMessageBox=async(win,o)=>{calls.push(o.message);return {response:globalThis.answer}};
      return [app.getPath('userData'),process.versions.electron,process.pid];
    },response);
    assert.equal(info[0],profile);
    report('Electron',info[1],'PID',info[2],file||'launch');
    const p=await ea.firstWindow();
    watch(p);
    await ea.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setContentSize(1600,980);w.showInactive()});
    await ready(p);
    assert(await p.evaluate(()=>host.desktop&&typeof require==='undefined'&&typeof process==='undefined'));
    const prefs=await ea.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();return [w.contextIsolation,w.nodeIntegration,w.sandbox]});
    assert.deepEqual(prefs,[true,false,true]);
    await fn(p,ea);
  }finally{
    await ea.evaluate(()=>{globalThis.answer=2}).catch(()=>{});
    await ea.close();
  }
}
const destination=(ea,path)=>ea.evaluate((_,v)=>{globalThis.outPath=v},path);
async function write(p,ea,path,as=false){
  await destination(ea,path);
  const count=await ea.evaluate(()=>calls.length);
  await p.keyboard.press(as?'Control+Shift+s':'Control+s');
  await p.waitForFunction(()=>!document.querySelector('main').inert&&$('local').textContent==='已保存');
  assert(fs.existsSync(path));
  return (await ea.evaluate(()=>calls.length))-count;
}
async function proof(p,ea,name){
  const target=join(art,'m1b_'+name+'.pdf');
  await destination(ea,target);
  await p.evaluate(async()=>{await document.fonts.ready;pages.forEach(check)});
  assert.deepEqual(await p.locator('#deck .overflow').allTextContents(),[]);
  await p.click('#preview');
  await p.waitForSelector('body.preview');
  await p.evaluate(()=>{Object.assign($('viewport').style,{width:'1280px',height:'720px'});fit()});
  const fields=await p.evaluate(()=>pages.map(page=>({
    fields:[...page.querySelectorAll('.field')].map(el=>el.textContent),
    ids:[...page.querySelectorAll('img')].map(img=>byCard(img).imageAssetId)
  })));
  json(name,fields);
  for(let i=0;i<fields.length;i++){
    await p.evaluate(i=>go(i),i);
    await p.locator('#stage').screenshot({path:join(work,name+'-'+(i+1)+'.png'),scale:'css'});
  }
  await p.evaluate(()=>{$('viewport').removeAttribute('style');fit()});
  await p.click('#preview');
  await p.click('#export');
  await p.waitForFunction(()=>$('status').textContent==='PDF 已保存。',null,{timeout:25000});
  assert.equal(fs.readFileSync(target).subarray(0,4).toString(),'%PDF');
  report(name,fields.length,fs.statSync(target).size);
  const sources=await p.evaluate(async()=>{
    const rgb={};
    for(const [id,a] of Object.entries(project.assets)){
      if(a.mimeType==='image/svg+xml') continue;
      const image=new Image();image.src=a.src;await image.decode();
      const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;
      const ctx=c.getContext('2d');ctx.drawImage(image,0,0);rgb[id]=c.toDataURL().split(',')[1];
    }
    return rgb;
  });
  for(const [id,data] of Object.entries(sources)) fs.writeFileSync(join(work,id+'.png'),Buffer.from(data,'base64'));
}
async function drag(p,selector,dx,dy){
  const b=await p.locator(active+selector).first().boundingBox();
  const x=b.x+b.width*.26,y=b.y+b.height*.25;
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:5});await p.mouse.up();
}
async function paste(p,id,index){
  await p.evaluate(({id,index,svg})=>{
    const slot=pages[current].querySelectorAll('.slot')[index];
    slot.focus();
    const dt=new DataTransfer();
    if(svg) dt.setData('text/plain',svg);
    else{
      const a=sample.assets[id];
      dt.items.add(new File([Uint8Array.fromBase64(host.source(a).split(',')[1])],a.filename,{type:a.mimeType}));
      dt.setData('text/plain','不可覆盖图注');
    }
    slot.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
  },{id,index,svg:id==='wave'?fs.readFileSync('src/assets/wave.svg','utf8'):''});
  await p.waitForFunction(()=>!pending.size);
  assert(await p.evaluate(()=>!!selected.imageAssetId));
}
async function field(p,selector,text,index=0){
  const el=p.locator(active+selector).nth(index);
  await el.click();await p.keyboard.press('Control+a');await p.keyboard.insertText(text);
  assert.equal(await el.textContent(),text);
}
async function math(p,latex,display){
  await p.click('#formula');await p.fill('#latex',latex);
  await p.click(display?'#displayMode':'#inlineMode');await p.click('#saveMath');
}
async function add(p,key,title){
  await p.click('#newPage');await p.click('[data-layout="'+key+'"]');
  await field(p,'[data-key=title]',title);
}
async function edit(p,ea){
  await p.locator('.thumb').last().click();
  await add(p,'four-grid','径迹重建的四个步骤');
  const names=['构建元胞','生成径迹种子','拟合候选径迹','合并径迹段'];
  for(let i=0;i<4;i++){
    await field(p,'.card [data-key=title]',names[i],i);
    await paste(p,'cee-4-'+(i+1),i);
  }
  await drag(p,'.vertical',36,0);await drag(p,'.horizontal',0,13);
  const cfg=await p.evaluate(()=>slide().layoutConfig);
  assert(cfg.columnWeights[0]>433&&cfg.rowHeight>192);
  await add(p,'six-grid','探测器与径迹重建图集');
  const ids=['cee-2-1','cee-7-1','cee-5-1','cee-6-1','cee-6-2','cee-6-3'];
  for(let i=0;i<6;i++){
    await field(p,'.card [data-key=title]',['CEE 事例','探测器几何布局','主顶点重建','信号丝校准','漂移时间','异常点剔除'][i],i);
    await paste(p,ids[i],i);
  }
  await drag(p,'.horizontal',0,18);
  await add(p,'single-figure-conclusion','测试脉冲与拟合参数');
  await field(p,'.card [data-key=title]','脉冲波形示意图　');
  await math(p,'t\\,(\\mu\\mathrm{s})',false);
  await paste(p,'wave',0);
  await p.locator('#zoom').press('ArrowLeft');
  await p.locator('#zoom').press('PageDown');
  assert(await p.evaluate(()=>selected.imageTransform.zoom<1));
  await drag(p,'.horizontal',0,-55);
  await field(p,'.conclusion [data-key=metric]','拟合优度');
  await p.click(active+'.conclusion [data-key=body]');
  await math(p,'\\chi^2=\\sum_{i=1}^{n}\\frac{(y_i-f(t_i))^2}{\\sigma_i^2}',true);
  await p.click('[data-id=coast]');
  await p.click('#single');await p.fill('#hex','#8B45CA');await p.press('#hex','Enter');
  await p.click('#undo');assert.equal(await p.evaluate(()=>slide().footerNote.customColor),undefined);
  await p.click('#redo');assert.equal(await p.evaluate(()=>slide().footerNote.customColor),'#8B45CA');
  assert.equal(await write(p,ea,edited,true),1);
  await field(p,'.conclusion [data-key=metric]','卡方统计量');
  assert((await p.title()).startsWith('*'));
  assert.equal(await write(p,ea,edited),0);
  assert.equal((await state(p)).slides.length,12);
  assert.equal(Object.keys((await state(p)).assets).length,13);
  return state(p);
}


async function layoutsCheck(p){
  await p.click('#layout');
  assert.deepEqual(await p.locator('#newLayouts button').evaluateAll(opts=>opts.map(o=>o.dataset.layout)),all);
  await p.click('#newDialog [data-close]');
  await p.evaluate(()=>go(1));
  const orig=await p.evaluate(()=>JSON.stringify(slide().layoutConfig));
  await p.click('#layout');await p.click('[data-layout="cover-minimal"]');
  await p.click('#layout');await p.click('[data-layout="side-figure-notes"]');
  assert.equal(await p.evaluate(()=>JSON.stringify(slide().layoutConfig)),orig);
  await p.click('#mirror');await p.click('#undo');
  assert(await p.isChecked('#mirror'));
  await p.click('#copyPage');await p.click('#downPage');await p.click('#upPage');await p.click('#removePage');
  const evidence=await p.evaluate(async keys=>{
    await host.hydrate();
    const eq=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<.011);
    const expect={
      'single-figure-conclusion':[39.5,95,881,318],'four-metrics':[39.5,123,433,177],
      'four-grid':[39.5,92,433,192],'six-grid':[39.5,92,283.67,192],
      'wide-figure-two-notes':[39.5,97,881,304],'side-figure-notes':[39.5,98,519,394],
      'summary-split':[39.5,97,433,394]
    };
    const result=[];
    for(const key of keys){
      $('newPage').click();$('newLayouts').querySelector('[data-layout="'+key+'"]').click();
      if(slide().layout!==key) throw Error(key);
      const box=pages[current].querySelector('.card')?.dataset.box.split(',').map(Number);
      if(expect[key]&&!eq(box,expect[key])) throw Error(key+': '+box);
      result.push([key,box]);
      if(!coverPage(slide())){
        $('subtitle').click();$('subtitle').click();
        if(hasFooter(slide())){$('note').click();$('note').click()}
        if(hasMain(slide())) select(slide().cards[1]);
        const cards=visibleCards(slide());
        if(cards.length>1){
          if(cards.length===limits(slide())) cardAction('remove');
          cardAction('copy');cardAction('left');cardAction('right');
        }
        if($('showThanks')) $('showThanks').click();
        if($('imageTitle')) $('imageTitle').click();
        if($('captions')) $('captions').click();
      }
      $('layout').click();$('newLayouts').querySelector('[data-layout="'+(key==='six-grid'?'four-grid':'six-grid')+'"]').click();
      step();if(slide().layout!==key) throw Error('undo '+key);
      await archive.open(archive.pack());
      $('removePage').click();
    }
    return result;
  },all);
  assert.equal(evidence.length,10);
  await p.evaluate(()=>go(5));
  await p.locator('#sync').uncheck();
  await drag(p,'.horizontal',0,-15);
  assert(await p.evaluate(async()=>{const {ratios}=await archive.open(archive.pack());return ratios.size===1}));
  await p.click('#undo');await p.click('#redo');
  await p.click('#restoreLayout');
  await field(p,'.card [data-key=body]','检验行距');
  await p.click('[data-mark=italic]');await p.click('[data-list=number]');await p.click('#increase');
  assert(await p.evaluate(()=>docOf(editing).listType==='number'&&docOf(editing).fontSizePt===15.5));
  await field(p,'.card [data-key=body]','溢出'.repeat(100));
  await p.locator(active+'.overflow').first().waitFor();
  await p.click('#preview');assert(!await p.evaluate(()=>preview));
  await p.click('#fileMenu');await p.click('#demo');
  await p.waitForFunction(()=>!document.querySelector('main').inert && current===0 && !past.length && pages.length===9);
  return evidence;
}
async function web(channel,saved){
  const b=await chromium.launch({channel});
  try{
    const p=await b.newPage({offline:true,viewport:{width:1600,height:980},acceptDownloads:true});
    watch(p);
    const prompts=[];
    p.on('dialog',async d=>{prompts.push(d.message());await d.accept()});
    await p.goto(pathToFileURL(resolve('dist/index.html')).href);
    await ready(p);
    assert.equal(await p.locator('#deck .sheet').count(),9);
    assert.equal(await p.locator('#deck .overflow').count(),0);
    json(channel+'-layouts',await layoutsCheck(p));
    const load=async file=>{
      await p.setInputFiles('#importFile',file);
      await p.waitForFunction(()=>!document.querySelector('main').inert);
    };
    await load(edited);
    await p.waitForFunction(()=>pages.length===12);
    assert.deepEqual(await state(p),saved);
    await p.evaluate(()=>go(11));
    assert.equal(await p.locator(active+'.math .katex').count(),2);
    const download=p.waitForEvent('download');
    await p.click('#save');
    const file=join(work,channel+'.noteslide');
    await (await download).saveAs(file);
    assert(await p.evaluate(async()=>{
      const original=project;
      try{
        project=migrate(sample);
        const s=project.slides[0];project.slides=[s];project.assets={};
        for(let i=0;i<4094;i++){
          const id='img'+i;
          s.cards.push({...newCard(1,s.layout),imageAssetId:id});
          project.assets[id]={id,src:'data:image/png;base64,'+btoa(id),mimeType:'image/png'};
        }
        if(Object.keys(fflate.unzipSync(archive.pack())).length!==4096) return false;
        s.cards.push({...newCard(1,s.layout),imageAssetId:'extra'});
        project.assets.extra={id:'extra',src:'data:image/png;base64,QUJD',mimeType:'image/png'};
        try{archive.pack();return false}catch(e){return e.message.includes('4094')}
      }finally{project=original}
    }));
    const old=unzipSync(fs.readFileSync(edited)),next=unzipSync(fs.readFileSync(file));
    for(const key of Object.keys(old)) if(key!=='manifest.json') assert.deepEqual(old[key],next[key]);
    // A genuine >5 MiB PNG, produced deterministically in the offline browser.
    const size=await p.evaluate(async()=>{
      const c=document.createElement('canvas');c.width=1800;c.height=1280;
      const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
      let n=180;
      for(let i=0;i<im.data.length;i++){n=(Math.imul(n,1664525)+1013904223)>>>0;im.data[i]=i%4===3?255:n>>>24}
      ctx.putImageData(im,0,0);
      const png=await new Promise(ok=>c.toBlob(ok));
      await replaceImage(slide().cards[0],new File([png],'large.png',{type:'image/png'}));
      return png.size;
    });
    assert(size>5242880);
    await p.waitForFunction(()=>$('local').textContent==='已本地暂存');
    const large=await state(p);
    await p.reload();await ready(p);
    assert.deepEqual(await state(p),large);
    assert((await p.title()).startsWith('*'));
    const before=prompts.length;
    await p.click('#fileMenu');await p.click('#blank');
    await p.waitForFunction(()=>pages.length===1);
    assert.equal(prompts.length,before+1);
    await load(resolve('src/project.json'));
    await p.waitForFunction(()=>pages.length===3);
    assert.equal(Object.keys((await state(p)).assets).length,5);
    const broken=unzipSync(fs.readFileSync(demo));
    delete broken['assets/cee-2-1.png'];
    await load({name:'missing.noteslide',mimeType:'application/zip',buffer:Buffer.from(zipSync(broken))});
    await p.waitForFunction(()=>pages.length===9);
    await p.evaluate(()=>completeDeck());assert.equal(await p.locator('#deck .emptyImage').count(),1);
    const prior=await state(p);
    const corrupt=Buffer.from(fs.readFileSync(demo));corrupt[87]^=1;
    await load({name:'bad.noteslide',mimeType:'application/zip',buffer:corrupt});
    await p.waitForFunction(()=>$('status').textContent.includes('校验失败'));
    assert.deepEqual(await state(p),prior);
    await load(demo);
    await p.evaluate(()=>{window.print=()=>{window.reachedPrint=true}});
    await p.click('#export');await p.waitForFunction(()=>window.reachedPrint);
    await p.emulateMedia({media:'print'});
    assert(await p.evaluate(()=>[...document.querySelectorAll('.editOnly,.badge,header,aside,nav')].every(el=>!el.getClientRects().length)));
    await p.pdf({path:join(work,channel+'.pdf'),printBackground:true,preferCSSPageSize:true});
    report(channel,b.version(),'10 layouts, roundtrip, IndexedDB PNG bytes',size,'v1, missing, CRC, print OK');
  }finally{await b.close()}
}
async function extras(p,ea,saved){
  for(const channel of ['chrome','msedge']){
    const file=join(work,channel+'.noteslide');
    await ea.evaluate((_,path)=>{globalThis.inputPath=path},file);
    await p.keyboard.press('Control+o');
    await p.waitForFunction(channel=>document.title.startsWith(channel+'.noteslide'),channel);
    assert.deepEqual(await state(p),saved);
  }
  await p.click('#fileMenu');await p.locator('#recent button').nth(1).click();
  await p.waitForFunction(()=>document.title.startsWith('chrome.noteslide'));
  json('desktop-layouts',await layoutsCheck(p));
  await p.evaluate(()=>go(1));
  // Substitute only the clipboard source. Never overwrite the machine clipboard.
  assert(await ea.evaluate(async({clipboard})=>Array.isArray(await clipboard.read())));
  await ea.evaluate(({clipboard,ClipboardItem,nativeImage},file)=>{
    const data=nativeImage.createFromPath(file).toPNG();
    const item=new ClipboardItem({'image/png':new Blob([data],{type:'image/png'})});
    clipboard.read=async()=>[item];
  },resolve('src/assets/image6.png'));
  await p.click('#pasteImage');
  await p.waitForFunction(()=>project.assets[selected.imageAssetId]?.width===988);
  await ea.evaluate(({clipboard,ClipboardItem},file)=>{
    const type='electron application/osclipboard;format="FileNameW"';
    const item=new ClipboardItem({[type]:new Blob([Buffer.from(file+'\0','utf16le')])});
    clipboard.read=async()=>[item];
  },resolve('src/assets/wave.svg'));
  await p.evaluate(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'v',ctrlKey:true,bubbles:true})));
  await p.waitForFunction(()=>project.assets[selected.imageAssetId]?.width===2000);
  await ea.evaluate(({clipboard,ClipboardItem},file)=>{
    const type='electron application/osclipboard;format="CF_HDROP"';
    const head=Buffer.alloc(20);head.writeUInt32LE(20,0);head.writeUInt32LE(1,16);
    const item=new ClipboardItem({[type]:new Blob([head,Buffer.from(file+'\0\0','utf16le')])});
    clipboard.read=async()=>[item];
  },resolve('src/assets/image3.jpeg'));
  await p.click('#pasteImage');
  await p.waitForFunction(()=>project.assets[selected.imageAssetId]?.width===1289);
  await p.waitForFunction(()=>$('local').textContent==='已留恢复副本');
  const dir=join(profile,'recovery');
  const [snapshot]=fs.readdirSync(dir).filter(name=>name.endsWith('.noteslide'));
  const recovered=await state(p);
  // Preserve a copy with the current PID. It becomes orphaned only after full exit.
  fs.copyFileSync(join(dir,snapshot),join(dir,'session-'+ea.process().pid+'-a.noteslide'));
  await ea.evaluate(({BrowserWindow})=>{globalThis.answer=1;BrowserWindow.getAllWindows()[0].close()});
  await p.waitForTimeout(200);
  assert(!p.isClosed()&&(await p.title()).startsWith('*'));
  report('recent, native read and PNG/FileNameW/CF_HDROP fixtures, snapshot, close cancel OK');
  return recovered;
}

async function main(){
 let saved;
 if(process.argv.includes('--reuse')) saved=JSON.parse(Buffer.from(unzipSync(fs.readFileSync(edited))['project.json']).toString());
 else {
 await desktop(null,async(p,ea)=>{
   await p.mouse.move(10,10);
   await p.screenshot({path:join(art,'workspace.png'),scale:'css'});
   assert.equal(await write(p,ea,demo),1);
   await proof(p,ea,'cee_full');
   saved=await edit(p,ea);
 });
 await desktop(edited,async(p,ea)=>{
   assert.deepEqual(await state(p),saved);
   report('restart matched');
   await proof(p,ea,'e2e_edited');
 });
 }
 for(const channel of ['chrome','msedge']) await web(channel,saved);
 let recovered;
 await desktop(null,async(p,ea)=>{recovered=await extras(p,ea,saved)});
 await desktop(null,async(p,ea)=>{
   assert.deepEqual(await state(p),recovered);
   assert((await p.title()).startsWith('*'));
   assert.equal(await write(p,ea,join(work,'recovered.noteslide')),1);
   report('recovery prompt, save as OK');
 },0);
 report('errors',errors,'external',external);
 json('tests',log);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}
module.exports={desktop,write,watch,ready,state,field,math,drag,paste,errors,external,report,json,active,profile,destination};
if(require.main===module) main().catch(e=>{console.error(e);process.exitCode=1});
