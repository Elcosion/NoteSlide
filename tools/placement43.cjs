const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
async function run(channel){
 const root=fs.mkdtempSync(path.resolve('output/v5.0/editor-')),desktop=channel==='desktop';
 const c=desktop?await require('playwright')._electron.launch({
   executablePath:path.resolve('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe'),
   args:['--user-data-dir='+path.join(root,'profile'),'--headless-test'],
   env:{...process.env,HOME:root,USERPROFILE:root,APPDATA:root,LOCALAPPDATA:root,TMP:root,TEMP:root}
 }):await chromium.launchPersistentContext(root,{channel,headless:true,offline:true,acceptDownloads:true,viewport:{width:1440,height:900}});
 const p=desktop?await c.firstWindow():c.pages()[0],log=[];p.setDefaultTimeout(4500);
 p.on('pageerror',e=>{console.log(e.stack.slice(0,500));log.push(e.message)});
 p.on('console',m=>{if(m.type()==='error')log.push(m.text().slice(0,200))});
 p.on('request',r=>{if(/^https?:/.test(r.url()))log.push(r.url())});
 try{
 if(!desktop)await p.goto(require('node:url').pathToFileURL(path.resolve('dist/index.html')).href);
 await p.waitForSelector('body[data-ready]');

 const count=()=>p.evaluate(()=>slide().freeElements?.length||0);
 async function drag(x,y,u,v){
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(u,v,{steps:7});await p.mouse.up();
 }
 async function resize(offset){
   assert.equal(await p.locator('#deck .active .freeHandle').count(),8);
   const h=await p.locator('#deck .active .freeHandle[data-dir=se]').boundingBox();
   const x=h.x+h.width/2,y=h.y+h.height/2;
   await drag(x,y,x-offset,y-offset*.5);
 }
 await p.evaluate(()=>go(1));
 const first=p.locator('#deck .active .slot').first();
 await first.click();await resize(3);assert.equal(await count(),0);
 await resize(45);assert.equal(await count(),1);
 await p.click('#restoreFlow button');assert.equal(await count(),0);
 await resize(42);await p.keyboard.press('Control+z');assert.equal(await count(),0);
 await first.dblclick();assert.equal(await p.locator('.cropLayer').count(),1);
 await p.keyboard.press('Escape');
 await p.evaluate(()=>go(2));
 await p.locator('#deck .active .cell').first().click();
 await resize(34);assert.equal(await count(),1);
 assert.equal(await p.evaluate(async()=>{
   const s=slide(),n=s.freeElements[0],c=Placement.origin(s,n).c;
   Placement.anchor(n,c);
   const d=(await archive.open(archive.pack(project))).doc;
   const clone=d.slides[current].freeElements[0];
   return clone.placement.parentCardId===c.id&&clone.table.rows.length===n.table.rows.length;
 }),true);
 await p.click('#restoreFlow button');assert.equal(await count(),0);
 await p.evaluate(()=>{
   const s=Bento.createSlide('blank'),keys=Object.keys(project.assets);
   for(let i=0;i<4;i++)Placement.append(s,Placement.free({id:uid(),type:'free-image',
     rect:{x:100+i%2*295,y:105+Math.floor(i/2)*151,w:200,h:130},imageAssetId:keys[i%keys.length]}));
   project.slides=[s];current=0;redraw();
 });
 await p.waitForTimeout(200);
 const r=await p.locator('#deck .active').first().boundingBox();
 const k=r.width/960;
 await drag(r.x+65*k,r.y+85*k,r.x+690*k,r.y+445*k);
 assert.equal(await p.evaluate(()=>picked.length),4);
 await p.click('#organizeGrid');
 assert.equal(await p.evaluate(()=>Object.keys(slide().cards).length),4);
 assert.equal(await count(),0);
 await p.keyboard.press('Control+z');assert.equal(await count(),4);
 const a=p.locator('#deck .active .freeElement').first();
 const screen=await a.boundingBox();
 const cx=screen.x+screen.width/2,cy=screen.y+screen.height/2;
 await p.keyboard.down('Control');
 await drag(cx,cy,cx+60,cy+23);
 await p.keyboard.up('Control');
 assert.equal(await count(),5);
 await p.keyboard.press('Control+z');assert.equal(await count(),4);
 await p.waitForTimeout(540);
 await p.keyboard.down('Alt');await drag(cx,cy,cx+40,cy+31);await p.keyboard.up('Alt');
 assert.ok(Math.abs((await a.boundingBox()).x-screen.x-40)<2);
 await p.keyboard.press('Control+z');assert.equal(await count(),4);
 const sanitized=await p.evaluate(async()=>{
   const s=slide(),images=s.freeElements;
   const n=images[0],card=makeBasicPaper('text');
   card.blocks[0].doc=rich('public-marker');
   insertNode(card);
   Placement.anchor(n,card);paint(0);select(card);addBlock('copy');
   if(!s.freeElements.some(b=>Placement.belongs(b,selected)))throw Error('missing attachment');
   const copy=selected;
   Bento.remove(s,copy);
   if(s.freeElements.some(b=>Placement.belongs(b,copy)))throw Error('orphaned copy');
   n.imageCrop={left:.125,right:.125,top:.125,bottom:.125};
   n.placement.stashedText='sensitive-marker';
   n.imageSource={linked:true,localPath:'C:/synthetic/sensitive-marker.png',mtimeMs:1,fileHash:'a'.repeat(64)};
   images[1].imageCrop={...n.imageCrop};
   const raw=archive.pack(project);
   const {encoded,audit}=await PublicCopy.clean(raw.toBase64());
   const entries=Object.values(archive.unzip(Uint8Array.fromBase64(encoded))).map(a=>new TextDecoder().decode(a));
   return [audit.before.crops,audit.after.crops,audit.after.paths,entries.some(v=>v.includes('sensitive-marker')),entries.some(v=>v.includes('public-marker'))];
 });
 assert.deepEqual(sanitized,[2,0,0,false,true]);
 const [start,end,original]=await p.evaluate(()=>{
   const s=Bento.createSlide('blank');
   const c=makeBasicPaper('text'),d=makeBasicPaper('text');
   Bento.insert(s,c,null);Bento.insert(s,d,null);Bento.flow(s);Bento.layout(s,project.theme);
   project.slides=[s];current=0;redraw();
   const n={type:'free-text',id:uid(),zIndex:1,rect:{x:c.rect.x+32,y:c.rect.y+40,w:60,h:32},defaultFontSizePt:16,doc:rich('Label')};
   Placement.append(s,Placement.anchor(n,c));paint(0);
   const point=el=>{const b=el.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]};
   return [point(nodeEl(c).querySelector('.cardGrab')),point(nodeEl(d)),n.rect.x];
 });
 await drag(...start,...end);
 const moved=await p.evaluate(()=>slide().freeElements[0].rect.x);
 assert.ok(Math.abs(original-moved)>200);
 await p.keyboard.press('Control+z');
 assert.ok(Math.abs(await p.evaluate(()=>slide().freeElements[0].rect.x)-original)<1);
 assert.deepEqual(log,[]);console.log(channel,'OK')
 }finally{
   console.log('errors',log);
   if(desktop)await c.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
   await c.close();
 }
}
(async()=>{for(const channel of process.argv.length>2?process.argv.slice(2):['chrome','msedge'])await run(channel)})().catch(e=>{console.error(e);process.exitCode=1})
