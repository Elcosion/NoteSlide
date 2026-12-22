'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {watch,ready,desktop,external,errors}=require('./verify.cjs');
const out=resolve('output/m7'),art=resolve('artifacts/m7'),results={};
for(const path of [out,art])fs.mkdirSync(path,{recursive:true});
async function exercise(p,name){
  const report=results[name]={};
  await p.bringToFront();
  const legacy=await p.evaluate(async()=>{
    const original=legacyProject(sample).slides.map(expandSlide);
    let max=0,count=0,below=0;
    for(const [i,s] of project.slides.entries()){
      const old=original[i];
      for(const c of Object.values(s.cards)){
        const expected=old.elements.find(n=>n.id===c.id);
        c.blocks.forEach((b,j)=>{
          count++;
          for(const k of ['x','y','w','h'])max=Math.max(max,Math.abs(b.rect[k]-expected.blocks[j].rect[k]));
        });
        if(c.step){
          if(c.title||c.contentTree.children[0].block.role!=='title')throw Error('detached title');
          below++;
        }
      }
    }
    go(1);
    return {count,max,below};
  });
  assert(legacy.below>1&&legacy.max<1e-6);
  report.legacy=legacy;
  const titleGeometry=()=>p.evaluate(()=>{
    const c=Object.values(slide().cards).find(n=>n.step);
    const [t,b]=c.blocks.slice(1);
    return {h:t.rect.h,b:b.rect.h,title:t.role,slot:c.contentTree.children[0].block.id===t.id};
  });
  const before=await titleGeometry();
  const pill=p.locator('#deck .active .pill.inner.col').first();
  const hit=await pill.boundingBox(),x=hit.x+hit.width/2,y=hit.y+hit.height/2;
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y+8,{steps:4});await p.mouse.up();
  const after=await titleGeometry();
  assert(after.slot&&after.title==='title'&&after.h>before.h+2&&after.b<before.b-2,JSON.stringify({before,after}));
  await p.keyboard.press('Control+z');assert.deepEqual(await titleGeometry(),before);
  report.pill={before,after};

  await p.evaluate(()=>{
    const s=createSlide('four-metrics');
    const set=(b,text)=>b.doc.blocks=rich(text).blocks;
    set(s.elements.find(n=>n.role==='page-title'),'漂移室性能测量');
    set(s.elements.find(n=>n.role==='page-subtitle'),'相同指标卡保持对齐，说明文字按最长一栏自动调整字号');
    Object.values(s.cards).forEach((c,i)=>{
      for(const b of c.blocks){
        if(b.kind==='metric')set(b,['98.6%','73.6 ps','121 μm','1.3%'][i]);
        if(b.kind==='title')set(b,['探测效率','时间分辨率','位置分辨率','残余噪声'][i]);
        if(b.kind==='body')set(b,['中心区域，室温 25 °C','经飞行时间校正','相对参考轨迹的残差','施加阈值筛选后'][i]);
      }
    });
    project.slides.push(s);current=project.slides.length-1;redraw();
  });
  await ready(p);
  const read=()=>p.evaluate(()=>{
    AutoFit.flush();check(pages[current]);
    return Object.values(slide().cards).map(c=>{
      const b=c.blocks.find(n=>n.kind==='body'),el=nodeEl(b);
      return {height:b.rect.h,auto:b.doc.autoFontSize,pt:parseFloat(el.style.fontSize),
        overflow:el.classList.contains('overflow')};
    });
  });
  const edit=async lines=>{
    await p.evaluate(()=>enterText(Object.values(slide().cards)[1].blocks.find(b=>b.kind==='body'),true));
    for(const [i,line] of lines.entries()){
      if(i)await p.keyboard.press('Enter');
      await p.keyboard.insertText(line);
    }
    await p.waitForTimeout(185);
    return read();
  };
  const aligned=cs=>assert(cs.length===4&&cs.every(c=>c.auto&&!c.overflow&&c.pt===cs[0].pt&&c.height===cs[0].height),JSON.stringify(cs));
  const first=await read();
  aligned(first);assert.equal(first[0].pt,15.5);
  if(name==='desktop')await p.screenshot({path:resolve(art,'fit_base.png'),scale:'css'});
  const details=['采用双端读出','校正各通道的时间偏移','对峰值区间进行高斯拟合'];
  const longer=await edit(details);
  aligned(longer);assert(longer[0].pt<15.5&&longer[0].pt>=11&&longer[0].height>first[0].height,JSON.stringify(longer));
  assert.equal(Number(await p.inputValue('#size')),longer[1].pt);
  if(name==='desktop')await p.screenshot({path:resolve(art,'fit_group.png'),scale:'css'});
  const reopened=await p.evaluate(async()=>{
    const pack=archive.pack();
    project=(await archive.open(pack)).doc;redraw();
    return project.slides[current].elements.some(c=>c.type==='card'&&c.syncGroupId);
  });
  assert(reopened);
  await ready(p);assert.deepEqual(await read(),longer);
  const back=await edit(['经飞行时间校正']);assert.deepEqual(back,first);
  if(!await p.isVisible('#decrease'))await p.click('#moreFormat');
  await p.click('#decrease');
  const locked=await read();assert.equal(locked[1].pt,15);assert(!locked[1].auto);
  assert.equal((await edit(details))[1].pt,15);
  if(!await p.isVisible('#resetSize'))await p.click('#moreFormat');
  await p.click('#resetSize');
  assert.deepEqual(await read(),longer);
  const extreme=await edit(Array(12).fill('超长说明'));
  assert(extreme.every(c=>c.pt===11)&&extreme[1].overflow);
  const recovered=await edit(['经飞行时间校正']);assert.deepEqual(recovered,first);
  report.sizes={first,longer,back,locked,extreme,recovered};
  console.log(name,legacy,report.pill,'group pt',first[0].pt,longer[0].pt,back[0].pt,'floor',extreme[1].pt);
}
(async()=>{
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({viewport:{width:1600,height:980},offline:true});
      watch(p);await p.goto(pathToFileURL(resolve('dist/index.html')).href);await ready(p);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  if(!process.argv.includes('--web'))await desktop(resolve('artifacts/cee_demo.noteslide'),p=>exercise(p,'desktop'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(resolve(out,'fontFit.json'),JSON.stringify({results,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
