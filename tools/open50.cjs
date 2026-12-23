'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright'),{createHash}=require('node:crypto');
const {unzipSync,zipSync}=require('../src/vendor/fflate.js');
const baseline=process.argv.includes('--baseline');
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const root=fs.mkdtempSync(path.resolve('output/v5.0/open-')),join=path.join;
const fixture=fs.existsSync('output/v5.0/print/after.noteslide')?'after':'before';
const dir=join(root,'中文 空格 测试');
fs.mkdirSync(dir);
function sample(name,n,tpl=false){
  const zip=unzipSync(fs.readFileSync('output/v5.0/print/'+fixture+'.noteslide'));
  const p=JSON.parse(Buffer.from(zip['project.json'])),m=JSON.parse(Buffer.from(zip['manifest.json']));
  p.meta.title=name;p.slides=p.slides.slice(0,n);
  m.slideCount=n;if(tpl)m.kind='template';
  zip['project.json']=Buffer.from(JSON.stringify(p).replaceAll('Vector text',name));
  zip['manifest.json']=Buffer.from(JSON.stringify(m));
  const file=join(dir,name+(tpl?'.nstpl':'.noteslide'));
  fs.writeFileSync(file,zipSync(zip,{level:0}));
  return {name,n,tpl,file,digest:hash(file)};
}
const a=sample('冷启动 甲',1),b=sample('二次打开 乙',2),t=sample('派生 模板',3,true);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[],rows=[];
async function run(outer,url=false){
  const mode=outer?'portable':'inner',sub=join(root,mode+(url?'-url':'')),empty=join(sub,'空白 目录');
  fs.mkdirSync(empty,{recursive:true});
  const portable='NoteSlide-Portable-5.0.0-x64.exe';
  const exe=outer?join(empty,portable):path.resolve('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe');
  if(outer)fs.copyFileSync(join('release',portable),exe);
  const env={...process.env,USERPROFILE:sub,HOME:sub,APPDATA:sub,LOCALAPPDATA:sub,TEMP:sub,TMP:sub};
  const profile=join(sub,'独立 环境'),flag=join(profile,'DevToolsActivePort');
  function start(...args){
    const child=cp.spawn(exe,['--user-data-dir='+profile,...args],{cwd:empty,env,stdio:'ignore'});
    child.on('error',e=>errors.push(String(e)));
    return child;
  }
  const first=start('--remote-debugging-port=0',url?pathToFileURL(a.file).href:a.file);
  for(let i=0;i<600&&!fs.existsSync(flag);i++)await pause(100);
  assert(fs.existsSync(flag));
  const port=fs.readFileSync(flag,'utf8').split('\n')[0].trim();
  const browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
  const ctx=browser.contexts()[0],p=ctx.pages()[0]||await ctx.waitForEvent('page');
  p.on('pageerror',e=>errors.push(e.message));
  async function verify(file,count,step){
    const state=await p.evaluate(()=>({title:document.title,meta:project.meta.title,pages:pages.length,tabs:document.querySelectorAll('.docTab').length,
      body:document.querySelector('#deck .sheet.active')?.innerText.slice(0,64),path:host.sourcePath()||''}));
    console.log(mode,step,JSON.stringify(state));
    assert.equal(state.meta,file.name);assert.equal(state.pages,file.n);assert.equal(state.tabs,count);
    assert(state.title.includes(file.name));assert(state.body.includes(file.name));
    assert.equal(state.path,file.tpl?'':file.file);
    rows.push({mode,step,...state,path:state.path?path.basename(state.path):null});
  }
  try{
    await p.waitForSelector('body[data-ready]',{timeout:20000});
    await verify(a,1,url?'url-cold':'cold');
    if(url){
      await p.evaluate(()=>document.getElementById('settings').click());
      start(b.file,t.file);
      await p.waitForFunction(async()=> (await window.noteSlideHost.getPendingOpenFiles()).length===2,null,{timeout:12000});
      await verify(a,1,'busy-queued');
      await p.evaluate(()=>document.getElementById('settingsClose').click());
      await p.waitForFunction(name=>project.meta.title===name&&host.idle(),t.name,{timeout:12000});
      await verify(t,3,'multi-after-dialog');
    }
    if(!url)for(const [file,count,step,arg] of [[b,2,'second',b.file],[t,3,'template',t.file],[a,3,'url-refocus',pathToFileURL(a.file).href]]){
      start(arg);
      await p.waitForFunction(name=>project.meta.title===name&&host.idle(),file.name,{timeout:baseline?4500:12000}).catch(()=>{});
      await verify(file,count,step);
    }
    if(outer)assert.deepEqual(fs.readdirSync(empty),[portable]);
  }finally{
    await p.evaluate(()=>document.getElementById('closeWindow').click()).catch(()=>{});
    await browser.close();
    for(let i=0;i<80&&first.exitCode===null;i++)await pause(100);
  }
}
(async()=>{
  console.log(root);await run(false);
  if(!baseline){
    await run(false,true);
    if(process.argv.includes('--inner'))return;
    await run(true);
    for(const s of [a,b,t])assert.equal(hash(s.file),s.digest);
    assert.deepEqual(errors,[]);
    fs.writeFileSync('artifacts/v5.0/open_files.json',JSON.stringify({rows,errors,sourceUnchanged:true},null,2));
  }
})().catch(e=>{console.error(e);process.exitCode=1});
