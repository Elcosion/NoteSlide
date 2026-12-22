'use strict';
// Run from repository root. Test only the public tutorial and a synthetic bitmap.
const {chromium}=require('playwright');
const {watch,ready,desktop,errors,external}=require('./verify.cjs');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const fs=require('node:fs'),assert=require('node:assert/strict');
const out=resolve('output/v3.2'),art=resolve('artifacts/v3.2');
for(const dir of [out,art])fs.mkdirSync(dir,{recursive:true});

async function batch(p){
  const init=await p.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=400;canvas.height=200;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,400,200);
    ctx.fillStyle='#215da8';ctx.fillRect(48,24,304,152);
    const id=uid();
    project.assets[id]={id,filename:'bar.png',width:400,height:200,mimeType:'image/png',src:canvas.toDataURL()};
    const images=project.slides.flatMap(allCards).filter(b=>b.type==='image');
    for(const b of images.slice(0,4))b.imageAssetId=id;
    images[1].imageCrop={left:.1,right:.1,top:.1,bottom:.1};
    images[2].locked=true;
    project.slides[2].isBackup=true;
    redraw();
    return {id,src:project.assets[id].src,depth:past.length,count:images.length};
  });
  await ready(p);
  const read=()=>p.evaluate(id=>({
    src:project.assets[id].src,depth:past.length,
    crops:project.slides.flatMap(allCards).filter(b=>b.type==='image').map(b=>b.imageCrop||null)
  }),init.id);
  const before=await read();
  await p.click('#fileMenu');await p.click('#trimDeck');
  const idle=()=>p.waitForFunction(()=>host.idle());
  await idle();
  const after=await read();
  const rect={left:.11,right:.11,top:.1,bottom:.1};
  const crops=structuredClone(before.crops);
  crops[0]=crops[3]=rect;
  assert.deepEqual(after,{src:init.src,depth:init.depth+1,crops});
  const message=await p.textContent('#status');assert.match(message,/2 张/);
  await p.keyboard.press('Control+z');assert.deepEqual(await read(),before);
  await p.keyboard.press('Control+k');
  await p.fill('#commands input','全稿图片一键自动去白边');
  await p.keyboard.press('Enter');
  await idle();assert.deepEqual(await read(),after);
  await p.click('#fileMenu');await p.click('#trimDeck');
  await idle();assert.deepEqual(await read(),after);
  assert.match(await p.textContent('#status'),/没有需要处理/);
  await p.keyboard.press('Control+z');assert.deepEqual(await read(),before);
  await p.keyboard.press('Control+y');assert.deepEqual(await read(),after);
  return {message,count:init.count,crops,sourceBytesUnchanged:true,undoDepth:after.depth-before.depth};
}

async function observe(p){
  await p.evaluate(()=>{
    window.motions=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,opts){
      const animation=animate.call(this,frames,opts);
      if(this.matches('#showCurrent > .sheet')){
        const {duration,easing}=animation.effect.getTiming();
        window.motions.push({duration,easing,frames});
      }
      return animation;
    };
  });
}
const events=p=>p.evaluate(()=>window.motions.splice(0));
const shown=(p,i)=>p.waitForSelector('#showCurrent[data-index="'+i+'"]');
const exit=async p=>{await p.keyboard.press('Escape');await p.waitForFunction(()=>host.idle())};
async function start(p){
  await p.keyboard.press('F5');await shown(p,0);await p.waitForTimeout(300);
}
async function draw(p,ea){
  const box=await p.locator('#showCurrent .sheet').boundingBox();
  const move=([x,y],steps=1)=>p.mouse.move(box.x+box.width*x,box.y+box.height*y,{steps});
  const shape=async points=>{
    await move(points[0]);await p.mouse.down();await p.waitForTimeout(230);
    for(const xy of points.slice(1))await move(xy,6);
    const last=p.locator('#showInk path').last();
    await p.waitForTimeout(125);
    assert.equal(await last.getAttribute('data-shape'),'free');
    await p.waitForTimeout(485);await p.mouse.up();
  };
  await shape([[.307,.34],[.693,.337],[.7,.549],[.305,.555],[.309,.356]]);
  await shape([[.148,.716],[.272,.527],[.238,.535]]);
  const shapes=await p.locator('#showInk path').evaluateAll(nodes=>nodes.map(n=>n.dataset.shape));
  assert.deepEqual(shapes,['rect','arrow']);
  if(ea)await p.screenshot({path:resolve(art,'ink_rect_arrow.png')});
  await p.keyboard.press('e');assert.equal(await p.locator('#showInk path').count(),0);
  return shapes;
}
async function transitions(p,ea){
  const pick=async mode=>{
    await p.click('[data-transition='+mode+']');
    assert.equal(await p.evaluate(()=>project.transition),mode);
  };
  const key=k=>p.keyboard.press(k);
  await observe(p);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.evaluate(()=>go(1));await p.click('#revealEnabled');
  await p.evaluate(()=>go(0));
  await pick('push');await start(p);
  const shapes=await draw(p,ea);
  await key('ArrowRight');await shown(p,1);
  const push=await events(p);
  assert.equal(push.length,2);assert.equal(push[1].frames[0].translate,'-24px');
  assert(push.every(a=>a.duration===190&&a.easing==='cubic-bezier(0.22, 1, 0.36, 1)'));
  const hidden=()=>p.locator('#showCurrent .sheet:first-child .waiting').count();
  const n=await hidden();assert(n>0);
  await key('ArrowRight');assert.equal(await hidden(),n-1);
  await key('ArrowLeft');assert.equal(await hidden(),n);
  assert.deepEqual(await events(p),[]);
  await key('ArrowLeft');await shown(p,0);
  assert.equal((await events(p))[1].frames[0].translate,'24px');
  await p.waitForTimeout(280);assert.equal(await p.locator('#showCurrent .sheet').count(),1);
  await p.emulateMedia({reducedMotion:'reduce'});
  await key('ArrowRight');await shown(p,1);assert.deepEqual(await events(p),[]);
  await exit(p);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await pick('none');await start(p);await key('ArrowRight');await shown(p,1);
  assert.deepEqual(await events(p),[]);await exit(p);
  await pick('fade');await start(p);await key('ArrowRight');await shown(p,1);
  const fade=await events(p);assert.equal(fade.length,1);assert.equal(fade[0].frames[0].opacity,1);
  assert.equal(fade[0].frames[1].opacity,0);await exit(p);
  let dual;
  if(ea){
    const displays=await ea.evaluate(({screen})=>screen.getAllDisplays().length);
    dual={displays,passed:false};
    if(displays>=2){
      await p.evaluate(()=>go(0));await pick('push');await p.click('#showMenu');
      const popup=ea.waitForEvent('window',{timeout:12000});
      await p.click('[data-show=dual]');
      const q=await popup;
      watch(q);await q.waitForSelector('body[data-ready]',{timeout:12000});
      await q.emulateMedia({reducedMotion:'no-preference'});
      await observe(q);await shown(q,0);
      await key('ArrowRight');await shown(q,1);
      assert.deepEqual(await events(p),push);
      assert.deepEqual(await events(q),push);
      await q.keyboard.press('ArrowLeft');await shown(q,0);
      assert.deepEqual(await events(q),await events(p));
      await exit(p);dual.passed=true;
    }
  }
  return {shapes,push,fade,reducedMotion:true,dual};
}
async function exercise(p,channel,ea){
  const show=await transitions(p,ea);
  const trim=await batch(p);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const report={show,trim,errors,external};
  fs.writeFileSync(resolve(out,'talk32-'+channel+'.json'),JSON.stringify(report,null,2));
  console.log(channel,report);
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(null,(p,ea)=>exercise(p,'desktop',ea));
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const browser=await chromium.launch({channel});
    try{
      const p=await browser.newPage({viewport:{width:1600,height:980},offline:true});
      watch(p);
      await p.goto(pathToFileURL(resolve(process.env.NOTESLIDE_UI_FILE||'dist/index.html')).href);
      await ready(p);
      await exercise(p,channel);
    }finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
