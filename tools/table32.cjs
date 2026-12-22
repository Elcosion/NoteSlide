'use strict';
// Exercise isolated copies. Never auto-save to the example path.
const assert=require('node:assert/strict'),fs=require('node:fs'),{resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {desktop,watch,ready,external,errors}=require('./verify.cjs');
const root=resolve('artifacts/v3.2'),out=resolve('output/v3.2');
fs.mkdirSync(out,{recursive:true});
const file=resolve(process.argv.find(x=>x.endsWith('.noteslide'))||root+'/dark_keynote_showcase.noteslide');
const input=fs.readFileSync(file).toString('base64');
const near=(a,b,t=.04)=>assert(Math.abs(a-b)<t, a+' vs '+b);
async function run(p,platform){
  const log={platform};
  const desktop=platform==='desktop';
  const shot=async name=>{
    if(!desktop||file!==resolve(root,'dark_keynote_showcase.noteslide'))return;
    await p.screenshot({path:root+'/'+name+'.png'});
  };
  const active='#deck .active ';
  const cell=i=>p.locator(active+'.cell[data-row="'+i+'"][data-col="0"]').first();
  const table=p.locator(active+'.dataTable').first();
  const at=async()=>{
    await p.waitForTimeout(170);
    return table.evaluate(el=>{
      const grid=el.querySelector('.tableGrid'),rect=el.getBoundingClientRect(),r=grid.getBoundingClientRect();
      const hi=el.querySelector('.rowEmphasis'),style=hi&&getComputedStyle(hi);
      return {inset:(r.y-rect.y)/(rect.height-r.height),height:r.height,slot:rect.height,
        row:el.nodeModel.highlightRows,weights:el.nodeModel.colWeights,weight:style?.fontWeight,bg:style?.backgroundColor};
    });
  };
  if(!desktop)await p.evaluate(bytes=>host.drop(new File([Uint8Array.fromBase64(bytes)],'dark_keynote_showcase.noteslide')),input);
  await p.evaluate(()=>{
    const i=project.slides.findIndex(s=>Object.values(s.cards).some(c=>c.blocks.some(b=>b.type==='table')));
    if(i<0)throw Error('No table in sample');
    go(i);
  });
  await ready(p);await p.evaluate(()=>AutoFit.flush());
  const original=log.initial=await at();
  await p.waitForTimeout(300);
  log.mini=await p.evaluate(()=>getComputedStyle(thumbs[current]).backgroundColor);
  assert.equal(log.mini,'rgb(17, 17, 19)');
  console.log(platform,original);
  near(original.inset,.45);assert.equal(original.weight,'600');
  assert(original.bg.includes('0.18'));assert.deepEqual(original.row,[2]);
  log.ink=await p.evaluate(()=>[...pages[current].querySelectorAll('.field,.math .katex,.run')].filter(el=>!el.classList.contains('blank')).map(el=>getComputedStyle(el).color));
  for(const color of log.ink){
    const rgb=color.match(/[\d.]+/g).map(Number);
    assert(Math.max(...rgb)>110,color);
  }
  const position=async mode=>{
    await cell(2).click();
    await p.click('#alignBlock button[value='+mode+']');
    await p.mouse.move(20,24);
    return at();
  };
  const bodyPosition=async mode=>{
    await p.evaluate(()=>{
      const c=Object.values(slide().cards).find(c=>c.variant==='standard'&&!c.blocks.some(b=>b.type==='table'));
      enterText(c.blocks.find(b=>b.type==='text'&&b!==c.title&&b!==c.step));
    });
    await p.click('#alignBlock button[value='+mode+']');
    await p.waitForTimeout(190);
    return p.evaluate(()=>{
      const el=nodeEl(selected),slot=el.getBoundingClientRect(),top=el.firstElementChild.getBoundingClientRect().top;
      const content=el.lastElementChild.getBoundingClientRect().bottom-top;
      return {fill:content/slot.height,inset:(top-slot.top)/(slot.height-content)};
    });
  };
  log.bodyTop=await bodyPosition('top');near(log.bodyTop.inset,0);
  log.top=await position('top');near(log.top.inset,0);
  await p.evaluate(()=>{clearEditing();select(null);getSelection().removeAllRanges();activeElement().blur()});
  await shot('table_top');
  near((await position('middle')).inset,.5);
  near((await position('bottom')).inset,1);
  log.bodyAuto=await bodyPosition('auto');
  near(log.bodyAuto.inset,log.bodyAuto.fill<.72?.45:0);
  near((await position('auto')).inset,.45);
  await p.evaluate(()=>{clearEditing();select(null);getSelection().removeAllRanges();activeElement().blur()});
  await shot('table_optical');
  await cell(2).click();
  await p.click('#highlightRow');assert.deepEqual((await at()).row,[]);
  await p.keyboard.press('Control+z');assert.deepEqual((await at()).row,[2]);
  await cell(1).click();
  const action=name=>table.locator('[data-action='+name+']').click();
  await action('highlight');assert.deepEqual((await at()).row,[1,2]);
  await action('addRow');assert.deepEqual((await at()).row,[1,3]);
  await action('delRow');assert.deepEqual((await at()).row,[1,2]);
  await action('highlight');assert.deepEqual((await at()).row,[1]);
  await cell(1).click();await action('highlight');
  await cell(2).click();await action('highlight');assert.deepEqual((await at()).row,[2]);
  await p.evaluate(()=>{clearEditing();select(null);getSelection().removeAllRanges();activeElement().blur()});
  await p.mouse.move(250,22);
  const grip=table.locator('.tableGrip').first(),track=table.locator('.columnTrack').first();
  const bounds=await track.boundingBox(),x=bounds.x+bounds.width/2;
  near(bounds.width,20,.2);
  const point=async()=>{await p.waitForTimeout(180);const r=await grip.boundingBox();near(r.width,3.5,.1);near(r.height,24,.1);return r.y+r.height/2-bounds.y};
  const opacity=()=>grip.evaluate(el=>parseFloat(getComputedStyle(el).opacity));
  near(await point(),bounds.height/2,.1);assert.equal(await opacity(),0);
  const move=async(x,y)=>{await p.mouse.move(x,bounds.y+y);return point()};
  log.grip={height:bounds.height};
  log.grip.upper=await move(x-8,3);near(log.grip.upper,18,.1);assert.equal(await opacity(),1);
  await shot('table_follow_top');
  log.grip.lower=await move(x+8,bounds.height-3);near(log.grip.lower,bounds.height-18,.1);
  await shot('table_follow_bottom');
  const origin=await move(x,46);
  await p.mouse.down();await p.mouse.move(x+25,bounds.y+78,{steps:3});near(await point(),origin,.2);
  assert.match(await grip.getAttribute('data-ratio'),/^\d+%$/);
  await p.mouse.up();
  assert.notDeepEqual((await at()).weights,original.weights);
  await grip.dblclick();
  const [w1,w2]= (await at()).weights;
  near(w1,w2,.001);
  await p.mouse.move(300,22);
  await p.evaluate(()=>{
    const s=createSlide('four-metrics');
    project.slides.push(s);current=project.slides.length-1;
    Object.values(s.cards).forEach((c,i)=>{
      const b=c.blocks.find(b=>b.kind==='body');
      b.doc=rich('测量结果');
      if(i===1)b.doc.blocks.push(rich('采样说明').blocks[0]);
    });
    redraw();
  });
  await ready(p);
  log.group=await p.evaluate(()=>{
    AutoFit.flush();
    return Object.values(slide().cards).map(c=>{
      const b=c.blocks.find(b=>b.kind==='body'),el=nodeEl(b);
      return {id:c.syncGroupId,top:el.firstElementChild.getBoundingClientRect().y-nodeEl(c).getBoundingClientRect().y,mode:b.verticalAlign};
    });
  });
  for(const item of log.group){assert(item.id===log.group[0].id&&item.id);near(item.top,log.group[0].top,.1);assert.equal(item.mode,'auto')}
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(out+'/table-'+platform+'.json',JSON.stringify({...log,errors,external},null,2));
  console.log(platform,'passed',log.grip,log.bodyAuto,log.mini);
}
(async()=>{
  if(!process.argv.includes('--web')){
    const testCopy=resolve(out,'dark_keynote_showcase.noteslide');
    assert.notEqual(testCopy,file);
    fs.copyFileSync(file,testCopy);
    await desktop(testCopy,p=>run(p,'desktop'));
    assert.equal(fs.readFileSync(file).toString('base64'),input);
  }
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const browser=await chromium.launch({channel});
    try{
      const p=await browser.newPage({viewport:{width:1600,height:980}});
      watch(p);await p.context().setOffline(true);
      await p.goto(pathToFileURL(resolve('dist/index.html')).href);
      await ready(p);await run(p,channel);
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
