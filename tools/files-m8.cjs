'use strict';
const {desktop,watch,ready,field,write,destination,external,errors}=require('./verify.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {unzipSync}=require('../src/vendor/fflate.js');
const {entries,folder}=require('../electron/versions');
const art=path.resolve('artifacts/v3.1'),out=path.resolve('output/m8');
for(const dir of [art,out])fs.mkdirSync(dir,{recursive:true});
const temp=fs.mkdtempSync(path.join(out,'files-'));
const tpl=path.join(art,'ai_template.nstpl');
const meta=file=>JSON.parse(Buffer.from(unzipSync(fs.readFileSync(file))['manifest.json']).toString());
const stats={external,errors};
const menu=async(p,id)=>{await p.click('#fileMenu');await p.click('#'+id)};
const settle=p=>p.waitForFunction(()=>host.idle());
const footer='PULSE LAB   /   探测技术组会';
async function template(p,ea){
  await p.click('#fileMenu');
  assert(!/CEE|载入示例/.test(await p.innerText('#filePanel')));
  await p.waitForTimeout(420);
  await p.screenshot({path:path.join(art,'tutorial_menu.png')});
  await p.click('#blank');await settle(p);
  await p.waitForFunction(()=>pages.length===1);
  await p.evaluate(()=>{
    project.meta.title='探测技术组会模板';
    project.theme={presetId:'custom',palette:['#0A68CA','#008D84','#E67C1A','#664CC4','#BD385B','#148CA5']};
    project.typography={cjkFont:'sans',latinFont:'sans'};
    const cover=createSlide('cover-minimal'),layout=createSlide('three-column-cards',true),end=createSlide('thank-you-minimal');
    const put=(s,role,text)=>s.elements.find(n=>n.role===role).doc=rich(text);
    put(cover,'cover-eyebrow','PULSE LAB   /   RESEARCH BRIEF');
    put(cover,'cover-title','实验进展汇报');
    put(cover,'cover-authors','汇报人 · 研究小组');
    put(cover,'cover-affiliation','合作组例会');
    put(layout,'page-title','从原始信号到测量结果');
    put(layout,'page-subtitle','用实验图、方法说明和结论组织每次汇报。');
    for(const [i,c] of Object.values(layout.cards).filter(c=>c.variant!=='banner').entries()){
      for(const b of c.blocks){
        if(b.kind==='step')b.doc=rich('0'+(i+1));
        if(b.kind==='title')b.doc=rich(['原始信号','数据校正','结果检验'][i]);
        if(b.kind==='body')b.doc=rich(['说明实验条件与坐标单位。','说明拟合模型和处理步骤。','比较偏差与测量不确定度。'][i]);
        if(b.type==='image'){
          const id='plot-'+i;
          const curves=['M30 105 Q75 95 108 50 T214 57','M30 105 Q120 61 214 57','M30 105 C95 105 95 20 120 20 S145 105 214 105'];
          const svg='<svg width="480" height="280" viewBox="0 0 240 140" xmlns="http://www.w3.org/2000/svg"><rect width="240" height="140" fill="#F4F7FA" rx="14"/><path stroke="#7893B4" fill="none" d="M24 20V115H219"/><path fill="none" stroke="'+project.theme.palette[i]+'" stroke-width="3" d="'+curves[i]+'"/></svg>';
          project.assets[id]={id,filename:id+'.svg',mimeType:'image/svg+xml',width:480,height:280,src:'data:image/svg+xml;base64,'+btoa(svg)};
          b.imageAssetId=id;
        }
      }
    }
    const f=layout.elements.find(n=>n.role==='footer-note');
    f.blocks[0].doc=rich('结论');f.blocks[1].doc=rich('写下本轮实验的核心发现与下一步。');
    project.slides=[cover,layout,end];current=1;redraw();host.edited();
  });
  await p.click('#footerPanel summary');await p.fill('#footerText',footer);
  await p.click('#pageNumberFormat ~ button[value=number-total]');
  await p.click('#progressSettings summary');await p.check('#progressEnabled');
  await destination(ea,tpl);
  await menu(p,'templateSave');await settle(p);
  assert.equal(await p.innerText('#status'),'模板已保存，当前工程保持不变。');
  assert.equal(meta(tpl).kind,'template');assert((await p.title()).startsWith('*'));
  await ea.evaluate((_,v)=>globalThis.inputPath=v,tpl);
  await menu(p,'templateNew');await settle(p);
  await checkNew(p);
  await p.evaluate(()=>go(1));await p.waitForTimeout(400);
  await p.screenshot({path:path.join(art,'template.png')});
  console.log('template passed',fs.statSync(tpl).size);
}
async function checkNew(p){
  await p.waitForFunction(()=>document.title.startsWith('未命名 - 来自 ai_template'));
  await ready(p);assert.equal(await p.evaluate(()=>project.footer.text),footer);
  assert.deepEqual(await p.evaluate(()=>[project.progressBar.enabled,project.theme.palette[1],pages.length]),[true,'#008D84',3]);
  assert.equal(await p.locator('#deck .overflow').count(),0);
}
const documentFile=path.join(temp,'10MB test.noteslide');
async function saveStress(p,ea){
  await checkNew(p);
  const original=fs.readFileSync(tpl);
  const root=await ea.evaluate(({app})=>{
    globalThis.zips=[];
    const {Worker}=process.getBuiltinModule('worker_threads');
    const post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(...args){
      this.once('message',msg=>{if(msg?.result?.writeMs!=null)zips.push(msg.result)});
      return post.apply(this,args);
    };
    return app.getPath('userData');
  });
  await p.evaluate(async()=>{
    go(1);
    const canvas=document.createElement('canvas');
    canvas.width=2050;canvas.height=1310;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);
    const raw=new Uint8Array(pixels.data.buffer);
    for(let i=0;i<raw.length;i+=65536)crypto.getRandomValues(raw.subarray(i,i+65536));
    ctx.putImageData(pixels,0,0);
    const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'));
    await replaceImage(allCards(slide()).find(c=>c.type==='image'),new File([blob],'noise.png',{type:'image/png'}));
    go(0);
  });
  await p.waitForFunction(()=>['已留恢复副本','保存失败'].includes($('local').textContent));
  assert.equal(await p.innerText('#local'),'已留恢复副本',await p.innerText('#status'));
  assert.equal(await write(p,ea,documentFile),1);assert(original.equals(fs.readFileSync(tpl)));
  assert.equal(meta(documentFile).kind,'deck');
  const before=fs.readFileSync(documentFile);
  const methods=[];
  unzipSync(before,{filter:f=>{if(f.name.endsWith('.png'))methods.push(f.compression);return false}});
  assert.deepEqual(methods,[0]);stats.methods=methods;
  const directory=folder(path.join(root,'backups'),documentFile);
  assert.equal(entries(directory).length,0);
  const timings=[],auto=async i=>{
    const start=await p.evaluate(i=>{
      const t=performance.now(),d=[];
      function sample(prev){
        const now=performance.now();
        if(prev>t+2420)d.push(now-prev);
        if($('local').textContent==='编辑中')requestAnimationFrame(()=>sample(now));
      }
      window.frameDelays=d;requestAnimationFrame(()=>sample(0));
      record('', '修改备注');slide().notes='本次测量 '+i;
      return t;
    },i);
    await p.waitForFunction(()=>['已自动保存','保存失败'].includes($('local').textContent));
    assert.equal(await p.innerText('#local'),'已自动保存',await p.innerText('#status'));
    timings.push(await p.evaluate(t=>({elapsed:performance.now()-t,frames:window.frameDelays}),start));
    assert(!String(await p.title()).startsWith('*'));
    const data=unzipSync(fs.readFileSync(documentFile));
    assert.equal(JSON.parse(Buffer.from(data['project.json']).toString()).slides[0].notes,'本次测量 '+i);
  };
  for(let i=1;i<=3;i++){
    await auto(i);
    assert.equal(entries(directory).length,1);
  }
  assert(before.equals(fs.readFileSync(path.join(directory,entries(directory)[0]))));
  await field(p,'.field[contenteditable=true]','已手动保存');
  await write(p,ea,documentFile);assert.equal(entries(directory).length,2);
  const manual=fs.readFileSync(documentFile);
  await menu(p,'autoSave');
  await p.waitForFunction(()=>$('autoSave').getAttribute('aria-checked')==='false');
  await p.keyboard.press('Escape');
  await field(p,'.field[contenteditable=true]','关闭自动保存后');
  await p.waitForTimeout(2900);
  assert(manual.equals(fs.readFileSync(documentFile)));
  assert((await p.title()).startsWith('*'));
  stats.timing=timings;stats.zips=await ea.evaluate(()=>zips);
  assert(stats.zips.length>=3);stats.bytes=before.length;
  console.log(stats);
}
async function persistence(p){
  await p.waitForFunction(()=>$('autoSave').getAttribute('aria-checked')==='false');
  await menu(p,'autoSave');await p.waitForFunction(()=>$('autoSave').getAttribute('aria-checked')==='true');
}
async function web(channel){
  const b=await chromium.launch({channel});
  try{
    const p=await b.newPage({offline:true,viewport:{width:1600,height:980}});watch(p);
    await p.goto(pathToFileURL(path.resolve('dist/index.html')).href);await ready(p);
    assert(await p.locator('#autoSave').isHidden());
    const [picker]=await Promise.all([p.waitForEvent('filechooser'),menu(p,'templateNew')]);
    await picker.setFiles(tpl);await checkNew(p);
    const [dl]=await Promise.all([p.waitForEvent('download'),menu(p,'templateSave')]);
    assert(dl.suggestedFilename().endsWith('.nstpl'));assert.equal(meta(await dl.path()).kind,'template');
    const [deck]=await Promise.all([p.waitForEvent('download'),p.keyboard.press('Control+s')]);
    assert.equal(meta(await deck.path()).kind,'deck');
    console.log(channel,'template through import and both download types OK');
  }finally{await b.close()}
}
(async()=>{
  if(!process.argv.includes('--reuse'))await desktop(null,template);
  if(!process.argv.includes('--generate')){
    if(!process.argv.includes('--web')){await desktop(tpl,saveStress);await desktop(documentFile,persistence)}
    await web('chrome');await web('msedge');
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'files.json'),JSON.stringify(stats,null,2));
})().catch(err=>{console.error(err);process.exitCode=1});
