'use strict';
const {desktop,destination,watch,ready,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {resolve}=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const out=resolve('output/m8/regression'),art=resolve('output/m8');
fs.mkdirSync(out,{recursive:true});
const log=[],report=(...args)=>{log.push(args);console.log(...args)};
const shown=(p,i)=>p.waitForSelector('#showCurrent[data-index="'+(i-1)+'"] .sheet',{timeout:6000});
const clean=async p=>assert.equal(await p.locator('#showCurrent :is(.editOnly,.badge,.pill,.logoCorner,.blockGrip,.tableGrip,.annoKnob,.photoBar,[contenteditable],.selected)').count(),0);
const idle=p=>p.waitForFunction(()=>!document.querySelector('main').inert&&!isPresenting());
const note='先看左侧丝平面，说明如何逐根校正信号丝。随后介绍漂移时间的提取，最后讨论如何降低尾部异常点对拟合的影响。';
const source=resolve(process.env.NOTESLIDE_SHOW_FILE||'output/m7/inputs/m4_showcase.noteslide');
const zoomed=p=>p.waitForSelector('#showZoom:not([hidden]) #zoomSheet .annotationLayer');
const mode=(p,key)=>p.waitForSelector('#presentation[data-tool="'+key+'"]');
const jump=async(p,page)=>{
  for(const digit of String(page))await p.keyboard.press(digit);
  await p.keyboard.press('Enter');await shown(p,page);
};
async function draw(p,b,hold=false){
  const pt=a=>[b.x+b.width*(.869+.093*Math.cos(a)),b.y+b.height*(.625+.095*Math.sin(a))];
  await p.mouse.move(...pt(-1.1));await p.mouse.down();
  for(let i=1;i<46;i++){
    await p.mouse.move(...pt(-1.1+i*.143));
    if(hold&&i===3)await p.waitForTimeout(220);
  }
  await p.mouse.up();
  await p.waitForFunction(()=>$('showInk').lastChild?.getAttribute('d').includes(' Q '));
}
async function inspectDot(p,file){
  await p.waitForSelector('#laser');
  // A freshly navigated sheet is laid out before the compositor submits it.
  // Wait for the frame and sample against the dot's capture-time coordinates.
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const bounds=await p.locator('#laser').boundingBox();
  const image=await p.screenshot({path:file,scale:'css',timeout:20000});
  const color=await p.evaluate(async ({data,r})=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=24;canvas.height=24;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,12-r.x-r.width/2,12-r.y-r.height/2);
    return Array.from(ctx.getImageData(12,12,1,1).data);
  },{r:bounds,data:image.toString('base64')});
  assert(color[0]>244&&color[1]<65&&color[2]<55,'laser center '+color);
  return color;
}
async function tools(p,ea){
  const before=await p.evaluate(()=>[JSON.stringify(project),past.length,future.length,document.title]);
  await p.evaluate(()=>go(16));await p.keyboard.press('Shift+F5');await shown(p,17);
  const slot=p.locator('#showCurrent .slot:has(img)').first();
  await slot.hover();
  assert.equal(await slot.evaluate(el=>getComputedStyle(el).cursor),'zoom-in');
  await slot.click();await zoomed(p);await shown(p,17);
  await p.keyboard.press('Escape');await p.waitForSelector('#showZoom',{state:'hidden'});await shown(p,17);
  await slot.click({button:'right'});await mode(p,'laser');

  await slot.click({button:'right'});await mode(p,'pointer');
  await slot.click({button:'right'});await mode(p,'laser');
  await slot.dblclick();await zoomed(p);await shown(p,17);
  await p.waitForTimeout(200);
  const b=await p.locator('#zoomSheet').boundingBox();
  assert(Math.abs(b.width/b.height-600/440)<.02);
  assert.equal(await p.locator('#zoomSheet [data-shape]').count(),3);
  const err=await p.evaluate(()=>{
    const img=$('zoomSheet').querySelector('img').getBoundingClientRect();
    const line=$('zoomSheet').querySelector('line');
    const pos=new DOMPoint(+line.getAttribute('x1'),+line.getAttribute('y1')).matrixTransform(line.getScreenCTM());
    return Math.hypot(pos.x-img.x-.42*img.width,pos.y-img.y-.825*img.height);
  });
  assert(err<.08,'annotation drift '+err);
  await draw(p,b,true);
  await mode(p,'laser');
  await p.waitForTimeout(840);
  await p.mouse.move(b.x+b.width*.59,b.y+b.height*.36);
  await p.mouse.move(b.x+b.width*.653,b.y+b.height*.49,{steps:15});
  await p.waitForFunction(()=>{
    const el=$('laser'),r=$('zoomSheet').getBoundingClientRect();
    return Math.abs((parseFloat(el.style.left)-r.x)/r.width-.653)<.002&&Math.abs((parseFloat(el.style.top)-r.y)/r.height-.49)<.002;
  });
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const color=await inspectDot(p,ea?resolve('output/m8/hold_ink.png'):undefined);
  await p.mouse.click(17,80);await p.waitForSelector('#showZoom',{state:'hidden'});
  await shown(p,17);
  const page=await p.locator('#showCurrent .sheet').boundingBox();
  await p.keyboard.press('p');await draw(p,page);
  await p.keyboard.press('ArrowRight');await shown(p,18);
  assert.equal(await p.locator('#showInk path').count(),0);
  await p.keyboard.press('ArrowLeft');await shown(p,17);
  assert.equal(await p.locator('#showInk path').count(),1);
  await p.keyboard.press('l');
  await slot.dblclick();await zoomed(p);
  assert.equal(await p.locator('#showInk path').count(),1);
  await p.keyboard.press('e');
  assert.equal(await p.locator('#showInk path').count(),0);
  await p.keyboard.press('Escape');await shown(p,17);
  assert.equal(await p.locator('#showInk path').count(),0);
  await p.keyboard.press('p');await draw(p,page);
  await p.keyboard.press('l');await p.keyboard.press('ArrowRight');await shown(p,18);
  await inspectDot(p);
  await p.keyboard.press('ArrowLeft');await shown(p,17);
  await p.keyboard.press('Escape');await idle(p);
  await p.keyboard.press('Shift+F5');await shown(p,17);
  assert.equal(await p.locator('#showInk path').count(),0);
  await p.keyboard.press('Escape');await idle(p);
  const after=await p.evaluate(()=>[JSON.stringify(project),past.length,future.length,document.title]);
  for(let i=0;i<4;i++)assert(before[i]===after[i],'temporary marks changed project or history '+i);
  report('Zoom and ink, cycles, no edit, laser pixel',color,'arrow error px',err);
}
async function backups(p){
  // Place backups before the first slide, between body slides and at the end.
  await p.evaluate(()=>{
    setBackup([0,2,17],true);
  });
  await p.keyboard.press('F5');await shown(p,2);
  await p.keyboard.press('ArrowRight');await shown(p,4);
  assert.equal(await p.textContent('#showCount'),'2 / 15');
  await p.keyboard.press('End');await shown(p,17);
  await p.keyboard.press('ArrowRight');await shown(p,17);
  assert.equal(await p.textContent('#presentHint'),'正文已结束（共 3 张备用页）');
  await p.keyboard.press('1');await p.keyboard.press('7');await p.keyboard.press('Enter');await shown(p,3);
  assert.equal(await p.textContent('#showCount'),'B2');
  await p.mouse.move(45,(await p.evaluate(()=>innerHeight))-50);
  await p.waitForSelector('.hot #showCapsule');
  await p.click('#showJump > button');await p.click('#showJump [value="return"]');await shown(p,17);
  await p.click('#showJump > button');await p.click('#showJump [value="0"]');await shown(p,1);
  await p.keyboard.press('Escape');await idle(p);
  await p.keyboard.press('Shift+F5');await shown(p,1);
  await p.keyboard.press('Escape');await idle(p);
  await p.evaluate(()=>go(1));
  await p.click('#showMenu');await p.click('[data-show=presenter]');await shown(p,2);
  assert.equal(await p.locator('#showNext .sheet').getAttribute('data-index'),'3');
  await p.click('#presentJump > button');await p.click('#presentJump [value="17"]');await shown(p,18);
  assert.equal(await p.textContent('#presentCount'),'B3');
  await p.keyboard.press('Escape');await idle(p);
  report('F5 skips leading/interleaved/trailing backup, end warning, N+B jump, presenter and player selection, Shift+F5 respects current backup');
}
async function exercise(p,ea){
  await p.evaluate(()=>go(5));
  await p.click('#notesToggle');
  await p.fill('#notes',note);
  await p.click('#notesToggle');
  await p.keyboard.press('F5');
  await shown(p,1);await clean(p);
  await p.keyboard.press('ArrowRight');await shown(p,2);
  await p.keyboard.press('PageUp');await shown(p,1);
  await p.keyboard.press('End');await shown(p,await p.evaluate(()=>pages.length));
  await p.keyboard.press('Home');await shown(p,1);
  // A quick flick or a stationary hold is not a page turn. Cross each
  // threshold first in turn, inspect the pre-threshold stroke origin.
  const paths=p.locator('#showInk path');
  await p.mouse.move(150,300);await p.mouse.down();await p.mouse.move(190,300);await p.mouse.up();
  await shown(p,1);assert.equal(await paths.count(),0);
  await p.mouse.down();await p.waitForTimeout(380);await p.mouse.move(199,300);await p.mouse.up();
  await shown(p,1);assert.equal(await paths.count(),0);
  const page=await p.locator('#showCurrent .sheet').boundingBox();
  const x=Math.round(page.x+.42*page.width),y=Math.round(page.y+.4*page.height);
  await p.mouse.move(x,y);await p.mouse.down();await p.waitForTimeout(220);
  await p.mouse.move(x+9,y);assert.equal(await paths.count(),0);
  await p.mouse.move(x+10,y);await paths.waitFor({state:'attached'});
  const first=(await paths.getAttribute('data-origin')).split(' ').map(Number);
  assert(Math.abs(first[0]-(x-page.x)/page.width*960)<.01);
  assert(Math.abs(first[1]-(y-page.y)/page.height*540)<.01);
  for(let i=1;i<=40;i++)await p.mouse.move(x+120-110*Math.cos(i*.16),y+66*Math.sin(i*.16));
  await p.mouse.up();await shown(p,1);assert.equal(await paths.count(),1);
  await mode(p,'pointer');
  await p.keyboard.press('e');assert.equal(await paths.count(),0);
  await p.mouse.click(150,300);await shown(p,2);
  report('Short flick, long hold, 9/10 px threshold, buffered path, E and short click passed',first);
  await p.keyboard.press('6');await p.keyboard.press('Enter');await shown(p,6);
  await p.keyboard.press('b');await p.waitForSelector('#presentation[data-blank=black] #blankView');
  await p.keyboard.press('ArrowRight');await shown(p,6);
  await p.keyboard.press('w');await p.waitForSelector('#presentation[data-blank=white] #blankView');
  await p.keyboard.press('Space');await shown(p,6);
  await p.keyboard.press('l');await p.waitForSelector('#laser');
  const b=await p.locator('#showCurrent .sheet').boundingBox();
  assert(Math.abs(b.width/b.height-16/9)<.002);
  await p.mouse.move(b.x+b.width*.46,b.y+b.height*.57);
  await p.mouse.move(b.x+b.width*.53,b.y+b.height*.49,{steps:9});
  if(ea)await p.screenshot({path:resolve(art,'laser.png'),scale:'css'});
  await p.keyboard.press('l');
  await p.mouse.move(45,(await p.evaluate(()=>innerHeight))-50);
  await p.waitForSelector('.hot #showCapsule');
  await p.click('#speakerMode');
  await p.waitForSelector('#showNext .sheet');
  assert.equal(await p.locator('#showNotes').textContent(),note);
  await p.click('#notesLarger');assert.equal(await p.locator('#showNotes').evaluate(el=>getComputedStyle(el).fontSize),'26px');
  await p.fill('#targetTime','15');await p.click('#pauseTime');
  assert.equal(await p.textContent('#pauseTime'),'继续');
  const elapsed=await p.locator('#elapsed').textContent();
  await p.waitForTimeout(300);assert.equal(await p.locator('#elapsed').textContent(),elapsed);
  assert.equal(await p.evaluate(()=>{$('resetTime').click();return $('elapsed').textContent}),'15:00');
  await p.mouse.move(12,16);
  if(ea)await p.screenshot({path:resolve(art,'presenter.png'),scale:'css'});
  await p.keyboard.press('Escape');await idle(p);
  assert.equal(await p.evaluate(()=>current),5);
  await p.keyboard.press('Shift+F5');await shown(p,6);
  await p.keyboard.press('Escape');await idle(p);
  await p.click('#preview');await shown(p,6);await p.keyboard.press('Escape');await idle(p);
  await p.click('#showMenu');await p.click('[data-show=presenter]');await p.waitForSelector('#presentation.speaker #showNotes');
  await p.keyboard.press('Escape');await idle(p);
  report('Fullscreen aspect',b.width,b.height,'all navigation, blank+laser, speaker view and timer OK');
}
async function dual(p,ea){
  const info=await ea.evaluate(({screen})=>{
    const displays=screen.getAllDisplays(),primary=screen.getPrimaryDisplay();
    if(displays.length<2){
      const b=primary.bounds;
      screen.getAllDisplays=()=>[primary,{id:primary.id+1,bounds:{...b,x:b.x+b.width}}];
    }
    return {real:displays.length,secondary:displays.length<2?'simulated bounds':'physical display'};
  });
  report('Displays',info);
  await p.click('#showMenu');
  const popup=ea.waitForEvent('window',{timeout:10000});
  await p.click('[data-show=dual]');
  const q=await popup;
  watch(q);
  await q.waitForSelector('body[data-ready]',{timeout:12000});
  await shown(q,6);await shown(p,6);await clean(q);
  assert(!await q.evaluate(()=>project.slides.some(s=>s.notes)));
  assert(await q.isHidden('#showNotes'));
  assert.equal(await q.evaluate(()=>typeof window.noteSlideHost.save),'undefined');
  await p.keyboard.press('ArrowRight');await shown(q,7);
  await q.keyboard.press('ArrowLeft');await shown(p,6);await shown(q,6);
  await p.keyboard.press('l');await q.waitForSelector('#laser');
  const b=await p.locator('#showCurrent .sheet').boundingBox();
  await p.mouse.move(b.x+b.width*.68,b.y+b.height*.55);
  await q.waitForFunction(()=>{
    const el=$('laser'),r=$('showCurrent').firstElementChild.getBoundingClientRect();
    return Math.abs((parseFloat(el.style.left)-r.x)/r.width-.68)<.01&&Math.abs((parseFloat(el.style.top)-r.y)/r.height-.55)<.01;
  });
  await p.keyboard.press('b');await q.waitForSelector('#blankView');
  await q.keyboard.press('Space');await q.waitForSelector('#blankView',{state:'hidden'});
  await jump(p,17);await shown(q,17);
  await p.locator('#showCurrent .slot:has(img)').first().dblclick();
  await zoomed(p);await zoomed(q);await p.waitForTimeout(240);
  await draw(p,await p.locator('#zoomSheet').boundingBox(),true);
  await q.waitForFunction(()=>$('showInk').lastChild?.getAttribute('d').includes(' Q '));
  await q.waitForFunction(d=>$('showInk').lastChild.getAttribute('d')===d,await p.locator('#showInk path').getAttribute('d'));
  await q.waitForSelector('#laser');
  await p.keyboard.press('e');await q.waitForFunction(()=>!$('showInk').childElementCount);
  await p.keyboard.press('Escape');await q.waitForSelector('#showZoom',{state:'hidden'});await shown(q,17);
  await jump(p,6);await shown(q,6);
  report('Dual zoom + normalized ink paths identical; remote laser, erase, collapse OK');
  const positions=()=>ea.evaluate(({BrowserWindow,screen})=>BrowserWindow.getAllWindows().sort((a,b)=>a.id-b.id).map(w=>({
    screen:screen.getDisplayMatching(w.getBounds()).id,bounds:w.getBounds()
  })));
  const before=await positions();
  await p.click('#swapScreen');await p.waitForTimeout(200);
  const after=await positions();
  report('Display swap',before,after);
  if(info.real>=2){
    assert.notEqual(before[0].screen,before[1].screen);
    assert.equal(before[0].screen,after[1].screen);
    assert.equal(before[1].screen,after[0].screen);
  }
  const full=await ea.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>w.isFullScreen()));
  assert.deepEqual(full,[true,true]);
  await p.keyboard.press('ArrowRight');await shown(q,7);
  await p.keyboard.press('Escape');await idle(p);
  await p.waitForTimeout(250);
  assert(q.isClosed());
  report('Two real BrowserWindows, both fullscreen, independent role, no presenter notes, IPC both directions, laser + blackout, swap and exit OK');
}
async function png(p,channel,ea){
  for(const scale of [2,3]){
    const name=resolve(out,channel+'-'+scale+'x.png');
    const index=scale===2?1:5;
    if(ea)await destination(ea,name);
    await p.evaluate(i=>go(i),index);
    const download=!ea&&p.waitForEvent('download',{timeout:12000});
    await p.click('#png'+scale);
    await idle(p);
    const status=await p.textContent('#status');
    assert(status.includes('已导出高清 PNG'),status);
    if(download)await (await download).saveAs(name);
    const raw=fs.readFileSync(name);
    assert.equal(raw.readUInt32BE(16),960*scale);assert.equal(raw.readUInt32BE(20),540*scale);
    assert(raw.length>40000);
    const ink=await p.evaluate(async src=>{
      const image=new Image();
      image.src='data:image/png;base64,'+src;
      await image.decode();
      const c=document.createElement('canvas');
      c.width=image.width;c.height=Math.floor(image.height/7);
      const ctx=c.getContext('2d');
      ctx.drawImage(image,0,0);
      const pixels=ctx.getImageData(0,0,c.width,c.height).data;
      let count=0;
      for(let i=1;i<pixels.length;i+=4)if(pixels[i]<128)count++;
      return count;
    },raw.toString('base64'));
    assert(ink>scale*4000,'Missing title glyphs on PNG');
    report(channel,'PNG',scale,raw.length,'dark pixels in title',ink);
  }
}
async function native(p,ea){
  try{
    await png(p,'electron',ea);
    await tools(p,ea);
    await exercise(p,ea);
    await dual(p,ea);
    await backups(p);
  }finally{
    await p.evaluate(()=>Present.stop()).catch(()=>{});
  }
}
async function web(channel){
  const browser=await chromium.launch({channel,headless:true});
  try{
    const ctx=await browser.newContext({offline:true,viewport:{width:1440,height:920}});
    const p=await ctx.newPage();watch(p);
    await p.goto(pathToFileURL(resolve(process.env.NOTESLIDE_UI_FILE||'dist/index.html')).href);await ready(p);
    await p.setInputFiles('#importFile',source);
    await p.waitForFunction(()=>pages.length===18);
    await ready(p);
    await png(p,channel);
    await tools(p);
    await exercise(p);
    await backups(p);
  }finally{await browser.close()}
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(source,native);
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge'])await web(channel);
  report('errors',errors,'external',external);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(resolve(out,process.argv.includes('--web')?'present-web.json':'present.json'),JSON.stringify(log,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
