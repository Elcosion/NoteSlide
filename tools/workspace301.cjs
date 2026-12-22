'use strict';
// Run after packaging. All images come from the built-in example or generated
// pixels in the isolated test page, never the user's clipboard or projects.
const {desktop,watch,ready,errors,external}=require('./verify.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const out='artifacts/v3.0.1',work='output/v301',report={};
for(const dir of [out,work])fs.mkdirSync(dir,{recursive:true});
const position=async(p,w,h,ea)=>{
  if(ea)await ea.evaluate(({BrowserWindow},[width,height])=>BrowserWindow.getAllWindows()[0].setContentSize(width,height),[w,h]);
  else await p.setViewportSize({width:w,height:h});
  await p.waitForFunction(w=>Math.abs(innerWidth-w)<=2,w);
  await p.waitForTimeout(250);
};
async function run(p,label,ea){
  const metrics=report[label]={},key=s=>p.keyboard.press(s);
  const shot=async name=>{
    if(!ea)return;
    await p.mouse.move(400,24);
    await p.waitForTimeout(250);
    await p.screenshot({path:out+'/'+name+'.png',scale:'css'});
  };
  await ready(p);
  assert.equal(await p.locator('.thumb').count(),5);
  await p.click('#fileMenu');await p.click('#examples');await p.click('#demo');
  await p.waitForFunction(()=>pages.length===9&&host.idle());
  await ready(p);
  const goPage=i=>p.locator('#pages .thumb').nth(i-1).click();
  await goPage(5);
  await shot('workspace');
  assert(await p.isHidden('#pdfBackup'));
  await p.check('#backup');
  metrics.sizes=[];
  for(const width of [1280,960,1600]){
    await position(p,width,width===1600?980:720,ea);
    const dims=await p.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const exports=['#pdfBackup','#export','#png2','#png3','#pinRight'].map(rect);
      const tools=['#newTab','#search','#preview','#showMenu','#sideMode'].map(rect);
      const fits=group=>group.every((b,i)=>b.width>0&&(i===0||group[i-1].right<=b.left+.001)&&
        Math.abs(b.y+b.height/2-group[0].y-group[0].height/2)<.25);
      const pin=rect('#pinLeft'),right=rect('#pinRight');
      return {width:innerWidth,bar:rect('#tabBar').height,exportRow:rect('aside .actions').height,
        fitted:fits(tools)&&fits(exports)&&right.right<rect('aside').right,
        gap:host.desktop?rect('.windowButtons').left-rect('#sideMode').right:null,
        pins:[pin.top,right.top,pin.height,right.height],
        drag:getComputedStyle($('tabTools')).webkitAppRegion};
    });
    metrics.sizes.push(dims);
    assert.equal(dims.bar,38);
    // Windows scales the 1 px divider to a whole device pixel at 125% DPI.
    assert.equal(Math.round(dims.exportRow),48);
    assert(dims.fitted,JSON.stringify(dims));
    assert.equal(dims.pins[0],dims.pins[1]);
    assert.equal(dims.pins[2],dims.pins[3]);
    if(ea){assert.equal(dims.gap,16);assert.equal(dims.drag,'no-drag')}
  }
  await p.uncheck('#backup');
  await p.click('#search');await p.waitForSelector('#commands[open]');await key('Escape');
  await p.click('#showMenu');await p.waitForSelector('#showMenuPanel:popover-open');await key('Escape');
  await p.click('#preview',{button:'right'});await p.waitForSelector('#showMenuPanel:popover-open');await key('Escape');
  await p.click('#sideMode');await p.waitForSelector('nav',{state:'hidden'});
  await p.click('#sideMode');await p.waitForSelector('nav');await p.waitForTimeout(220);
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('select')].filter(el=>el.options.length<=3).length),0);
  await p.click('#headerPlacement ~ button[value=left]');
  assert.equal(await p.evaluate(()=>Bento.header(slide()).placement),'left');
  await key('Control+z');await p.waitForSelector('#headerPlacement ~ button[value=full][aria-pressed=true]');
  await p.click('#footerPanel summary');await p.click('#progressSettings summary');
  await p.click('#pageNumberFormat ~ button[value=number-total]');
  await p.click('#progressPosition ~ button[value=top]');
  await p.click('#footerAlign button[data-position=center]');
  await p.evaluate(()=>document.querySelector('aside').scrollTop=0);
  metrics.segments=await p.evaluate(()=>[project.footer.pageNumberFormat,project.progressBar.position,
    document.querySelector('#footerAlign [aria-pressed=true]').dataset.position]);
  assert.deepEqual(metrics.segments,['number-total','top','center']);
  if(ea){
    await position(p,1920,1230,ea);
    await p.waitForFunction(()=>$('historyToast').hidden);
  }
  await shot('segments');
  if(ea)await position(p,1600,980,ea);
  await p.click('#footerPanel summary');await p.click('#progressSettings summary');
  await p.evaluate(()=>document.querySelector('aside').scrollTop=0);
  await p.click('#deck .active .field[contenteditable=true]');await p.click('#lineChoice');
  await p.click('#spacing ~ button[value="1.45"]');
  assert.equal(await p.inputValue('#spacing'),'1.45');
  await key('Control+z');
  await goPage(5);
  const slot=p.locator('#deck .active .slot').first();
  await slot.click();
  assert(await p.isHidden('#resetCrop'));
  assert.deepEqual(await p.locator('#images button:visible').evaluateAll(all=>all.map(b=>b.id)),
    ['annotate','startCrop','autoTrim','replace','pasteImage','clear','resetZoom']);
  await p.click('#annotate');await p.waitForSelector('#annoTools');await p.click('#finishAnnotations');
  const data=await p.evaluate(async()=>{
    const a=project.assets[selected.imageAssetId],img=new Image();img.src=host.source(a);await img.decode();
    const c=document.createElement('canvas');
    c.width=img.naturalWidth+640;c.height=img.naturalHeight+400;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,320,200);
    return c.toDataURL().split(',')[1];
  });
  const replace=async(name,mimeType,buffer)=>{
    const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.click('#replace')]);
    await picker.setFiles({name,mimeType,buffer});
    await p.waitForFunction(name=>!pending.size&&project.assets[selected.imageAssetId].filename===name,name);
  };
  await replace('CEE.png','image/png',Buffer.from(data,'base64'));
  if(ea)await p.waitForFunction(()=>!$('status').textContent);
  await shot('trim_before');
  const depth=()=>p.evaluate(()=>past.length);
  const before=await depth();
  const trim=async()=>{await p.click('#autoTrim');await p.waitForFunction(()=>!pending.size)};
  await trim();
  assert.equal(await depth(),before+1);
  assert.match(await p.textContent('#status'),/已自动裁除/);
  assert(await p.isVisible('#resetCrop'));
  metrics.trim=await p.evaluate(()=>cropBox(project.assets[selected.imageAssetId],selected.imageCrop));
  assert.deepEqual(metrics.trim,{left:364,top:280,width:1385,height:935});
  assert.equal(await p.evaluate(()=>project.assets[selected.imageAssetId].src.split(',')[1]),data);
  await shot('trim_after');
  await trim();assert.equal(await depth(),before+1);assert.match(await p.textContent('#status'),/无多余白边/);
  await key('Control+z');assert(await p.isHidden('#resetCrop'));
  await key('Control+y');await p.click('#resetCrop');assert(await p.isHidden('#resetCrop'));
  assert.equal(await p.evaluate(()=>project.assets[selected.imageAssetId].src.split(',')[1]),data);
  await p.locator('#zoom').press('End');
  const pan=async(modifier)=>{
    if(modifier)await p.keyboard.down(modifier);
    const r=await slot.boundingBox(),x=r.x+r.width*.45,y=r.y+r.height*.4;
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+18,y+15,{steps:6});await p.mouse.up();
    if(modifier)await p.keyboard.up(modifier);
    return p.evaluate(()=>selected.imageTransform);
  };
  const a=await pan(),b=await pan('Alt');
  assert(a.zoom===1.6&&a.offsetX>0&&a.offsetY>0&&b.offsetX>a.offsetX,JSON.stringify({a,b}));
  await key('Control+z');assert.deepEqual(await p.evaluate(()=>selected.imageTransform),a);
  await slot.dblclick();await p.waitForSelector('.cropEdge');await key('Escape');
  const view=()=>p.evaluate(()=>$('stage').style.translate);
  await p.click('#zoomButton');await p.click('.viewMenu button:text-is("150%")');await p.waitForTimeout(370);
  const initial=await view();
  assert.deepEqual(await pan('Space'),a);assert.notEqual(await view(),initial);
  await key('Control+0');
  const zoom=p.locator('#zoom'),zr=await zoom.boundingBox();
  await zoom.dblclick({position:{x:zr.width-8,y:zr.height/2}});
  assert.deepEqual(await p.evaluate(()=>selected.imageTransform),{zoom:1,offsetX:0,offsetY:0});
  metrics.pan={a,b};
  const svg='<svg width="300" height="180" xmlns="http://www.w3.org/2000/svg"><rect x="20" y="10" width="260" height="140"/></svg>';
  await replace('bounds.svg','image/svg+xml',Buffer.from(svg));await trim();
  metrics.svg=await p.evaluate(()=>cropBox(project.assets[selected.imageAssetId],selected.imageCrop));
  assert.deepEqual(metrics.svg,{left:16,top:6,width:268,height:148});
  const webp=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=256;c.height=140;
    c.getContext('2d').fillRect(16,12,200,121);return c.toDataURL('image/webp').split(',')[1];
  });
  await replace('bounds.webp','image/webp',Buffer.from(webp,'base64'));await trim();
  metrics.webp=await p.evaluate(()=>cropBox(project.assets[selected.imageAssetId],selected.imageCrop));
  assert.deepEqual(metrics.webp,{left:12,top:8,width:208,height:129});
  await goPage(7);await slot.click();await trim();
  assert(await p.isVisible('#resetCrop'));
  await goPage(2);await slot.click();const unchanged=await depth();await trim();assert.equal(await depth(),unchanged);
  await position(p,1280,720,ea);
  for(let i=0;i<8;i++){await p.click('#newTab');await p.waitForFunction(()=>host.idle())}
  await p.waitForFunction(()=>document.querySelectorAll('.docTab').length===10);
  await p.waitForTimeout(500);
  const list=p.locator('.tabList');
  const prev=await list.evaluate(el=>el.scrollLeft);
  await list.hover();await p.mouse.wheel(0,-540);
  await p.waitForFunction(()=>document.querySelector('.tabList.fadeEnd'));
  await p.waitForTimeout(400);
  const next=await list.evaluate(el=>el.scrollLeft);
  assert(next<prev);
  assert(await p.evaluate(()=>document.querySelector('.tabList').getBoundingClientRect().right<$('search').getBoundingClientRect().left));
  metrics.tabs={count:10,prev,next};
  await p.locator('.docTab').nth(1).click();await p.waitForFunction(()=>pages.length===9);
  await p.waitForTimeout(400);
  await shot('tabs');
  console.log(label,JSON.stringify(metrics));
}
(async()=>{
  if(!process.argv.includes('--web'))await desktop(null,(p,ea)=>run(p,'Electron',ea));
  if(!process.argv.includes('--desktop'))for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({viewport:{width:1600,height:980},offline:true});watch(p);
      await p.goto(pathToFileURL(process.env.NOTESLIDE_WEB||'dist/index.html').href);
      await run(p,channel);
    }finally{await b.close()}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(work+'/workspace.json',JSON.stringify({report,external,errors},null,2));
})().catch(err=>{console.error(err);process.exitCode=1});
