'use strict';
const {desktop,ready,state,write,errors,external,destination}=require('./verify.cjs');
const {resolve,join}=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {unzipSync}=require('../src/vendor/fflate.js');
const work=resolve('output/m5'),art=resolve('artifacts/m5'),file=join(art,'m5_showcase.noteslide');
const cee=resolve('artifacts/m1b/cee_demo.noteslide'),source=resolve('artifacts/m4/m4_showcase.noteslide');
const doc=()=>JSON.parse(Buffer.from(unzipSync(fs.readFileSync(file))['project.json']).toString());
async function shot(p,name){
  await p.mouse.move(8,8);await p.waitForTimeout(400);
  await p.screenshot({path:join(art,name+'.png'),scale:'css'});
}
async function print(p,ea,name){
  const path=join(name.endsWith('_compat')&&name!=='cee_v4_compat'?work:art,name+'.pdf');
  await destination(ea,path);
  await ready(p);
  assert.deepEqual(await p.locator('#deck .overflow,.outside').allTextContents(),[]);
  await p.evaluate(()=>message(''));
  if(name==='m5_with_backup'){await p.click('#pdfMenu');await p.click('[data-pdf=all]')}
  else await p.click('#export');
  await p.waitForFunction(()=>$('status').textContent==='PDF 已保存。',null,{timeout:18000});
  assert.equal(fs.readFileSync(path).subarray(0,4).toString(),'%PDF');
  console.log('Printed',path);
}
async function proof(){
  await desktop(cee,async(p,ea)=>{
    const x=await state(p);assert.equal(x.schemaVersion,4);assert.equal(x.slides.length,9);
    await print(p,ea,'cee_v4_compat');
  });
}
async function create(p,ea){
  const ev=fn=>p.evaluate(fn),key=k=>p.keyboard.press(k),deck=p.locator('#deck .sheet.active');

  await print(p,ea,'m4_compat');
  await ev(()=>go(16));
  await p.click('#newPage');await p.click('[data-layout="three-column-cards"]');
  const card=i=>deck.locator('.card').nth(i);
  await ev(()=>{
    const s=slide();record();
    s.hideLogo=true;
    s.elements[0].doc=rich('从成对的击中点筛选候选路径');
    s.elements[1].doc=rich('元胞自动机给出可能的连接方式，卡尔曼滤波器逐点更新拟合结果。');
    const rows=[
      ['01　配对','选择相容的击中点','cee-4-1','在不同探测层中寻找位置与角度相容的击中点。每对击中点构成一个元胞。'],
      ['02　连接','形成候选路径','cee-4-2','连接方向相容的元胞，保留至少含五个击中点的路径。'],
      ['03　拟合','比较不同分支','cee-4-3','逐点更新径迹参数和协方差，比较各条候选路径的 χ²。'],
      ['筛选依据','同一组起始击中点可能通向不同的候选路径，需要结合拟合质量做选择。']
    ];
    Object.values(s.cards).forEach((c,i)=>c.blocks.forEach((b,j)=>{
      if(b.type==='image')b.imageAssetId=rows[i][j];else b.doc=rich(rows[i][j]);
    }));
    s.notes='说明为什么从相同的击中点出发会出现分支，再比较图中的两条候选路径。';
    paint(current);select(null);
  });
  const info=()=>ev(()=>Object.values(slide().cards).slice(0,3).map(c=>[c.syncGroupId,c.blocks[2].rect.h]));
  const before=await info();
  assert(before[0][0]&&before.every(x=>x[0]===before[0][0]));
  async function drag(dy,alt=false){
    const b=await deck.locator('.pill.inner').first().boundingBox();
    const x=b.x+b.width/2,y=b.y+b.height/2;
    if(alt)await p.keyboard.down('Alt');
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y+dy,{steps:6});await p.mouse.up();
    if(alt)await p.keyboard.up('Alt');
  }
  await drag(14);const linked=await info();
  assert(linked.every(c=>c[1]===linked[0][1]&&c[1]>before[0][1]));
  await drag(-16,true);const independent=await info();
  assert(independent[0][1]<linked[0][1]&&independent[1][1]===linked[1][1]&&independent.every(c=>c[0]===before[0][0]));
  await card(0).locator('.field').first().click();await key('Control+a');
  await p.click('#textColor');await p.click('#textFollow');
  await p.locator('#painter').dblclick();
  for(const i of [1,2])await card(i).locator('.field').first().click();
  await key('Escape');
  const brush=await ev(()=>Object.values(slide().cards).slice(0,3).map(c=>c.blocks[0].doc.blocks[0].runs[0].color));
  assert.deepEqual(brush,['accent','accent','accent']);
  await key('Control+h');await p.fill('#findQuery','候选路径');await p.check('#findNotes');
  const matches=await p.locator('#findCount').innerText();
  await p.fill('#replaceInput','候选径迹');await p.click('#replaceAll');
  await key('Escape');
  assert(!await ev(()=>JSON.stringify(project.slides).includes('候选路径')));
  await ev(()=>go(9));await p.check('#backup');
  await p.locator('#pages .thumb').nth(10).click({button:'right'});await p.click('#toggleBackup');
  assert.deepEqual(await ev(()=>[pageLabel(9),pageLabel(10),pageLabel(11)]),['B1','B2','10']);
  await ev(()=>go(17));await p.click('#footerPanel summary');await p.click('[data-position=center]');
  await shot(p,'footer_center');
  await p.click('[data-position=right]');
  await ready(p);
  const overflow=await p.locator('#deck .overflow,.outside').allTextContents();
  console.log({overflow,matches,brush});assert.deepEqual(overflow,[]);
  await write(p,ea,file,true);
  assert.equal(doc().slides.length,19);
  fs.writeFileSync(join(work,'example.json'),JSON.stringify({before,linked,independent,brush,matches},null,2));
}
async function rangeChecks(p,ea){
  await p.evaluate(()=>go(9));
  await p.keyboard.press('Control+g');
  await p.waitForSelector('#overviewGrid');
  assert.deepEqual(await p.locator('#overview .backup b').allTextContents(),['B1','B2']);
  await p.evaluate(async()=>{document.querySelector('.overviewScroll').scrollTop=0;
    await Promise.all(Array.from(document.querySelectorAll('#overview img'),i=>i.decode()))});
  await shot(p,'showcase_overview');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+h');
  await p.fill('#findQuery','径迹');
  await p.fill('#replaceInput','粒子径迹');
  for(let i=0;i<80&&await p.evaluate(()=>current!==3);i++)await p.press('#findQuery','Enter');
  assert.equal(await p.evaluate(()=>current),3);
  await shot(p,'showcase_find');
  await p.keyboard.press('Escape');
  await p.evaluate(()=>setBackup([0,18],true));
  const dest=join(work,'alternate.pdf');
  await destination(ea,dest);
  await p.evaluate(()=>printSlides());
  assert.equal(await p.locator('#status').innerText(),'PDF 已保存。');
  await p.evaluate(()=>setBackup(pages.map((_,i)=>i),true));
  await p.evaluate(()=>printSlides());
  assert.match(await p.locator('#status').innerText(),/仅有备用页/);
  await p.evaluate(()=>{step();step()});
  const result=await p.evaluate(()=>JSON.parse(fflate.strFromU8(fflate.unzipSync(archive.pack())['project.json'])));
  assert.deepEqual(result,doc());
  assert.deepEqual([...errors,...external],[]);
}
async function main(){
  if(process.argv.includes('--ranges')){
    await desktop(resolve('artifacts/m3/m3_showcase.noteslide'),(p,ea)=>print(p,ea,'m3_compat'));
    return desktop(file,rangeChecks);
  }
  if(process.argv.includes('--cee'))return proof();
  if(!process.argv.includes('--resume')){
    if(!process.argv.includes('--demo'))await proof();
    await desktop(source,create);
  }
  await desktop(file,async(p,ea)=>{
    assert.equal(await p.evaluate(()=>pages.length),19);
    const repacked=await p.evaluate(()=>JSON.parse(fflate.strFromU8(fflate.unzipSync(archive.pack())['project.json'])));
    assert.deepEqual(repacked,doc());
    await p.evaluate(()=>{go(17);select(Object.values(slide().cards)[1]);$('progressSettings').querySelector('details').open=true});
    await shot(p,'workspace');
    await p.evaluate(()=>{select(null);togglePreview()});
    await p.waitForSelector('body.preview');
    await p.evaluate(()=>{Object.assign($('viewport').style,{width:'1280px',height:'720px'});fit()});
    for(let i=0;i<19;i++){
      await p.evaluate(i=>go(i),i);
      assert.equal(await p.locator('#deck .active .editOnly:visible').count(),0);
      await p.locator('#stage').screenshot({path:join(work,'preview-'+(i+1)+'.png'),scale:'css'});
    }
    await p.evaluate(()=>{$('viewport').removeAttribute('style');fit()});
    await p.evaluate(()=>togglePreview());
    await p.evaluate(()=>go(16));
    await print(p,ea,'m5_main_only');
    await print(p,ea,'m5_with_backup');
    for(const scale of [2,3]){
      const filename=join(art,'m5_slide_'+scale+'x.png');
      await destination(ea,filename);
      await p.evaluate(()=>message(''));
      await p.click('#png'+scale);
      await p.waitForFunction(()=>host.idle()&&$('status').textContent.includes('已导出高清 PNG'),null,{timeout:15000});
      const data=fs.readFileSync(filename);
      assert.equal(data.readUInt32BE(16),960*scale);assert.equal(data.readUInt32BE(20),540*scale);
    }
    assert.equal(await p.evaluate(()=>document.querySelectorAll('.omitFromPrint').length),0);
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(join(work,'desktop.json'),JSON.stringify({errors,external,restart:true,pages:19}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
