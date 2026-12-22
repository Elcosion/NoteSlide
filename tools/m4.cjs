'use strict';
const {desktop,ready,state,write,errors,external,destination}=require('./verify.cjs');
const {resolve,join}=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {unzipSync}=require('../src/vendor/fflate.js');
const work=resolve('output/m4'),art=resolve('artifacts/m4'),file=join(art,'m4_showcase.noteslide');
const cee=resolve('artifacts/m1b/cee_demo.noteslide'),source=resolve('artifacts/m3/m3_showcase.noteslide');
const doc=()=>JSON.parse(Buffer.from(unzipSync(fs.readFileSync(file))['project.json']).toString());
async function shot(p,name){
  await p.mouse.move(8,8);await p.waitForTimeout(400);
  await p.screenshot({path:join(art,name+'.png'),scale:'css'});
}
async function print(p,ea,name){
  const path=join(name==='m3_compat'?work:art,name+'.pdf');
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
    await print(p,ea,'cee_v4_compat');
  });
}
async function create(p,ea){
  const ev=fn=>p.evaluate(fn),key=k=>p.keyboard.press(k),deck=p.locator('#deck .sheet.active');

  await print(p,ea,'m3_compat');
  await ev(()=>go(12));
  const size=await ev(()=>pages[current].getBoundingClientRect().width/960);
  const card=i=>deck.locator('.card').nth(i);
  async function drag(loc,dx,dy,name){
    const r=await loc.boundingBox();assert(r);
    const x=r.x+r.width*.5,y=r.y+r.height*.5;
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x+dx*size,y+dy*size,{steps:8});await p.waitForTimeout(120);
    if(name)await p.screenshot({path:join(art,name+'.png'),scale:'css'});
    await p.mouse.up();
  }
  async function type(locator,value){
    await locator.click();await key('Control+a');await p.keyboard.insertText(value);await key('Escape');
  }
  async function page(layout,title){
    await p.click('#newPage');assert.equal(await p.locator('#newLayouts button').count(),13);
    await p.click('[data-layout="'+layout+'"]');
    await type(deck.locator('.field').nth(layout==='section-divider'?1:0),title);
    console.log(layout,await ev(()=>slideTitle(slide())));
  }
  async function fill(rows){
    await p.evaluate(rows=>{
      record();const s=slide();s.hideLogo=true;
      Object.values(s.cards).forEach((c,i)=>c.blocks.forEach((b,j)=>{
        if(b.type==='image')b.imageAssetId=rows[i][j];
        else b.doc=rich(rows[i][j]);
      }));
      paint(current);
    },rows);
  }
  async function paste(cell,text){
    await cell.click();
    await p.evaluate(text=>{
      const data=new DataTransfer();data.setData('text/plain',text);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    },text);
  }
  await page('section-divider','前向径迹的联合重建');
  await type(deck.locator('.field').nth(2),'从探测器布局到击中点分配，检查三站 MWDC 如何补充 TPC 的测量。');
  await p.click('#progressSettings summary');await p.check('#progressEnabled');
  await p.click('#progressPosition ~ button[value=top]');
  await p.click('#progressPosition ~ button[value=bottom]');
  await shot(p,'chapter');
  await key('Control+k');await p.fill('#commands input','导出');await shot(p,'commands');await key('Escape');
  await p.click('#progressSettings summary');
  await page('four-metrics','前向探测器的几何布局');
  await type(deck.locator('.field').nth(1),'MWDC 在磁铁下游记录前向径迹。各站的不同丝层提供互补的位置测量。');
  await fill([['极角范围','5°–30°','前向区由 MWDC 和 eTOF 覆盖。'],['漂移室','3 站','沿束流方向依次布置。'],['信号丝层','18 层','每站有 6 层信号丝。'],['读出通道','约 3,200','各层分别读出击中信号。']]);
  await ev(()=>select(null));
  for(let i=0;i<4;i++)await card(i).click({position:{x:20,y:7},modifiers:['Control']});
  await p.click('#syncQuick');
  assert.equal(await deck.locator('.syncLink').count(),4);
  await drag(deck.locator('.pill.inner').first(),0,8);
  await drag(deck.locator('.pill.row:not(.inner)').first(),22,0,'seams');
  await page('two-figure-compare','联合寻迹的两个步骤');
  await fill([['先外推径迹','cee-7-1','将 TPC 径迹外推至三站漂移室。'],['再分配击中点','cee-7-2','已分配的击中点从候选集中移除，其余击中点用于独立寻迹。'],['联合拟合','把匹配到的 MWDC 击中点与 TPC 测量点放在一起，重新拟合径迹。']]);
  await p.click('#headerPlacement ~ button[value=left]');
  await drag(deck.locator('.headerPill'),0,12);
  await drag(deck.locator('.bannerGrip'),32,0,'header');
  await page('blank','三站 MWDC 的测量范围');
  await p.check('#subtitleVisible');
  await type(deck.locator('.field').nth(1),'探测器几何参数与设计目标');
  await p.check('#footerVisible');
  await type(deck.locator('.conclusion .field').last(),'读出通道总数约为 3,200。');
  for(const id of ['titleVisible','subtitleVisible','footerVisible'])await p.uncheck('#'+id);
  await p.click('#addCard');assert.equal(await p.locator('#cards svg').count(),11);
  await p.click('[data-preset="2"]');
  await type(card(0).locator('.field').first(),'TPC 与三站漂移室');
  await ev(()=>{record();slide().hideLogo=true;allCards(slide()).find(n=>n.type==='image').imageAssetId='cee-7-1';paint(current);select(null)});
  await p.click('#addCard');await p.click('[data-preset="10"]');
  await type(card(1).locator('.field').first(),'几何参数与重建设计目标');
  await paste(deck.locator('.cell').first(),'探测器\t极角范围\t位置\nTPC\t30°–110°\t磁铁内\nMWDC\t5°–30°\t磁铁下游');
  await deck.locator('.cell[data-row="0"][data-col="1"]').first().click();await key('End');await key('Alt+=');
  await p.fill('#latex','\\theta');await p.click('#inlineMode');await p.click('#saveMath');
  assert.equal(await deck.locator('.cell .katex').count(),1);await key('Escape');await p.click('#quick [data-add=table]');
  await paste(deck.locator('.dataTable').last().locator('.cell').first(),'| 性能指标 | 设计目标 |\n|:---|---:|\n| 动量分辨率 | 5% |\n| 径迹重建效率 | > 90% |\n| 双径迹分辨能力 | < 3 cm |\n| 联合重建残差 | < 300 μm |');
  await key('Escape');await ev(()=>select(null));
  const slot=deck.locator('.slot');
  await slot.click();await p.click('#annotate');
  const overlay=deck.locator('.annotating .annotationLayer'),r=await overlay.boundingBox();
  const point=(x,y)=>[r.x+x*r.width,r.y+y*r.height];
  async function line(x,y,u,v){
    await p.mouse.move(...point(x,y));await p.mouse.down();await p.mouse.move(...point(u,v),{steps:8});await p.mouse.up();
  }
  await p.click('#annoPalette [data-ink="#005DCF"]');await p.click('#annoFill');
  await line(.047,.20,.27,.895);
  await p.click('[data-tool=arrow]');await line(.42,.825,.253,.704);
  await p.click('[data-tool=label]');await p.fill('#annoLabel','MWDC 3');
  await p.mouse.click(...point(.446,.873));
  await p.click('#finishAnnotations');
  await drag(deck.locator('.pill.row:not(.inner)').first(),32,0);
  await slot.click();await p.click('#startCrop');
  await drag(deck.locator('.cropHandle[data-dir=nw]'),6,4);
  await drag(deck.locator('.cropHandle[data-dir=se]'),-7,-5);await key('Enter');
  await p.click('#annotate');
  await overlay.locator('polygon').click({force:true});
  await shot(p,'science');await p.click('#finishAnnotations');
  await ev(()=>select(null));
  await ready(p);
  console.log('overflow',await p.locator('#deck .overflow,.outside').allTextContents());
  assert.deepEqual(await p.locator('#deck .overflow,.outside').allTextContents(),[]);
  await write(p,ea,file,true);assert.equal(doc().schemaVersion,4);
}
async function main(){
  if(process.argv.includes('--cee'))return proof();
  if(!process.argv.includes('--resume')){
    if(!process.argv.includes('--demo'))await proof();
    await desktop(source,create);
  }
  await desktop(file,async(p,ea)=>{
    assert.equal(await p.evaluate(()=>pages.length),18);
    const repacked=await p.evaluate(()=>JSON.parse(fflate.strFromU8(fflate.unzipSync(archive.pack())['project.json'])));
    assert.deepEqual(repacked,doc());
    await p.evaluate(()=>togglePreview());
    await p.waitForSelector('body.preview');
    await p.evaluate(()=>{Object.assign($('viewport').style,{width:'1280px',height:'720px'});fit()});
    for(let i=0;i<18;i++){
      await p.evaluate(i=>go(i),i);
      assert.equal(await p.locator('#deck .active .editOnly:visible').count(),0);
      await p.locator('#stage').screenshot({path:join(work,'preview-'+(i+1)+'.png'),scale:'css'});
    }
    await p.evaluate(()=>{$('viewport').removeAttribute('style');fit()});
    await p.evaluate(()=>togglePreview());
    await print(p,ea,'m4_showcase');
    for(const scale of [2,3]){
      await destination(ea,join(art,'m4_slide_'+scale+'x.png'));
      assert(await p.evaluate(scale=>exportPNG(scale,16),scale),await p.locator('#status').innerText());
    }
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(join(work,'desktop.json'),JSON.stringify({errors,external,restart:true,pages:18}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
