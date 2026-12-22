'use strict';
const {desktop,watch,ready,errors,external}=require('./verify.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const results={};
const out='artifacts/m6';
fs.mkdirSync(out,{recursive:true});
const settle=p=>p.waitForFunction(()=>!$('themeWheel').classList.contains('spinning'));
async function drawers(p,r,ea){
  const stage=()=>p.evaluate(()=>{const {x,y,width,height}=$('stage').getBoundingClientRect();return [x,y,width,height]});
  const shot=async name=>{
    if(ea)await p.screenshot({path:out+'/'+name+'.png',scale:'css'});
  };
  const {w,h}=await p.evaluate(()=>({w:innerWidth,h:innerHeight}));
  await p.evaluate(()=>{go(5);$('pages').scrollTop=thumbs[3].closest('.thumb').offsetTop-109});
  await p.mouse.move(w/2,24);await p.waitForTimeout(250);
  await shot('workspace');
  assert.equal(await p.locator('#pdfMenu').count(),0);
  assert(await p.isHidden('#pdfBackup'));
  await p.check('#backup');assert(await p.isVisible('#pdfBackup'));
  const toggle=p.locator('#pdfBackup');assert.match(await toggle.getAttribute('title'),/8 页.*1 张/);
  assert(!(await p.evaluate(()=>pdfIncludesBackup())));
  await toggle.click();assert(await p.evaluate(()=>pdfIncludesBackup()));
  await p.mouse.move(w/2,24);await p.waitForTimeout(180);
  await shot('pdf_backup');
  await p.uncheck('#backup');assert(await p.isHidden('#pdfBackup'));
  const fixed=await stage();
  await p.click('#sideMode');await p.waitForTimeout(265);
  const full=await stage();
  assert(full[2]>=fixed[2]*1.15);
  const reveal=async(right=false)=>{
    await p.mouse.move(right?w-2:2,h/2);await p.waitForTimeout(250);
    assert(await p.isVisible(right?'aside.revealed':'nav.revealed'));
    assert.deepEqual(await stage(),full);
  };
  const leave=async()=>p.mouse.move(w/2,h/2);
  await p.mouse.move(w/2,24);await shot('large_canvas');
  await reveal();await shot('drawer_left');
  await leave();await p.waitForTimeout(155);assert(await p.isVisible('nav.revealed'));
  await p.waitForSelector('nav',{state:'hidden'});assert.deepEqual(await stage(),full);
  await reveal(true);await shot('drawer_right');
  await p.click('#footerPanel summary');await p.focus('#footerText');await leave();await p.waitForTimeout(520);
  assert(await p.isVisible('aside.revealed'));
  await p.evaluate(()=>{$('footerText').blur();$('footerPanel').querySelector('details').open=false;document.querySelector('aside').scrollTop=0});
  await p.waitForSelector('aside',{state:'hidden'});
  await reveal(true);
  const box=await p.locator('#themeWheel').boundingBox();
  await p.mouse.move(box.x+90,box.y+50);await p.mouse.down();
  await p.mouse.move(w/2,box.y+16,{steps:6});await p.waitForTimeout(520);
  assert(await p.isVisible('aside.revealed'));await p.keyboard.press('Escape');await p.mouse.up();
  await p.waitForSelector('aside',{state:'hidden'});
  assert.equal(await p.evaluate(()=>project.theme.presetId),'bright');
  await reveal();await p.locator('#pages .thumb').nth(4).click({button:'right'});
  await leave();await p.waitForTimeout(500);assert(await p.isVisible('#pageMenu'));assert(await p.isVisible('nav.revealed'));
  await p.keyboard.press('Escape');await p.waitForSelector('nav',{state:'hidden'});
  await reveal();await p.click('#pinLeft');await p.waitForTimeout(100);
  const mixed=await stage();
  assert(mixed[2]>fixed[2]&&mixed[2]<full[2]);
  const focus=()=>p.keyboard.press('Backslash');
  await focus();await p.waitForTimeout(150);
  assert(await p.isHidden('#edgeRight'));assert.deepEqual(await stage(),full);
  await focus();await p.waitForTimeout(150);
  assert(await p.isVisible('#edgeRight'));assert.deepEqual(await stage(),mixed);
  await revealMixed(p,w,h);await p.click('#pinRight');await p.waitForTimeout(100);
  assert.deepEqual(await stage(),fixed);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('noteslide.drawer.pins'))),{Left:true,Right:true});
  await p.click('#notesToggle');await p.focus('#notes');await focus();
  assert.equal(await p.inputValue('#notes'),'\\');await p.fill('#notes','');await p.click('#notesToggle');
  assert(await p.isVisible('nav')&&await p.isVisible('aside'));
  r.drawers={fixed,full,mixed,locks:['input','right click menu','drag','focus restore']};
  console.log('Workspace',r.drawers);
}
async function revealMixed(p,w,h){
  await p.mouse.move(w-2,h/2);await p.waitForTimeout(230);assert(await p.isVisible('aside.revealed'));
}
async function exercise(p,channel,ea){
  const ev=fn=>p.evaluate(fn),key=s=>p.keyboard.press(s);
  const r=results[channel]={widths:[]};
  await ready(p);
  for(const width of [1600,1280,1366,1440,1920,1152,1024,960]){
    const height=width===1600?980:Math.max(700,Math.round(width*9/16));
    if(ea)await ea.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[width,height]);
    else await p.setViewportSize({width,height});
    await p.waitForFunction(w=>Math.abs(innerWidth-w)<=2,width);
    await p.waitForTimeout(130);
    if(width===1600)await drawers(p,r,ea);
    const dims=await ev(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const [bar,tools,l,a,t,n,r]=['#ribbon','#tools','.leading','#ribbon .actions','#tabBar','nav','aside'].map(rect);
      const visible=[...$('ribbon').querySelectorAll('button,input,select')].map(b=>b.getBoundingClientRect()).filter(b=>b.width);
      const gap=Math.min(tools.left-l.right,a.left-tools.right);
      return {width:innerWidth,h:[t.height,bar.height,l.height,tools.height,a.height,n.top,r.top],gap,center:Math.abs(tools.left+tools.width/2-bar.left-bar.width/2),
        overflow:visible.some((b,i)=>b.top<bar.top||b.bottom>bar.bottom||b.left<bar.left||b.right>bar.right||
          visible.slice(i+1).some(o=>o.left<b.right-.1&&o.right>b.left+.1&&o.top<b.bottom&&o.bottom>b.top)),
        hidden:$('morePanel').childElementCount,png:[rect('#png2').width,rect('#png3').width],stage:rect('#stage').height};
    });
    r.widths.push(dims);console.log(channel,width,dims.gap,dims.hidden,dims.stage);
    assert.deepEqual(dims.h,[38,40,40,40,40,94,94]);assert(!dims.overflow&&dims.gap>=2&&dims.center<1.1&&dims.png.every(x=>x>22),JSON.stringify(dims));
    if(width>=1440)assert.equal(dims.hidden,0);
  }
  await ev(()=>go(5));
  await p.click('#deck .active .card .top');await key('Control+a');
  await p.click('#moreFormat');await p.click('#morePanel [data-mark=sup]');
  assert(await ev(()=>editing.querySelector('sup')!==null));await key('Escape');await key('Control+z');
  await ev(()=>{go(5);select(slide().elements.find(n=>n.type==='card'))});
  const palette=()=>ev(()=>project.theme.presetId),depth=()=>ev(()=>past.length);
  const start=await depth(),initial=await palette();
  const wheel=p.locator('#themeWheel');
  await wheel.scrollIntoViewIfNeeded();
  const box=await wheel.boundingBox(),x=box.x+80,y=box.y+51;
  assert.equal(box.height,102);
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y-34,{steps:5});
  await p.waitForFunction(()=>$('themeWheel').getAttribute('aria-valuetext')==='海岸');
  assert.equal(await palette(),initial);assert.equal(await depth(),start);
  await p.mouse.move(x,y-68,{steps:6});await p.waitForTimeout(50);
  assert.equal(await ev(()=>pages[current].querySelector('.stripe').style.backgroundColor),'rgb(83, 85, 234)');
  await p.mouse.up();await settle(p);assert.equal(await palette(),'aurora');assert.equal(await depth(),start+1);
  await key('Control+z');assert.equal(await palette(),initial);
  await wheel.hover();await p.mouse.wheel(0,121);await p.waitForTimeout(140);
  await p.mouse.wheel(0,120);await p.waitForTimeout(140);
  await settle(p);assert.equal(await palette(),'aurora');assert.equal(await depth(),start+1);
  await key('Control+z');assert.equal(await palette(),initial);
  const tap=async y=>{await wheel.click({position:{x:65,y}});await settle(p)};
  await tap(16);assert.equal(await palette(),'mono-blue');
  await tap(85);assert.equal(await palette(),'bright'); 
  await ev(()=>{select(slide().elements.find(n=>n.type==='card'));globalMode=true;applyColor('#63BBAA')});
  await settle(p);
  assert.equal(await wheel.getAttribute('aria-valuemax'),'7');
  assert.equal(await wheel.getAttribute('aria-valuetext'),'自定义');
  await tap(85);assert.equal(await palette(),'bright');
  await key('Control+z');assert.equal(await palette(),'custom');
  await key('Control+k');await p.fill('#commands input','日落');await key('Enter');assert.equal(await palette(),'sunset');
  await ev(()=>select(slide().elements.find(n=>n.type==='card')));
  await p.click('#themeSlot button:nth-child(6)');
  assert.equal(await ev(()=>stripeTarget().slot),5);
  await p.click('#progressSettings summary');await p.check('#progressEnabled');
  await p.click('#progressSlot button:nth-child(4)');assert.equal(await ev(()=>project.progressBar.slot),3);
  await ev(()=>{$('progressColor').value='#db1122';$('progressColor').dispatchEvent(new Event('change'))});
  assert.equal(await ev(()=>project.progressBar.customColor),'#db1122');
  await p.click('#progressSlot button:nth-child(5)');assert.equal(await ev(()=>project.progressBar.customColor),undefined);
  for(const layout of ['section-divider','thank-you-minimal']){
    await p.click('#newPage');await p.click('[data-layout='+layout+']');await p.click('#themeSlot button:nth-child(3)');
    assert.equal(await ev(()=>pageAccent(slide()).slot),2);
  }
  await p.click('#footerPanel summary');await ev(()=>go(3));
  for(const [align,box] of [['center',[140,507,680,18]],['right',[130,507,710,18]],['left',[39.5,507,790,18]]]){
    await p.click('[data-position='+align+']');
    const measured=await ev(()=>{const meeting=pages[current].querySelector('.meeting'),num=pages[current].querySelector('.number');
      return [meeting.dataset.box.split(',').map(Number),getComputedStyle(meeting).textAlign,meeting.getBoundingClientRect().right<num.getBoundingClientRect().left]});
    assert.deepEqual(measured,[box,align,true]);
  }
  await p.click('[data-position=right]');await p.uncheck('#showPageNumber');
  assert.equal(await ev(()=>pages[current].querySelector('.meeting').dataset.box),'130,507,790,18');
  await p.check('#showPageNumber');await p.check('#backup');
  assert.equal(await ev(()=>pageLabel(3)),'B1');assert.equal(await ev(()=>pages[3].querySelector('.number')),null);
  await p.locator('#pages .thumb').nth(5).click({button:'right'});await p.click('#toggleBackup');
  assert.equal(await ev(()=>pageLabel(5)),'B2');
  await key('Control+k');await p.fill('#commands input','B2');await key('Enter');assert.equal(await ev(()=>current),5);
  await key('Control+k');await p.fill('#commands input','恢复为正文页');await key('Enter');
  assert.equal(await ev(()=>pageLabel(5)),'5');
  await key('Control+z');assert.equal(await ev(()=>pageLabel(5)),'B2');
  r.actions='fold, preset drag preview/undo, wheel merge, cyclic click and custom, 4 dot targets, footer x4, backup x3 OK';
  console.log(channel,r.actions);
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(null,(p,ea)=>exercise(p,'electron',ea));
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true});watch(p);await p.goto(require('url').pathToFileURL(process.env.NOTESLIDE_UI_FILE||'dist/index.html').href);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  assert.deepEqual([...errors,...external],[]);
  fs.writeFileSync('output/m6/ribbon.json',JSON.stringify({results,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
