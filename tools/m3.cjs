'use strict';
const {desktop,ready,state,write,errors,external,destination}=require('./verify.cjs');
const {resolve,join}=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {unzipSync}=require('../src/vendor/fflate.js');
const work=resolve('output/m3'),art=resolve('artifacts/m3'),file=join(art,'m3_showcase.noteslide');
const cee=resolve('artifacts/m1b/cee_demo.noteslide'),source=resolve('artifacts/m2a/m2a_edited.noteslide');
const doc=()=>JSON.parse(Buffer.from(unzipSync(fs.readFileSync(file))['project.json']).toString());
async function shot(p,name){
  await p.mouse.move(8,8);await p.waitForTimeout(400);
  await p.screenshot({path:join(art,name+'.png'),scale:'css'});
}
async function print(p,ea,name){
  const path=join(art,name+'.pdf');
  await destination(ea,path);
  await ready(p);
  assert.deepEqual(await p.locator('#deck .overflow,.outside').allTextContents(),[]);
  await p.click('#export');
  await p.waitForFunction(()=>$('status').textContent==='PDF 已保存。',null,{timeout:18000});
  assert.equal(fs.readFileSync(path).subarray(0,4).toString(),'%PDF');
  console.log('Printed',path);
}
async function proof(){
  await desktop(cee,async(p,ea)=>{
    const x=await state(p);assert.equal(x.schemaVersion,4);assert.equal(x.slides.length,9);
    await print(p,ea,'cee_v4_migrated');
  });
}
async function create(p,ea){
  const ev=fn=>p.evaluate(fn),key=k=>p.keyboard.press(k),deck=p.locator('#deck .sheet.active');
  await key('Control+t');await p.waitForFunction(()=>pages.length===1);
  await key('Control+Tab');await p.waitForFunction(()=>pages.length===12);
  await ev(()=>go(11));await p.click('#newPage');
  assert.equal(await p.locator('#newLayouts button').count(),12);
  await p.click('[data-layout=blank]');
  await p.click('#notesToggle');await p.fill('#notes','先解释击中点如何配对，再展示径迹拟合与残差。仅供口述。');await p.click('#notesToggle');
  const size=await ev(()=>pages[current].getBoundingClientRect().width/960);
  async function drag(loc,dx,dy,name){
    const r=await loc.boundingBox();assert(r);
    const x=r.x+r.width*.5,y=r.y+r.height*.5;
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x+dx*size,y+dy*size,{steps:8});await p.waitForTimeout(90);
    if(name)await p.screenshot({path:join(art,name+'.png'),scale:'css'});
    await p.mouse.up();
  }
  const card=i=>deck.locator('.card').nth(i);
  const field=(i,j)=>card(i).locator('.field').nth(j);
  async function type(locator,value){
    await locator.click();
    assert.equal(await locator.evaluate(el=>el===document.activeElement&&editing===el),true);
    await key('Control+a');await p.keyboard.insertText(value);
    assert.equal(await ev(()=>plain(selected.doc)),value);
  }
  async function preset(i){
    await p.click('#addCard');
    assert.equal(await p.locator('#cards svg').count(),10);
    if(i===2)await shot(p,'library');
    await p.click('[data-preset="'+i+'"]');
  }
  async function formula(latex,display){
    await key('Alt+=');
    await p.fill('#latex',latex);
    await p.click(display?'#displayMode':'#inlineMode');
    await p.click('#saveMath');
  }
  async function paste(id){
    await p.evaluate(id=>{
      const a=project.assets[id],dt=new DataTransfer();
      dt.items.add(new File([Uint8Array.fromBase64(host.source(a).split(',')[1])],a.filename,{type:a.mimeType}));
      document.body.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
    },id);
    await p.waitForFunction(()=>!pending.size&&selected?.imageAssetId);
  }
  await type(deck.locator('.field').first(),'从击中点到候选径迹');
  await preset(2);await p.selectOption('#themeSlot','0');
  await type(field(0,0),'从元胞到径迹种子');
  await p.setInputFiles('#file',[]);await card(0).locator('.slot').click();await paste('cee-4-1');
  await p.click('#quick [data-add=image]');await paste('cee-4-2');
  await p.click('#startCrop');await drag(deck.locator('.cropHandle[data-dir=nw]'),4,3);
  await drag(deck.locator('.cropHandle[data-dir=se]'),-4,-3);await key('Delete');
  assert(await ev(()=>!!cropping&&cropping.card.imageAssetId));await key('Enter');
  assert(await ev(()=>Object.values(selected.imageCrop).every(x=>x>0)));
  await p.click('#quick [data-add=body]');
  await type(field(0,1),'左图将相邻层的击中点配成元胞，右图连接方向相容的元胞，生成径迹种子。');
  await preset(7);await p.selectOption('#themeSlot','1');
  await type(field(1,0),'用残差检查拟合');
  await type(field(1,1),'把残差除以测量不确定度，再求平方和。');
  await key('End');await key('Enter');
  await formula('\\chi^2=\\sum_i (r_i/\\sigma_i)^2',true);
  await preset(6);await p.selectOption('#themeSlot','2');
  await type(field(2,0),'动量分辨率设计目标');
  await type(field(2,1),'5%');await key('Control+a');await p.click('#textColor');await p.click('#textFollow');
  await type(field(2,2),'用磁场中径迹的曲率估算动量。');await key('Escape');
  const start=await card(2).boundingBox(),target=await card(1).boundingBox();
  await p.mouse.move(start.x+start.width/2,start.y+5);await p.mouse.down();
  await p.mouse.move(target.x+target.width/2,target.y+target.height*.85,{steps:10});
  await deck.locator('.dockPreview').waitFor();await p.screenshot({path:join(art,'dock.png'),scale:'css'});await p.mouse.up();
  assert.equal(await ev(()=>slide().bento.children[1].direction),'col');
  await preset(8);await type(field(3,0),'筛选依据');
  await type(field(3,1),'候选径迹需要同时满足几何相容性和拟合质量要求。重点检查');await key('End');
  await formula('\\chi^2',false);await p.keyboard.insertText(' 偏大的候选径迹。');
  await key('Escape');
  const outer=deck.locator('.pill.row:not(.inner)'),inner=deck.locator('.pill.col.inner').first();
  await drag(outer,112,0);
  assert(await ev(()=>slide().elements[1].rect.w>530));
  await drag(deck.locator('.pill.col.inner').last(),0,10);
  await drag(inner,0,74,'pills');
  await drag(deck.locator('.pill.inner.row').first(),13,0);
  await drag(deck.locator('.pill.inner.row').last(),-10,0);
  await field(0,1).click();
  await ev(()=>restore([0,2]));await p.click('#textColor');await p.click('#textPalette [data-color="#005DCF"]');
  await ev(()=>restore([15,17]));await p.click('#textColor');await p.fill('#textHex','#A23C15');await key('Enter');
  await ev(()=>restore([0,2]));await p.click('#textColor');await shot(p,'palette');
  await key('Escape');await key('Escape');
  await p.click('#logoPanel summary');
  await p.setInputFiles('#logoFile',resolve('src/assets/tracks.svg'));
  const logo=deck.locator('.pageLogo');
  await logo.waitFor();
  await drag(logo,-12,8);
  await drag(logo.locator('[data-corner=se]'),10,3,'logo');
  assert(await ev(()=>project.logo.rect.w>108&&project.logo.rect.y>18));
  // Page nine already has an acknowledgement in the upper right.
  await ev(()=>go(8));await p.check('#hideLogo');
  assert.equal(await deck.locator('.pageLogo').count(),0);
  await ev(()=>go(12));
  await p.click('#logoPanel summary');
  await p.mouse.click(...await ev(()=>{const r=$('stage').getBoundingClientRect();return [r.x+8,r.y+12]}));
  await p.click('#newPage');await p.click('[data-layout=thank-you-minimal]');
  await type(deck.locator('.field').nth(2),'IMP  ·  THU  ·  CCNU');
  await key('Escape');await shot(p,'thanks');
  await ready(p);
  assert.deepEqual(await p.locator('#deck .overflow').allTextContents(),[]);
  await write(p,ea,file,true);
  assert.equal(doc().schemaVersion,4);
  await ev(()=>go(12));await shot(p,'workspace');
}
async function main(){
  if(process.argv.includes('--cee'))return proof();
  if(!process.argv.includes('--resume')){
    if(!process.argv.includes('--demo'))await proof();
    await desktop(source,create);
  }
  await desktop(file,async(p,ea)=>{
    assert.equal(await p.evaluate(()=>pages.length),14);
    const repacked=await p.evaluate(()=>JSON.parse(fflate.strFromU8(fflate.unzipSync(archive.pack())['project.json'])));
    assert.deepEqual(repacked,doc());
    await p.click('#preview');
    await p.waitForSelector('body.preview');
    await p.evaluate(()=>{Object.assign($('viewport').style,{width:'1280px',height:'720px'});fit()});
    for(let i=0;i<14;i++){
      await p.evaluate(i=>go(i),i);
      assert.equal(await p.locator('#deck .active .editOnly:visible').count(),0);
      await p.locator('#stage').screenshot({path:join(work,'preview-'+(i+1)+'.png'),scale:'css'});
    }
    await p.evaluate(()=>{$('viewport').removeAttribute('style');fit()});
    await p.click('#preview');
    await print(p,ea,'m3_showcase');
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(join(work,'desktop.json'),JSON.stringify({errors,external,restart:true,pages:14}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
