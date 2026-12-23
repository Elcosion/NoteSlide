const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
async function run(channel){
 const c=await chromium.launchPersistentContext(fs.mkdtempSync(path.resolve('output/v5.0/editor-')),{channel,headless:true,offline:true,acceptDownloads:true,viewport:{width:1440,height:900}});
 const p=c.pages()[0],log=[];p.setDefaultTimeout(4500);
 p.on('pageerror',e=>{console.log(e.stack.slice(0,500));log.push(e.message)});
 p.on('console',m=>{if(m.type()==='error')log.push(m.text().slice(0,200))});
 p.on('request',r=>{if(/^https?:/.test(r.url()))log.push(r.url())});
 try{
 await p.goto(require('node:url').pathToFileURL(path.resolve('dist/index.html')).href);
 await p.waitForSelector('body[data-ready]');

 await p.evaluate(()=>{project.slides[1].revealEnabled=false;project.slides[1].density='compact';go(1)});
 await p.waitForTimeout(250);
 assert.equal(await p.isDisabled('#hideAccents'),true);
 await p.click('#globalTab');
 await p.locator('#deck .active').click({position:{x:4,y:4}});
 assert.equal(await p.getAttribute('#globalTab','aria-pressed'),'true');
 await p.click('#hideAllAccents');
 await p.click('#defaultRevealEnabled');
 await p.click('.segments:has(#globalDensity) button[value=spacious]');
 assert.deepEqual(await p.evaluate(()=>[$('hideAccents').disabled,$('revealEnabled').disabled,$('revealEnabled').checked,$('pageDensity').disabled,$('pageDensity').value,slide().density]),[false,true,true,true,'spacious','compact']);
 await p.click('#defaultRevealEnabled');await p.click('.segments:has(#globalDensity) button[value=local]');
 assert.deepEqual(await p.evaluate(()=>[$('revealEnabled').checked,$('pageDensity').value]),[false,'compact']);
 await p.click('#footerPanel summary');await p.click('#showFooterText');await p.click('#showPageNumber');
 assert(await p.isDisabled('#hideFooter'));
 await p.click('#showFooterText');assert(!await p.isDisabled('#hideFooter'));
 await p.click('#currentTab');
 console.log('global + local OK');
 const geom=()=>p.evaluate(()=>{const c=Object.values(slide().cards)[0];const title=c.blocks.find(x=>x.kind==='title');return [title.rect.x-c.step.rect.x-c.step.rect.w,title.rect.y-c.step.rect.y,parseFloat(nodeEl(c.step).style.fontSize)/parseFloat(nodeEl(title).style.fontSize)]});
 const metrics=await geom();console.log(metrics);
 assert(Math.abs(metrics[0]-10)<.01&&metrics[1]===0&&Math.abs(metrics[2]-.82)<.01);
 const img=()=>p.locator('#deck .active .card .slot');
 const info=()=>p.evaluate(()=>allCards(slide()).filter(n=>n.type==='image').map(n=>[n.imageAssetId,n.imageTransform?.zoom,plain(parentOf(n).blocks.find(b=>b.kind==='title')?.doc)]));
 await img().first().click();
 await p.click('#percent');await p.fill('.numberEntry','125');await p.keyboard.press('Enter');
 assert.equal((await info())[0][1],1.25);
 const before=await info();
 const pt=async n=>{const r=await img().nth(n).boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
 await p.mouse.move(...await pt(0));await p.mouse.down();await p.keyboard.down('Shift');
 await p.mouse.move(...await pt(1),{steps:12});await p.waitForSelector('.swapHint');
 await p.mouse.up();await p.keyboard.up('Shift');
 assert.deepEqual(await info(),[before[1],before[0],before[2]]);
 await p.keyboard.press('Control+z');assert.deepEqual(await info(),before);
 console.log('zoom, swap with title & undo OK');
 await p.evaluate(()=>setBackup([2,3,4],true));
 await p.click('#backupBar');
 assert.equal(await p.locator('#pages .thumb:visible').count(),2);
 await p.click('#counter');await p.fill('.numberEntry','B3');await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>current),4);
 await p.click('#counter');await p.fill('.numberEntry','2');await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>current),1);
 await p.locator('#pages .thumb:visible').nth(1).click({button:'right'});await p.click('#copyLayout');
 const blank=await p.evaluate(()=>[current,project.slides.length,slide().notes,allCards(slide()).some(n=>n.imageAssetId||n.doc&&plain(n.doc)),allCards(slide()).filter(n=>n.type==='image').length]);
 assert.deepEqual(blank,[2,6,'',false,3]);
 await p.keyboard.press('Control+z');assert.equal(await p.evaluate(()=>project.slides.length),5);
 console.log('backup folding, page jump, copy layout OK');
 assert.deepEqual(log,[]);console.log(channel,'OK')
 }finally{console.log('errors',log);await c.close()}
}
(async()=>{for(const channel of process.argv.length>2?process.argv.slice(2):['chrome','msedge'])await run(channel)})().catch(e=>{console.error(e);process.exitCode=1})
