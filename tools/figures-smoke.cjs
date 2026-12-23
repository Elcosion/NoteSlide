'use strict';
const {_electron,chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),cp=require('child_process');
const root=path.resolve('output/v4.0');
fs.mkdirSync(root,{recursive:true});
const base=fs.mkdtempSync(path.join(root,'figures-')),file=p=>path.join(base,p);
const src=path.resolve('release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const deck=file('test.noteslide'),pdf=file('formula.pdf'),svg=file('figure.svg');
const cli=(...args)=>JSON.parse(cp.execFileSync(src,['--cli',...args],{windowsHide:true,encoding:'utf8'}));
const errors=[];
function watch(p){
  p.setDefaultTimeout(10000);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,150))});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
}
function generate(w){
  fs.writeFileSync(svg,'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="320"><circle cx="240" cy="160" r="110" fill="blue"/></svg>');
  fs.writeFileSync(file('src.md'),'# 图一\n### 模型\n![](figure.svg)\n---\n# 图二\n### 说明\n试验文字'+w);
  assert(cli('build',file('src.md'),'-o',file('two.noteslide'),'--pdf',pdf).ok);
}
async function pick(p){
  await p.evaluate(()=>{const b=allCards(slide()).find(n=>n.type==='image');select(b);fileTarget=b});
  await p.setInputFiles('#file',pdf);
  await p.click('.figurePages button:nth-child(2)');
  await p.waitForFunction(()=>document.querySelector('.figureConfirm')||pending.size===0);
  if(await p.locator('.figureConfirm').count()){
    assert.equal(await p.locator('.keepFigure input:checked').count(),3);
    await p.click('.figureConfirm');
  }
  await p.waitForFunction(()=>pending.size===0);
  assert(await p.evaluate(()=>Object.values(project.assets).some(a=>a.width>=4000)));
}
async function main(){
  generate(640);
  fs.writeFileSync(file('test.json'),JSON.stringify({defaultRevealEnabled:true,slides:[{layout:'two-figure-compare',title:'核对图幅',cards:[{image:'figure.svg',annotations:[{type:'rect',x:.4,y:.4,w:.1,h:.1}]},{image:'formula.pdf',pdfPage:2}]},{layout:'blank',revealEnabled:false,title:'第二页',cards:[{body:'手动关闭'}]}]}));
  assert(cli('build',file('test.json'),'-o',deck,'--template','ai/templates/pure-white.nstpl').ok);
  const info=cli('inspect',deck);
  assert.equal(info.surfacePreset,'pure-white');
  assert.deepEqual(info.slides.map(s=>s.revealEnabled),[true,false]);
  const home=file('profile'),skill=path.join(home,'.codex','skills','noteslide','SKILL.md');
  fs.mkdirSync(path.dirname(skill),{recursive:true});
  fs.writeFileSync(skill,"---\nname: noteslide\n---\n旧版测试\n& 'Z:\\missing\\NoteSlide.exe' --cli check a.noteslide\n");
  const app=await _electron.launch({executablePath:src,args:['--headless-test','--user-data-dir='+home,deck],
    env:{...process.env,LOCALAPPDATA:file('local'),APPDATA:file('roaming'),USERPROFILE:home}});
  try{
    const p=await app.firstWindow();watch(p);
    await app.evaluate(({dialog})=>{dialog.showMessageBox=async(_win,opts)=>({response:opts.buttons.length===3?2:1})});
    await p.waitForFunction(()=>document.body.dataset.ready&&project.slides.length===2);
    assert(fs.readFileSync(skill,'utf8').includes('noteslide check a.noteslide'));
    const launcher=path.join(home,'NoteSlide','bin','noteslide.cmd');
    assert(fs.readFileSync(launcher,'utf8').includes(src));
    assert(JSON.parse(cp.execFileSync('cmd.exe',['/d','/c',launcher,'check',deck],{encoding:'utf8',windowsHide:true})).ok);
    await p.evaluate(()=>{
      const b=allCards(slide()).find(n=>n.type==='image');
      b.imageCrop={left:.04,top:0,right:0,bottom:0};b.imageTransform={zoom:1.2,offsetX:0,offsetY:0};paint(0);
    });
    const state=()=>p.evaluate(()=>allCards(slide()).filter(n=>n.type==='image').map(b=>({src:b.imageSource,crop:b.imageCrop,zoom:b.imageTransform,ann:b.annotations,asset:b.imageAssetId})));
    const old=await state();
    assert.equal(old[1].src.pdfPage,2);assert.equal(old[0].ann.length,1);
    generate(480);
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await p.waitForSelector('.figureToast');
    assert.match(await p.innerText('.figureToast'),/2 张/);
    await p.click('.figureToast button[title="全部刷新"]');
    await p.waitForFunction(()=>host.idle()&&document.querySelector('.figureToast')?.textContent.includes('比例'));
    const changed=await state();
    for(const i of [0,1]){
      assert.notEqual(old[i].src.fileHash,changed[i].src.fileHash);
      for(const prop of ['ann','zoom','crop'])assert.deepEqual(old[i][prop],changed[i][prop]);
    }
    await p.evaluate(()=>step(false));assert.deepEqual(await state(),old);
    await p.evaluate(()=>step(true));assert.deepEqual(await state(),changed);
    await pick(p);
    const manual=await state();
    assert.equal(manual[0].src.pdfPage,2);assert.deepEqual(manual[0].ann,old[0].ann);
    await p.evaluate(async()=>{
      const b=allCards(slide()).find(n=>n.type==='image');
      b.imageSource.localPath='Z:\\unavailable\\missing.pdf';
      const reopened=await archive.open(archive.pack(project));
      if(!reopened.doc.assets[b.imageAssetId])throw Error('No fallback asset');
    });
    console.log('PASS stable cmd, legacy skill repair, reveal override, PDF+SVG refresh, one undo/redo, picker, fallback');
  }finally{await app.close()}
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const p=await browser.newPage({offline:true});watch(p);
    await p.goto(require('url').pathToFileURL(path.resolve('dist/index.html')).href);
    await p.waitForSelector('body[data-ready]');
    await p.evaluate(()=>go(1));
    await pick(p);
  }finally{await browser.close()}
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(root,'figures.json'),JSON.stringify({base,errors,linked:true,web:true}));
  console.log('PASS offline Chrome PDF picker, 300 DPI');
}
main().catch(e=>{console.error(e,errors);process.exitCode=1});
