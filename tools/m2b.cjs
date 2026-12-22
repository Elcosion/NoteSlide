'use strict';
const {desktop,ready,state,write,errors,external,destination}=require('./verify.cjs');
const {resolve,join}=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {unzipSync}=require('../src/vendor/fflate.js');
const work=resolve('output/m2b'),art=resolve('artifacts/m2b'),file=join(art,'m2b_free_demo.noteslide');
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
  assert.deepEqual(await p.locator('#deck .overflow').allTextContents(),[]);
  await p.click('#export');
  await p.waitForFunction(()=>$('status').textContent==='PDF 已保存。',null,{timeout:18000});
  assert.equal(fs.readFileSync(path).subarray(0,4).toString(),'%PDF');
  console.log('Printed',path);
}
async function create(p,ea){
  const ev=fn=>p.evaluate(fn),key=k=>p.keyboard.press(k);
  await ev(()=>go(11));await p.click('#newPage');
  assert.equal(await p.locator('#newLayouts button').count(),11);
  await p.click('[data-layout=blank]');
  assert.equal(await ev(()=>slide().elements.length),0);
  await p.click('#notesToggle');await p.fill('#notes','对照元胞与径迹种子，说明如何利用拟合残差筛查候选径迹。');await p.click('#notesToggle');
  const size=await ev(()=>pages[current].getBoundingClientRect().width/960);
  async function drag(selector,dx,dy,snap=false){
    const r=await p.locator(selector).first().boundingBox();
    const x=r.x+r.width*.3,y=r.y+r.height*.5;
    if(!snap)await p.keyboard.down('Alt');
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x+dx*size,y+dy*size,{steps:8});
    if(snap){
      await p.waitForSelector('.snapLine');
      await p.screenshot({path:join(art,'snap.png'),scale:'css'});
    }
    await p.mouse.up();if(!snap)await p.keyboard.up('Alt');
  }
  async function move(x,y,snap=false){
    const r=await ev(()=>selected.rect);await drag('.moveRail.n',x-r.x,y-r.y,snap);
  }
  async function resize(w,h){
    const r=await ev(()=>selected.rect);
    if(Math.abs(w-r.w)>2)await drag('.resizeHandle[data-dir=e]',w-r.w,0);
    if(Math.abs(h-r.h)>2)await drag('.resizeHandle[data-dir=s]',0,h-r.h);
  }
  async function text(str,size,bold=false){
    await ev(()=>enterText(selected,true));
    if(size){await p.fill('#size',String(size));await key('Enter');await ev(()=>enterText(selected,true))}
    await p.keyboard.insertText(str);
    if(bold){await key('Control+a');await key('Control+b')}
    await key('Escape');
    assert.equal(await ev(()=>plain(selected.doc)),str);
  }
  async function preset(i){
    await p.click('#addCard');
    assert.equal(await p.locator('#cards svg').count(),10);
    if(i===3)await shot(p,'library');
    await p.click('[data-preset="'+i+'"]');
  }
  const pick=(i,j)=>p.evaluate(([i,j])=>{
    const c=slide().elements.filter(n=>n.type==='card')[i];
    select(j==null?c:c.blocks[j]);
  },[i,j]);
  await p.click('#addText');await move(39.5,20);await resize(860,52);await text('从击中点构建候选径迹',31,true);
  await preset(3);await move(40,97,true);
  await p.selectOption('#themeSlot','0');
  await pick(0,0);await text('用相邻击中点构建径迹种子');
  for(const [j,id] of [[1,'cee-4-1'],[3,'cee-4-2']]){
    await pick(0,j);await resize(226,154);
    await p.evaluate(id=>{
      const a=project.assets[id],dt=new DataTransfer();
      dt.items.add(new File([Uint8Array.fromBase64(host.source(a).split(',')[1])],a.filename,{type:a.mimeType}));
      document.body.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
    },id);
    await p.waitForFunction(()=>!pending.size&&selected?.imageAssetId);
    if(j===1){
      await p.click('#startCrop');await drag('.cropHandle[data-dir=nw]',5,3);await drag('.cropHandle[data-dir=se]',-4,-3);await key('Enter');
      assert(await ev(()=>Object.values(selected.imageCrop).every(x=>x>0)));
    }
    await pick(0,j+1);await text(j===1?'将相邻层的击中点配成元胞':'连接相容元胞，生成径迹种子');
  }
  await p.click('#quick [data-add=math]');await p.fill('#latex','\\chi^2 = \\sum_{i=1}^{N}\\left(\\frac{r_i}{\\sigma_i}\\right)^2');await p.click('#saveMath');
  await p.fill('#mathSize','16');await p.press('#mathSize','Tab');await resize(469,78);await move(20,246);
  await p.click('#quick [data-add=body]');await resize(468,39);
  await text('拟合时，将每个残差除以对应的测量不确定度，再对各项的平方求和。');
  await p.click('#quick [data-add=fit]');
  await pick(0);await move(39.5,96);
  await preset(5);await move(568,96);await resize(352,178);await p.selectOption('#themeSlot','1');
  await pick(1,0);await text('动量分辨率设计目标');
  await pick(1,1);await text('5%');
  await pick(1,2);await text('由磁场中径迹的曲率推算粒子动量。',14);
  await preset(4);await move(568,290);await resize(352,198);await p.selectOption('#themeSlot','2');
  await pick(2,0);await text('筛选候选径迹');
  await pick(2,1);await text('检查相邻元胞的方向是否相容。',15);
  await ev(()=>{enterText(selected);insertText('\n用卡尔曼滤波拟合径迹。\n根据拟合残差识别异常击中点。');editing.blur();clearEditing()});
  await pick(2);await p.click('#commands [data-cmd=back]');
  assert.equal(await ev(()=>selected.zIndex),0);
  await ev(()=>select(slide().elements.find(n=>n.type==='text')));await p.click('#commands [data-cmd=back]');
  const left=()=>ev(()=>select(slide().elements.find(n=>n.blocks?.some(b=>b.type==='math'))));
  await left();await ev(()=>select(selected.blocks.at(-1)));
  const before=await ev(()=>JSON.stringify(slide()));
  await key('Delete');assert.notEqual(await ev(()=>JSON.stringify(slide())),before);await key('Control+z');
  assert.equal(await ev(()=>JSON.stringify(slide())),before);
  await p.locator('.thumb').last().click();await key('Delete');assert.equal(await ev(()=>pages.length),12);await key('Control+z');
  assert.equal(await ev(()=>JSON.stringify(slide())),before);
  await ready(p);
  await shot(p,'workspace');
  await left();await ev(()=>select(selected.blocks.at(-1)));await shot(p,'block');
  await left();await ev(()=>select(selected.blocks[1]));await shot(p,'frame');
  await p.click('#startCrop');await drag('.cropHandle[data-dir=e]',-70,0);await shot(p,'crop');await key('Escape');
  assert.equal(await ev(()=>JSON.stringify(slide())),before);
  assert.deepEqual(await p.locator('#deck .overflow').allTextContents(),[]);
  await write(p,ea,file,true);assert.deepEqual(doc(),await state(p));
}
async function main(){
  if(!process.argv.includes('--resume')){
    await desktop(cee,async(p,ea)=>{
      const x=await state(p);assert.equal(x.schemaVersion,3);assert.equal(x.slides.length,9);
      await print(p,ea,'cee_v3_migrated');
    });
    await desktop(source,create);
  }
  await desktop(file,async(p,ea)=>{
    assert.deepEqual(await state(p),doc());
    await p.click('#preview');
    await p.waitForSelector('body.preview');
    await p.evaluate(()=>{Object.assign($('viewport').style,{width:'1280px',height:'720px'});fit()});
    for(let i=0;i<13;i++){
      await p.evaluate(i=>go(i),i);
      await p.locator('#stage').screenshot({path:join(work,'preview-'+(i+1)+'.png'),scale:'css'});
    }
    await p.evaluate(()=>{$('viewport').removeAttribute('style');fit()});
    await p.click('#preview');
    await p.evaluate(()=>select(slide().elements.find(n=>n.blocks?.some(b=>b.type==='math')).blocks[1]));
    assert.equal(await p.locator('.resizeHandle').count(),8);
    await print(p,ea,'m2b_free_demo');
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(join(work,'desktop.json'),JSON.stringify({errors,external,restart:true,pages:13}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
