'use strict';
// Run against the packaged desktop and single-file web build. Test inputs are
// never rewritten. Playwright controls native dialog return values in verify.
const {desktop,ready,state,watch,errors,external,profile,write}=require('./verify.cjs');
const {chromium}=require('playwright');
const {resolve,join}=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {unzipSync}=require('../src/vendor/fflate.js');
const legacy=resolve('src/project.json'),m2a=resolve('artifacts/m2a/m2a_edited.noteslide');
const files=f=>unzipSync(fs.readFileSync(f));
const readJSON=b=>JSON.parse(Buffer.from(b).toString());
const unpack=f=>readJSON(files(f)['project.json']);
const base=unpack(m2a);
const paths=name=>join(profile,name+'.noteslide');
const results={external,errors};
const nodes=s=>s.elements.flatMap(e=>[e,...(e.blocks||[])]);
const version3=(doc,count)=>{
  assert.equal(doc.schemaVersion,3);
  assert.equal(doc.slides.length,count);
  const ids=doc.slides.flatMap(s=>[s.id,...nodes(s).map(n=>n.id)]);
  assert.equal(new Set(ids).size,ids.length);
};
function checkPayload(s,src){
  assert.equal(s.notes,src.notes);
  assert.notEqual(s.id,src.id);
  const ns=nodes(s),old=nodes(src);
  assert.equal(ns.length,old.length);
  for(const [i,n] of ns.entries()){
    assert.notEqual(n.id,old[i].id);
    for(const key of ['rect','doc','type','displayMode','latex','imageCrop','imageTransform']){
      assert.deepEqual(n[key],old[i][key],key);
    }
  }
}
function checkFiles(target,source){
  const zip=files(target),orig=files(source);
  const man=readJSON(zip['manifest.json']);
  assert.equal(man.formatVersion,1);assert.equal(man.schemaVersion,3);
  const pics=Object.keys(orig).filter(k=>k.startsWith('assets/'));
  assert.equal(pics.length,13);
  for(const k of pics) assert.deepEqual(zip[k],orig[k],k);
}
async function checkImport(p,file,indices,theme){
  const before=await state(p);
  const i=await p.evaluate(()=>current);
  await p.setInputFiles('#pageFile',file);
  await p.waitForSelector('#imports .mini');
  for(const n of indices)await p.locator('#imports button').nth(n).click();
  await p.click('#importTheme ~ button[value="'+theme+'"]');
  await p.click('#confirmImport');
  await p.waitForFunction(n=>pages.length===n&&!document.querySelector('main').inert,before.slides.length+indices.length);
  const after=await state(p);
  version3(after,before.slides.length+indices.length);
  assert.equal(Object.keys(after.assets).length,13);
  if(file!==legacy){
    for(const [k,j] of indices.entries()){
      const page=after.slides[i+1+k];
      checkPayload(page,before.slides[j]);
      if(theme==='keep')for(const c of page.elements.filter(n=>n.accent)) assert(c.accent.customColor);
    }
  }
  await p.keyboard.press('Control+z');
  assert.deepEqual(await state(p),before);
}
async function delta(p){
  const before=await state(p);
  await p.locator('.thumb').nth(4).focus();
  await p.keyboard.down('Delete');await p.keyboard.down('Delete');await p.keyboard.up('Delete');
  const ids=(await state(p)).slides.map(n=>n.id);
  assert.deepEqual(ids,before.slides.filter((_,i)=>i!==4).map(n=>n.id));
  await p.keyboard.press('Control+z');
  await p.locator('.thumb').nth(2).click();
  await p.locator('#deck .active .card').first().click({button:'right'});
  assert(!await p.evaluate(()=>!!document.activeElement.closest('#pages')));
  await p.keyboard.press('Escape');
  await p.evaluate(()=>{select(slide().elements.find(n=>n.type==='card').accent);$('stage').focus()});
  const saved=await state(p);
  await p.keyboard.press('Control+d');
  assert.deepEqual(await state(p),saved);
  await p.keyboard.down('Delete');await p.keyboard.down('Delete');await p.keyboard.up('Delete');
  assert(await p.evaluate(()=>selected?.type==='card'&&!selected.accent.visible));
  await p.keyboard.press('Control+z');
  assert.deepEqual(await state(p),before);
}
async function web(channel,desktopFile){
  const b=await chromium.launch({channel});
  try{
    const p=await b.newPage({offline:true,viewport:{width:1600,height:980},acceptDownloads:true});
    watch(p);
    await p.goto(pathToFileURL(resolve('dist/index.html')).href);
    await ready(p);
    version3(await state(p),9);
    await p.setInputFiles('#importFile',legacy);
    await p.waitForFunction(()=>pages.length===3);
    await ready(p);
    version3(await state(p),3);
    await p.setInputFiles('#importFile',m2a);
    await p.waitForFunction(()=>pages.length===12);
    await ready(p);
    const migrated=await state(p);
    version3(migrated,12);
    assert.deepEqual(migrated.footer,base.footer);
    assert.deepEqual(migrated.theme,base.theme);
    assert.deepEqual(migrated.slides.map(s=>s.notes),base.slides.map(s=>s.notes));
    assert.equal(migrated.slides.flatMap(nodes).filter(n=>n.imageCrop).length,4);
    assert.equal(await p.locator('#deck .math').count(),2);
    await p.setInputFiles('#importFile',paths('desktop'));
    await p.waitForFunction(()=>document.title.includes('desktop.noteslide'));
    assert.deepEqual(await state(p),unpack(paths('desktop')));
    await p.setInputFiles('#importFile',desktopFile);
    await p.waitForFunction(()=>document.title.includes('m2b_free_demo.noteslide')&&pages.length===13);
    await ready(p);
    const loaded=unpack(desktopFile);
    assert.deepEqual(await state(p),loaded);
    await delta(p);
    await checkImport(p,legacy,[1],'adapt');
    await checkImport(p,m2a,[4,10],'adapt');
    await checkImport(p,desktopFile,[10,11,12],'keep');
    await p.waitForFunction(()=>$('local').textContent==='已本地暂存');
    await p.reload();await ready(p);
    assert.deepEqual(await state(p),loaded);
    const download=p.waitForEvent('download');
    await p.click('#save');
    const target=paths(channel);
    await (await download).saveAs(target);
    checkFiles(target,m2a);
    assert.deepEqual(files(target)['project.json'],files(desktopFile)['project.json']);
    await p.evaluate(()=>{
      go(7);select(allCards(slide()).find(n=>n.type==='image'));
      window.print=()=>window.printed=[$('deck').querySelectorAll('.cropHandle').length,pages[7].querySelector('.picture img').naturalWidth];
    });
    await p.click('#startCrop');await p.keyboard.press('Control+p');
    await p.waitForFunction(()=>window.printed);
    const printed=await p.evaluate(()=>window.printed);
    assert.deepEqual(printed,[0,1679]);
    results[channel]={version:b.version(),offline:true,protocol:new URL(p.url()).protocol,
      openPages:[3,12,12,13],importUndo:[1,2,3],idbReload:true,assetBytesMatched:13,
      projectBytesMatched:true,printHook:{handles:printed[0],cropWidth:printed[1]},deletionGuards:true};
    console.log(channel,'v1/v2/v3, import, IDB, print hook, download, deletion guards passed');
  }finally{await b.close()}
}
async function cross(){
  await desktop(paths('chrome'),async(p,ea)=>{
    const source=unpack(paths('chrome'));
    assert.deepEqual(await state(p),source);
    await p.locator('.thumb').nth(10).click();
    await p.keyboard.press('Control+c');
    await p.waitForFunction(()=>$('status').textContent.includes('已复制整页'));
    await p.waitForFunction(()=>document.activeElement.matches('.thumb'));
    await p.keyboard.press('Control+v');
    await p.waitForFunction(()=>pages.length===14);
    const same=await state(p);
    checkPayload(same.slides[11],source.slides[10]);
    await p.keyboard.press('Control+z');
    assert.deepEqual(await state(p),source);
    await desktop(null,async(q,eq)=>{
      const before=await state(q);
      await q.locator('.thumb').nth(2).click();
      await q.keyboard.press('Control+v');
      await q.waitForFunction(()=>pages.length===10);
      const merged=await state(q),page=merged.slides[3];
      version3(merged,10);
      checkPayload(page,source.slides[10]);
      assert(page.notes&&nodes(page).some(n=>n.imageCrop));
      assert.equal(await q.locator('#deck .active .math').count(),2);
      assert.equal(Object.keys(merged.assets).length,13);
      await q.keyboard.press('Control+z');
      assert.deepEqual(await state(q),before);
      const pids=await Promise.all([ea,eq].map(app=>app.evaluate(()=>process.pid)));
      assert.notEqual(pids[0],pids[1]);
      results.copy={pids,sameWindow:true,crossProcess:true,undo:true,notes:true,crop:true,formulas:2};
    });
    await ea.evaluate((_,path)=>globalThis.inputPath=path,paths('msedge'));
    await p.keyboard.press('Control+o');
    await p.waitForFunction(()=>document.title.includes('msedge.noteslide'));
    assert.deepEqual(await state(p),source);
  });
  assert(!fs.readdirSync(profile).some(n=>/^page-.*\.bin$/.test(n)));
  results.copy.cleanup=true;
}
async function main(){
  const file=paths('desktop');
  await desktop(m2a,async(p,ea)=>{
    assert.equal(await write(p,ea,file,true),1);
    const saved=unpack(file);
    version3(saved,12);
    assert.deepEqual(await state(p),saved);
    checkFiles(file,m2a);
    results.electron={version:await ea.evaluate(()=>process.versions.electron),migrated:true};
  });
  for(const channel of ['chrome','msedge'])await web(channel,resolve('artifacts/m2b/m2b_free_demo.noteslide'));
  await cross();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.electron.chromeAndEdgeReadback=true;
  fs.writeFileSync('output/m2b/interop.json',JSON.stringify(results,null,2));
  console.log('M2b interop PASS');
}
main().catch(e=>{console.error(e);process.exitCode=1});
