'use strict';
// Run after node package.mjs. The test process uses an isolated Electron profile.
const {desktop,errors,external,active}=require('./verify.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs');
const result={passed:[],errors,external,handleChecks:[]};
let phase='launch';
function pass(name){result.passed.push(name);console.log('OK',name)}
async function gestures(p){
  const ev=(fn,arg)=>p.evaluate(fn,arg);
  const key=k=>p.keyboard.press(k),undo=()=>key('Control+z');
  const click=(s,opts)=>p.locator(s).first().click(opts);
  const thumb=i=>p.locator('.thumb').nth(i);
  const count=()=>ev(()=>pages.length);
  const elements=()=>ev(()=>slide().elements);
  const rect=()=>ev(()=>selected.rect);
  const selection=()=>ev(()=>[selected?.type||'',!!owner,!!editing,!!cropping]);
  const selectedIs=async(type='',inCard=false,text=false,crop=false)=>{
    assert.deepEqual(await selection(),[type,inCard,text,crop]);
  };
  const blank=async()=>{
    await click('#newPage');
    assert.equal(await p.locator('#newLayouts [data-layout]').count(),11);
    await click('[data-layout=blank]');
    assert.deepEqual(await elements(),[]);
  };
  const point=async(loc,rx=.5,ry=.5)=>{
    const b=await loc.boundingBox();
    return [b.x+b.width*rx,b.y+b.height*ry];
  };
  const card=async(i)=>{
    await click('#addCard');
    assert.equal(await p.locator('#cards svg').count(),10);
    await click('#cards [data-preset="'+i+'"]');
    await selectedIs('card');
  };
  async function move([x,y],dx,dy,mods=[],steps=5,beforeUp){
    for(const k of mods)await p.keyboard.down(k);
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x+dx,y+dy,{steps});
    if(beforeUp)await beforeUp();
    await p.mouse.up();
    for(const k of mods.reverse())await p.keyboard.up(k);
  }
  const handle=d=>p.locator('.resizeHandle[data-dir="'+d+'"]');
  async function resize(d,x,y,mods=['Alt']){
    const r=await handle(d).boundingBox();
    assert(r.width>=12&&r.height>=12);
    const h=await ev(()=>past.length);
    await move(await point(handle(d)),x,y,mods,4,async()=>{
      await p.waitForSelector('.transformReadout',{state:'visible'});
      assert.equal(await ev(()=>past.length),h);
    });
    assert.equal(await ev(()=>past.length),h+1);
  }
  async function eight(name){
    phase='8 handles '+name;
    assert.equal(await p.locator('.resizeHandle').count(),8);
    for(const d of ['nw','ne','sw','se','w','e','n','s']){
      const before=await rect();
      const dx=d.includes('w')?-5:d.includes('e')?5:0;
      const dy=d.includes('n')?-5:d.includes('s')?5:0;
      await resize(d,dx,dy,['Alt','Shift']);
      const after=await rect();
      assert(dx?after.w>before.w:after.w===before.w);
      assert(dy?after.h>before.h:after.h===before.h);
      result.handleChecks.push({name,d,before,after});
      await undo();assert.deepEqual(await rect(),before);
    }
    pass(phase);
  }
  async function removeRestore(k='Delete'){
    const before=await elements();
    const id=await ev(()=>selected.id);
    const history=await ev(()=>past.length);
    await key(k);
    assert.equal(await ev(id=>allCards(slide()).some(n=>n.id===id),id),false);
    assert.equal(await ev(()=>past.length),history+1);
    await undo();
    assert.deepEqual(await elements(),before);
  }
  phase='L1 focus, multi, page floor and undo';
  assert.equal(await count(),9);
  const original=await ev(()=>project.slides.map(s=>s.id));
  await thumb(2).click();assert(await ev(()=>document.activeElement.matches('.thumb')));
  await key('Delete');assert.equal(await count(),8);
  await undo();assert.deepEqual(await ev(()=>project.slides.map(s=>s.id)),original);
  await key('Control+y');assert.equal(await count(),8);await undo();
  await thumb(1).click();await thumb(4).click({modifiers:['Control']});
  await key('Backspace');assert.equal(await count(),7);await undo();
  await thumb(0).click();await thumb(8).click({modifiers:['Shift']});
  await key('Delete');assert.equal(await count(),1);
  await key('Backspace');assert.equal(await count(),1);
  await undo();assert.deepEqual(await ev(()=>project.slides.map(s=>s.id)),original);
  pass(phase);

  phase='L2/L3 card, image and crop';
  await thumb(5).click();
  await click(active+'.field');await selectedIs('text');
  await eight('page title');await key('Escape');
  phase='L2/L3 card, image and crop';
  const slot=p.locator(active+'.slot').first();
  await slot.click();await selectedIs('card');
  await removeRestore();
  await slot.click();await selectedIs('image',true);
  assert.equal(await p.locator('.parentFrame').count(),1);
  await removeRestore('Backspace');
  await selectedIs('image',true);
  pass(phase);
  phase='L5 delete protection, escape, crop';
  const beforeCrop=await elements();
  await slot.dblclick();await selectedIs('image',true,false,true);
  for(const k of ['Delete','Backspace'])await key(k);
  assert.equal(await p.locator('.cropHandle').count(),8);
  await key('Escape');await selectedIs('image',true);
  assert.deepEqual(await elements(),beforeCrop);
  await click('#startCrop');
  for(const d of ['nw','n','ne','e','se','s','sw','w']){
    const prior=await ev(()=>({...cropping.crop}));
    await move(await point(p.locator('.cropHandle[data-dir='+d+']')),d.includes('w')?4:d.includes('e')?-4:0,d.includes('n')?3:d.includes('s')?-3:0);
    const next=await ev(()=>({...cropping.crop}));
    for(const [dir,name] of Object.entries({w:'left',e:'right',n:'top',s:'bottom'}))assert.equal(next[name]>prior[name],d.includes(dir),d+' '+name);
  }
  result.cropHandles=8;
  await key('Enter');await selectedIs('image',true);
  assert(await ev(()=>selected.imageCrop.left>0));
  pass(phase);
  phase='cropped image aspect lock and Shift unlock';
  const ratio=await ev(()=>{const r=cropBox(project.assets[selected.imageAssetId],selected.imageCrop);return r.width/r.height});
  await resize('se',-25,-14);
  const locked=await rect();assert(Math.abs(locked.w/locked.h-ratio)<1e-6);
  await resize('se',-15,8,['Alt','Shift']);
  const unlocked=await rect();assert(Math.abs(unlocked.w/unlocked.h-ratio)>.01);
  pass(phase);
  await eight('card image');
  phase='L3 text, stripe, staged escape';
  await key('Escape');await selectedIs('card');
  await click(active+'.card .field');await selectedIs('text',true);
  await removeRestore();
  await eight('card text');
  phase='L3 text, stripe, staged escape';
  await key('Escape');await selectedIs('card');
  await click(active+'.stripe');assert(await ev(()=>selected===owner.accent));
  await key('Delete');assert(await ev(()=>!selected.accent.visible));await undo();
  await key('Escape');await selectedIs();
  pass(phase);

  phase='L4 typed text backspace, L2 free text';
  await blank();
  await click('#addText');await key('Enter');
  await selectedIs('text',false,true);
  await p.keyboard.insertText('abc');
  await key('Backspace');assert.equal(await ev(()=>plain(selected.doc)),'ab');
  await key('Home');await key('Delete');assert.equal(await ev(()=>plain(selected.doc)),'b');
  await key('Escape');await selectedIs('text');
  await removeRestore('Backspace');pass(phase);
  await eight('free text');
  phase='bottom double click';
  await resize('s',0,42);const tall=await rect();await handle('s').dblclick();
  assert((await rect()).h<tall.h);pass(phase);
  phase='L4 formula source and L2 free math';
  await click('#addMath');await p.fill('#latex','abc');await key('Backspace');
  assert.equal(await p.inputValue('#latex'),'ab');await click('#saveMath');
  await selectedIs('math');await removeRestore();
  pass(phase);await eight('free math');
  phase='L2 image';
  await click('#addImage');await selectedIs('image');await removeRestore('Backspace');
  pass(phase);await eight('free image');
  phase='L3 math';
  await blank();await card(7);await click(active+'.freeMath');await selectedIs('math',true);
  await removeRestore();pass(phase);await eight('card math');await key('Escape');await selectedIs('card');
  await eight('card');

  phase='keyboard nudge and one-step undo';
  const initial=await rect();
  await key('ArrowRight');await key('Shift+ArrowDown');
  const nudged=await rect();
  assert.equal(nudged.x,initial.x+1);assert.equal(nudged.y,initial.y+10);
  await undo();assert.deepEqual(await rect(),initial);
  pass(phase);
  phase='L2 blank slide, rAF, Alt and margin snap';
  await blank();await card(9);
  await p.waitForTimeout(450);
  const stage=await p.locator('#stage').boundingBox(), scale=stage.width/960;
  const rail=p.locator('.moveRail.n');
  const dragTo=async(x,y,mods,check,steps=10)=>{
    const r=await rect();
    await move(await point(rail,.23),(x-r.x)*scale,(y-r.y)*scale,mods,steps,check);
  };
  const depth=await ev(()=>past.length);
  await ev(()=>{
    const currentNode=nodeEl(selected),revision=thumbs[current].revision;
    const monitor=window.gestureMonitor={times:[],left:[],pages:pages.length,earlyCommits:0,earlyThumbs:0};
    const start=past.length;
    function sample(now){
      if(monitor.done)return;
      if(dragging){
        monitor.times.push(now);
        monitor.left.push(currentNode.style.left);
        if(thumbs[current].revision!==revision)monitor.earlyThumbs++;
        if(past.length!==start)monitor.earlyCommits++;
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await dragTo(42,150,[],async()=>{
    await p.waitForSelector('.snapLine');
    assert(await p.locator('.transformReadout').isVisible());
  },144);
  const timing=await ev(()=>{gestureMonitor.done=true;return gestureMonitor});
  assert.equal(timing.earlyCommits,0);
  assert.equal(timing.earlyThumbs,0);
  assert.equal(await ev(()=>past.length),depth+1);
  const intervals=timing.times.slice(1).map((now,i)=>+(now-timing.times[i]).toFixed(2));
  const ordered=intervals.slice().sort((a,b)=>a-b);
  const mean=intervals.reduce((a,b)=>a+b,0)/intervals.length;
  result.raf={pages:timing.pages,steps:144,distinctX:new Set(timing.left).size,
    earlyCommits:timing.earlyCommits,earlyThumbs:timing.earlyThumbs,
    count:intervals.length,meanMs:+mean.toFixed(2),p95Ms:ordered[Math.ceil(ordered.length*.95)-1],
    maxMs:ordered.at(-1),fps:+(1000/mean).toFixed(1),intervals};
  console.log('drag sample',JSON.stringify({...result.raf,intervals:undefined}));
  assert(result.raf.distinctX>4);
  assert.equal((await rect()).x,39.5);
  await dragTo(43,160,['Alt'],async()=>assert.equal(await p.locator('.snapLine').count(),0));
  assert(Math.abs((await rect()).x-43)<1.1);
  await undo();assert.equal((await rect()).x,39.5);pass(phase);

  phase='context menu, lock and unlock';
  const cards=p.locator(active+'.card');
  await cards.first().click({button:'right'});
  await click('#context [data-cmd=lock]');
  assert(await ev(()=>selected.locked));
  const lockedDoc=await elements();
  await key('Delete');await key('Backspace');await key('ArrowRight');
  assert.deepEqual(await elements(),lockedDoc);
  await click('#commands [data-cmd=lock]');
  assert.equal(await ev(()=>selected.locked),false);pass(phase);

  phase='equal gap, shift+select, group alignment and layer order';
  await card(9);await dragTo(340,176,['Alt']);
  await card(9);await dragTo(641,202,[],async()=>assert.equal(await p.locator('.snapLine.gap').count(),2));
  const x=await ev(()=>slide().elements.map(n=>n.rect.x));
  assert(Math.abs(x[1]-x[0]-x[2]+x[1])<.001);
  const id=await ev(()=>selected.id);
  await cards.last().click({button:'right'});
  await click('#context [data-cmd=back]');
  assert.equal(await ev(id=>slide().elements.find(n=>n.id===id).zIndex,id),0);
  await cards.first().click();await cards.nth(1).click({modifiers:['Shift']});await cards.last().click({modifiers:['Shift']});
  assert.equal(await ev(()=>picked.length),3);
  await click('#commands [data-cmd=top]');
  assert.equal(new Set((await elements()).map(n=>n.rect.y)).size,1);
  await click('#commands [data-cmd=spaceX]');
  pass(phase);
  phase='marquee, group move, batch delete and undo';
  await move([stage.x+12,stage.y+12],stage.width-25,stage.height-70,[]);
  assert.equal(await ev(()=>picked.length),3);
  const prev=await elements();
  await move(await point(cards.nth(1)),10,22,['Alt']);
  const after=await elements();
  for(const [i,n] of after.entries()){
    assert(Math.abs(n.rect.y-prev[i].rect.y-22/scale)<1);
    assert(Math.abs(n.rect.x-prev[i].rect.x-10/scale)<1);
  }
  await key('Delete');assert.deepEqual(await elements(),[]);
  await undo();assert.deepEqual(await elements(),after);
  await undo();assert.deepEqual(await elements(),prev);
  pass(phase);

  phase='preset library and template mapping';
  const suite=await ev(()=>{
    for(let i=0;i<10;i++){
      const s=createSlide('blank');
      placeNew(makePaper(i),s);
      for(const layout of Object.keys(layouts)){
        const t=structuredClone(s);
        switchLayout(t,layout);
        archive.pack({...project,slides:[t]});
      }
    }
    return 10*Object.keys(layouts).length;
  });
  assert.equal(suite,110);pass(phase);
  phase='paste into blank creates independent frame';
  await blank();
  await ev(()=>{
    const a=project.assets['cee-4-1'],dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.fromBase64(host.source(a).split(',')[1])],a.filename,{type:a.mimeType}));
    $('stage').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
  });
  await p.waitForFunction(()=>selected?.type==='image'&&selected.imageAssetId);
  await undo();assert.deepEqual(await elements(),[]);pass(phase);
  phase='same card multiple images, stack, fit, frame-only and scale';
  await card(9);
  for(const k of ['title','image','image','body','stack','fit'])await click('#quick [data-add='+k+']');
  await key('Escape');
  await selectedIs('card');
  const child=await ev(()=>selected.blocks.map(n=>n.rect));
  assert.equal(child.length,4);
  await p.selectOption('#resizeMode','frame-only');
  await resize('e',30,0);
  assert.deepEqual(await ev(()=>selected.blocks.map(n=>n.rect)),child);
  await p.selectOption('#resizeMode','scale');
  const orig=await rect();await resize('e',15,0);const scaled=await rect();
  assert(Math.abs(orig.w/orig.h-scaled.w/scaled.h)<1e-6);
  assert(await ev(()=>selected.blocks[0].doc.fontSizePt>18));pass(phase);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}
desktop(null,gestures).then(()=>{
  fs.writeFileSync('output/m2b/gestures.json',JSON.stringify(result,null,2));
  console.log('gestures pass',result.passed.length);
}).catch(e=>{console.error(phase,e);process.exitCode=1});
