'use strict';
const {desktop,watch,ready,state,errors,external,profile,write}=require('./verify.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {resolve}=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const dir=resolve('output/m7/regression');
const book=resolve(fs.mkdtempSync(resolve(dir,'tabs-')),'CEE · 重建与校准.noteslide');
fs.copyFileSync('output/m7/inputs/m2a_edited.noteslide',book);
const log=[];
function report(...a){log.push(a);console.log(...a)}
const tab='.docTab[aria-selected=true]';
const note='M3 · 跨窗口、图像与公式';
const press=async(p,k)=>{
  await p.keyboard.press('Control+'+k);
  await idle(p);
};
const idle=p=>p.waitForFunction(()=>!document.querySelector('main').inert);
const nTabs=(p,n)=>p.waitForFunction(n=>document.querySelectorAll('.docTab').length===n,n);
const thumb=(p,i)=>p.locator('#pages .thumb').nth(i).click({position:{x:15,y:35}});
async function gesture(p,x,y,sel=tab){
  const b=await p.locator(sel).boundingBox();
  await p.mouse.move(b.x+28,b.y+16);
  await p.mouse.down();
  await p.mouse.move(x,y,{steps:10});
  await p.mouse.up();
}
async function addNotes(p){
  if(await p.isHidden('#notes'))await p.click('#notesToggle');
  await p.fill('#notes',note);
  await p.click('#notesToggle');
  await p.waitForSelector(tab+'.unsaved');
}
async function badge(p){
  return p.evaluate(()=>[pages.length,current,past.length,future.length,slide().notes,document.title.startsWith('*')]);
}
async function duplicateAcross(p){
  const count=await p.locator('#pages .thumb').count();
  await thumb(p,1);
  await addNotes(p);
  await thumb(p,1);
  await press(p,'c');
  await press(p,'t');await nTabs(p,2);
  await thumb(p,0);await press(p,'v');
  assert.deepEqual(await badge(p),[2,1,1,0,note,true]);
  const copied=await state(p);
  assert(Object.keys(copied.assets).length>0);
  await press(p,'Tab');
  assert.deepEqual(await badge(p),[count,1,1,0,note,true]);
  await press(p,'Shift+Tab');
  assert.deepEqual(await badge(p),[2,1,1,0,note,true]);
  await gesture(p,70,20);
  await p.waitForSelector('.docTab:first-child[aria-selected=true]');
  await press(p,'Tab');
  assert.deepEqual(await badge(p),[count,1,1,0,note,true]);
  return copied;
}
async function windows(p,q){
  // Compose only our two concurrently running renderer surfaces. No capture
  // of the user's desktop, wallpaper, taskbar or unrelated applications.
  const images=await Promise.all([p,q].map(async page=>
    'data:image/png;base64,'+(await page.screenshot({scale:'css'})).toString('base64')));
  const data=await p.evaluate(async sources=>{
    const imgs=await Promise.all(sources.map(async src=>{const i=new Image();i.src=src;await i.decode();return i}));
    const c=document.createElement('canvas');
    c.width=imgs[0].width+imgs[1].width+60;c.height=Math.max(...imgs.map(i=>i.height))+44;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#dfe5ee';ctx.fillRect(0,0,c.width,c.height);
    ctx.shadowColor='#25345238';ctx.shadowBlur=14;ctx.shadowOffsetY=4;
    ctx.drawImage(imgs[0],20,22);ctx.drawImage(imgs[1],imgs[0].width+40,22);
    return c.toDataURL().split(',')[1];
  },images);
  fs.writeFileSync('output/m7/windows.png',Buffer.from(data,'base64'));
}
async function native(p,ea){
  const box=await p.evaluate(()=>{
    const r=$('closeWindow').getBoundingClientRect();
    return [r.top,innerWidth-r.right,r.width,r.height,$('tabBar').clientHeight,document.querySelector('header').offsetHeight,
      document.elementFromPoint(innerWidth-1,1)?.id,getComputedStyle($('tabBar')).webkitAppRegion,getComputedStyle($('closeWindow')).webkitAppRegion];
  });
  assert.deepEqual(box,[0,0,46,38,38,40,'closeWindow','drag','no-drag']);
  await p.hover('#closeWindow');
  await p.waitForFunction(()=>getComputedStyle($('closeWindow')).backgroundColor==='rgb(232, 17, 35)');
  await p.click('#maxWindow');
  await p.waitForSelector('#maxWindow[title=还原]');
  await p.click('#maxWindow');
  await p.waitForSelector('#maxWindow[title=最大化]');
  report('Frameless title bar, hover + maximize / restore',box);
  await p.evaluate(()=>pending.set('demo',1));
  await p.click('#closeWindow');await p.waitForTimeout(150);
  assert(!p.isClosed());await p.evaluate(()=>pending.delete('demo'));
  await duplicateAcross(p);
  await ea.evaluate((_,file)=>{globalThis.inputPath=file;globalThis.answer=1},book);
  await press(p,'w');await nTabs(p,2);
  await p.click('#closeWindow');await p.waitForTimeout(250);
  assert(!p.isClosed());
  await idle(p);
  await press(p,'o');
  await p.waitForFunction(()=>pages.length===12);
  await nTabs(p,2);
  report('Keyboard cycle, reorder, cross-tab page, duplicate open, tab and window close cancel OK');
  await p.waitForTimeout(650);
  assert.equal(fs.readdirSync(resolve(profile,'recovery')).filter(f=>f.endsWith('.noteslide')).length,2);
  const before=await state(p),ui=await badge(p);
  const popup=ea.waitForEvent('window',{timeout:12000});
  await gesture(p,400,140);
  const q=await popup;
  watch(q);
  await ready(q);await idle(p);await nTabs(p,1);
  await ea.evaluate(({BrowserWindow})=>{
    for(const [i,w] of BrowserWindow.getAllWindows().entries()){
      w.setBounds({x:100,y:i===0?10:180,width:1280,height:840});w.showInactive();
    }
  });
  assert.deepEqual(await state(q),before);
  assert.deepEqual(await badge(q),ui);
  await press(q,'z');
  assert.equal((await badge(q))[3],1);
  await press(q,'y');
  assert.deepEqual((await badge(q)),ui);
  await thumb(q,5);await press(q,'c');
  await thumb(p,1);await press(p,'v');
  assert.equal((await badge(p))[0],3);
  await p.mouse.move(4,300);await q.mouse.move(4,300);
  await p.waitForTimeout(500);
  await windows(p,q);
  await press(p,'o');await nTabs(p,1);await nTabs(q,1);
  report('Tear-off preserves project, history, notes, assets, selected slide, recovery and cross-window clipboard');
  // Arrange the destination's title bar across the source client area.
  const locations=await ea.evaluate(({BrowserWindow})=>{
    const all=BrowserWindow.getAllWindows();
    const src=all.find(w=>w.getTitle().includes('重建与校准'));
    src.setPosition(100,10);
    const dst=all.find(w=>w!==src);dst.setPosition(100,210);
    return [src.getContentBounds(),dst.getContentBounds()];
  });
  await q.waitForTimeout(180);
  const expected=await state(q);
  await gesture(q,locations[1].x-locations[0].x+90,locations[1].y-locations[0].y+14);
  await nTabs(p,2);
  assert.deepEqual(await state(p),expected);
  assert.equal(await write(p,ea,book),0);
  report('Drag back into other window, native Ctrl+S still bound to original test copy');
  const next=ea.waitForEvent('window',{timeout:10000});
  await p.click(tab,{button:'right'});
  await p.click('[data-tab-action=move]');
  const r=await next;watch(r);await ready(r);await nTabs(p,1);await idle(p);
  await p.click(tab,{button:'right'});
  await p.click('[data-tab-action=merge]');
  await nTabs(p,2);
  assert.deepEqual(await state(p),expected);
  await p.click(tab,{button:'middle'});
  await nTabs(p,1);
  report('Context menu detach, merge, middle-click close OK');
  const idSet=async p=>p.evaluate(()=>[...document.querySelectorAll('.docTab')].map(el=>el.session.tabId).sort());
  await press(p,'t');await press(p,'t');await nTabs(p,3);
  const ids=await idSet(p);
  for(let i=2;i>=1;i--){
    const take=ea.waitForEvent('window',{timeout:10000});
    await p.click(tab,{button:'right'});
    await p.click('[data-tab-action=move]');
    const next=await take;watch(next);await ready(next);await nTabs(p,i);await idle(p);
  }
  await p.click(tab,{button:'right'});
  await p.click('[data-tab-action=merge]');
  await nTabs(p,3);await idle(p);
  assert.deepEqual(await idSet(p),ids);
  report('Three-way simultaneous merge and close while media pending OK');
}
async function web(channel){
  const b=await chromium.launch({channel,headless:true});
  try{
    const ctx=await b.newContext({offline:true,viewport:{width:1440,height:960}});
    const p=await ctx.newPage();watch(p);
    await p.goto(pathToFileURL(resolve('dist/index.html')).href);
    await ready(p);
    assert.equal(await p.locator('#closeWindow,#moveTab').count(),0);
    await duplicateAcross(p);
    const before=await state(p);
    await p.waitForTimeout(900);
    await thumb(p,3);await p.waitForTimeout(750);
    await p.reload();await ready(p);await nTabs(p,2);
    assert.deepEqual(await state(p),before);
    assert.equal((await badge(p))[1],3);
    await press(p,'Tab');
    assert.deepEqual(await badge(p),[2,1,1,0,note,true]);
    await press(p,'z');
    assert.equal((await badge(p))[0],1);
    await press(p,'y');
    assert.deepEqual(await badge(p),[2,1,1,0,note,true]);
    report(channel,'offline file://, workspace recovery + Undo, no native-only controls');
  }finally{await b.close()}
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(book,native);
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge'])await web(channel);
  report('Errors',errors,'external',external);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(resolve(dir,'tabs.json'),JSON.stringify(log,null,2));
})().catch(e=>{console.error(String(e).slice(0,800),e.stack?.slice(-500));process.exitCode=1});
