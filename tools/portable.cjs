'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {createHash}=require('node:crypto'),{fileURLToPath}=require('node:url');
const {watch,ready,field,errors,external}=require('./verify.cjs');
const {unzipSync}=require('../src/vendor/fflate.js');
const join=path.join,work=path.resolve('output/v5.0');
fs.mkdirSync(work,{recursive:true});
const root=fs.mkdtempSync(join(work,'portable-'));
const name='NoteSlide-Portable-5.0.0-x64.exe',empty=join(root,'空白 目录'),exe=join(empty,name),local=join(root,'Local Data');
const project=join(root,'独立 测试.noteslide'),pdf=join(root,'独立 测试.pdf'),title='单文件便携版 · 隔离保存';
const template=join(root,'独立 模板.nstpl'),derived=join(root,'派生 新稿.noteslide');
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){
  for(let n=0;n<600;n++){if(fn())return;await delay(100)}
  throw Error(String(fn));
}
const log={root,errors,external};
async function run(i){
  const profile=join(root,'profile'+i),flag=join(profile,'DevToolsActivePort');
  const start=Date.now();
  const child=cp.spawn(exe,['--user-data-dir='+profile,'--remote-debugging-port=0',...(i?[i===2?template:project]:[])],
    {cwd:empty,env:{...process.env,LOCALAPPDATA:local,APPDATA:join(root,'Roaming')},stdio:'ignore'});
  const exit=new Promise((yes,no)=>{child.on('exit',yes);child.on('error',no)});
  await until(()=>fs.existsSync(flag)&&fs.statSync(flag).size>10);
  const port=fs.readFileSync(flag,'utf8').split('\n')[0].trim();
  const browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
  const info=await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo');
  const pid=info.processInfo.find(v=>v.type==='browser').id;
  const ctx=browser.contexts()[0],p=ctx.pages()[0]||await ctx.waitForEvent('page');watch(p);
  await p.waitForSelector('body[data-ready]',{timeout:20000});
  const ms=Date.now()-start;
  const page=fileURLToPath(p.url());
  const cache=join(local,'NoteSlide-Portable','5.0.0',log.stamp);
  assert.equal(page,join(cache,'resources','app','index.html'));
  const runtime=join(cache,'NoteSlide.exe');
  const state={pid,ms,title:await p.title(),cacheModified:fs.statSync(runtime).mtimeMs,readyModified:fs.statSync(join(cache,'ready-'+log.stamp)).mtimeMs};
  console.log(state);log[['first','repeat','templateOpen'][i]]=state;
  await ready(p);
  assert.equal(await p.evaluate(()=>pages.length),5);
  async function save(action,file){
    const closed=new Promise((yes,no)=>cp.execFile(process.env.PYTHON||'python',['tools/portable-dialog.py',String(pid),file],{windowsHide:true,timeout:30000},err=>err?no(err):yes()));
    await Promise.all([closed,action()]);
    await until(()=>fs.existsSync(file));
    await p.waitForFunction(()=>host.idle());
  }
  if(!i){
    assert.match(await p.title(),/快速上手教程/);
    await p.keyboard.press('Control+,');
    await p.click('#aiTab');
    await p.waitForFunction(()=>document.querySelector('#register').title.endsWith('NoteSlide.exe'));
    assert.equal(await p.getAttribute('#register','title'),runtime);
    log.command=await p.textContent('#pathStatus');
    await p.click('#dataTab');
    await p.waitForFunction(()=>document.querySelector('#cacheSize').textContent.includes('MiB'));
    await p.click('#aboutTab');
    assert((await p.innerText('#settingsDialog')).includes('v'+require('../package.json').version));
    await p.keyboard.press('Escape');
    await field(p,'.field[contenteditable=true]',title);
    await save(()=>p.keyboard.press('Control+s'),project);
    const zip=unzipSync(fs.readFileSync(project));
    assert(Buffer.from(zip['project.json']).toString().includes(title));
    assert.equal(Object.keys(zip).filter(k=>k.endsWith('.svg')).length,7);
    assert.equal(JSON.parse(Buffer.from(zip['manifest.json']).toString()).kind,'deck');
    await save(()=>p.click('#export',{modifiers:['Shift']}),pdf);
    assert.equal(fs.readFileSync(pdf).subarray(0,4).toString(),'%PDF');
    await p.click('#fileMenu');
    await p.click('#exportOptions');
    const pptx=join(root,'导出演示.pptx');
    await save(()=>p.click('#exportPptx',{modifiers:['Shift']}),pptx);
    const slides=unzipSync(fs.readFileSync(pptx));
    assert(slides['ppt/slides/slide5.xml']);
    log.pptx=pptx;
    await p.click('#fileMenu');
    await save(()=>p.click('#templateSave'),template);
    const tpl=unzipSync(fs.readFileSync(template));
    assert.equal(JSON.parse(Buffer.from(tpl['manifest.json']).toString()).kind,'template');
    log.templateHash=hash(template);
  }else if(i===1){
    assert((await p.title()).includes('独立 测试.noteslide'));
    assert((await p.locator('#deck .active').innerText()).includes(title));
    assert.equal(state.cacheModified,log.first.cacheModified);
    assert.equal(state.readyModified,log.first.readyModified);
  }else{
    assert.match(await p.title(),/^未命名 - 来自 独立 模板/);
    assert((await p.locator('#deck .active').innerText()).includes(title));
    await field(p,'.field[contenteditable=true]','新的文稿');
    await save(()=>p.keyboard.press('Control+s'),derived);
    assert.equal(hash(template),log.templateHash);
    const deck=unzipSync(fs.readFileSync(derived));
    assert.equal(JSON.parse(Buffer.from(deck['manifest.json']).toString()).kind,'deck');
    assert(Buffer.from(deck['project.json']).toString().includes('新的文稿'));
    assert.equal(state.readyModified,log.first.readyModified);
  }
  await p.click('#closeWindow').catch(err=>{if(!p.isClosed())throw err});
  await until(()=>p.isClosed());
  await until(()=>{try{process.kill(pid,0);return false}catch{return true}});
  assert.equal(await exit,0);
}
(async()=>{
  fs.mkdirSync(empty);fs.mkdirSync(local);
  assert.deepEqual(fs.readdirSync(empty),[]);
  fs.copyFileSync(join('release',name),exe,fs.constants.COPYFILE_EXCL);
  const {stamp,hash:expected}=JSON.parse(fs.readFileSync('output/v5.0/package/portable.json'));
  Object.assign(log,{stamp,sha256:hash(exe),project,pdf});
  assert.equal(log.sha256,hash(join('release',name)));
  assert.equal(log.sha256,expected);
  await run(0);await run(1);await run(2);
  assert.deepEqual(fs.readdirSync(empty),[name]);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(join(work,'portable.json'),JSON.stringify(log,null,2));
})().catch(err=>{console.error(err);process.exit(1)});
