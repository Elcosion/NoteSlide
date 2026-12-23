'use strict';
// Test-only window placement simulates a second display without seizing
// another monitor. Both Chromium windows, layers and IPC are real.
const { _electron }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const exe=path.resolve(process.env.NOTESLIDE_EXE||'release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const out=path.resolve('artifacts/v4.0'),tmp=path.resolve('output/v4.0/present');
for(const dir of [out,tmp])fs.mkdirSync(dir,{recursive:true});
const run=fs.mkdtempSync(tmp+'/case-'),file=s=>path.join(run,s),artifact=s=>path.join(out,s);
const env={...process.env,LOCALAPPDATA:file('local'),APPDATA:file('roam'),USERPROFILE:file('home'),TEMP:file('temp'),TMP:file('temp')};
for(const key of ['LOCALAPPDATA','APPDATA','USERPROFILE','TEMP'])fs.mkdirSync(env[key],{recursive:true});
const errors=[],log={display:'simulated second display, actual two Electron renderers',errors};
function watch(p){
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
}
function fixture(i){
  const x=i?174:100,y=i?34:65,w=640,h=350,color=i?'#008578':'#1263D1';
  const text=(x,y,t,a='middle')=>'<text x="'+x+'" y="'+y+'" font-family="Arial" font-size="20" text-anchor="'+a+'" fill="#505A66">'+t+'</text>';
  const pts=Array.from({length:81},(_,j)=>[x+j*8,y+h-h*Math.exp(-j/(i?45:23))]);
  const grid=Array.from({length:6},(_,j)=>'<path d="M'+x+' '+(y+j*h/5)+'h640" stroke="#dfe2e6" stroke-width="1.5"/>'+text(x-14,y+j*h/5+7,((5-j)/5).toFixed(i?4:1),'end')+text(x+j*128,y+h+30,String(j))).join('');
  const plot='<svg xmlns="http://www.w3.org/2000/svg" width="1720" height="1000" viewBox="0 0 860 500"><rect width="860" height="500" fill="white"/>'+
    grid+'<rect x="'+x+'" y="'+y+'" width="640" height="350" fill="none" stroke="#2a3039" stroke-width="2.2"/>'+
    '<polyline points="'+pts.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="4"/>'+
    pts.filter((_,n)=>!(n%8)).map(([cx,cy])=>'<circle cx="'+cx+'" cy="'+cy+'" r="6" fill="'+color+'" stroke="white" stroke-width="2"/>').join('')+
    text(x+w/2,y+h+63,'Time (s)')+text(x-10,y-12,'I / I₀')+'</svg>';
  fs.writeFileSync(file(i+'.svg'),plot);
}
function cli(...args){
  const result=JSON.parse(cp.execFileSync(exe,['--cli',...args],{windowsHide:true,encoding:'utf8',env,timeout:60000}));
  assert(result.ok,JSON.stringify(result).slice(0,800));return result;
}
async function runTest(){
  fixture(0);fixture(1);
  const deck=file('graphs.noteslide');
  fs.writeFileSync(file('graphs.json'),JSON.stringify({
    footer:{text:'SYNTHETIC DATA     /     04.0'},theme:{hideAllAccents:false},slides:[
      {layout:'two-figure-compare',title:'两条衰减曲线，时间尺度相差一倍',subtitle:'将曲线起点归一化，对齐内绘图区后比较同一时刻的剩余强度。',revealEnabled:true,
       cards:[{image:'0.svg',title:'样本 A  ·  快衰减',step:1},{image:'1.svg',title:'样本 B  ·  慢衰减',step:2}],citation:'模拟数据。两图保留不同的小数位数和外边距。'},
      {layout:'blank',title:'如何比较衰减速率？',cards:[{title:'半衰期',body:'强度降至初值的一半所需的时间。'}]},
      {layout:'blank',title:'衰减模型的参数',isBackup:true,cards:[{title:'指数模型',body:'拟合指数曲线时，时间常数决定衰减速率。$$I(t)=I_0e^{-t/\\tau}$$'}]}
    ]}));
  cli('build',file('graphs.json'),'-o',deck);
  const app=await _electron.launch({executablePath:exe,args:['--headless-test','--user-data-dir='+file('profile'),deck],env,timeout:30000});
  app.on('window',watch);
  try{
    const p=await app.firstWindow();
    watch(p);
    await app.evaluate(({dialog,BrowserWindow})=>{
      dialog.showMessageBox=async()=>({response:2});
      BrowserWindow.getAllWindows()[0].setContentSize(1500,910);
    });
    await p.waitForFunction(()=>document.body.dataset.ready&&project.slides.length===3);
    await p.evaluate(()=>{go(0);select(allCards(slide()).find(n=>n.imageAssetId))});
    await p.click('#plotAlign');
    await p.waitForFunction(()=>host.idle()&&allCards(slide()).filter(n=>n.plotBox).length===2);
    const check=()=>p.evaluate(()=>allCards(slide()).filter(n=>n.plotBox).map(n=>{
      const image=nodeEl(n).querySelector('img'),frame=nodeEl(n).getBoundingClientRect(),r=image.getBoundingClientRect();
      const factor=Math.min(r.width/image.naturalWidth,r.height/image.naturalHeight);
      const w=factor*image.naturalWidth,h=factor*image.naturalHeight;
      const y=r.y+(r.height-h)/2,x=r.x+(r.width-w)/2;
      const b=n.plotBox;
      return {box:b,top:y+b.y*h,bottom:y+(b.y+b.h)*h,contained:x>=frame.x-.1&&y>=frame.y-.1&&x+w<=frame.right+.1&&y+h<=frame.bottom+.1};
    }));
    await p.waitForFunction(()=>[...pages[0].querySelectorAll('.picture img')].every(i=>i.naturalWidth));
    const [a,b]=await check();
    log.axes=[a,b];
    assert(a.contained&&b.contained&&Math.abs(a.top-b.top)<.2&&Math.abs(a.bottom-b.bottom)<.2,JSON.stringify(log.axes));
    await p.keyboard.press('Control+z');assert.equal((await check()).length,0);
    await p.keyboard.press('Control+y');assert.equal((await check()).length,2);
    await p.evaluate(()=>select(allCards(slide()).find(n=>n.imageAssetId)));
    await p.click('#plotEdit');await p.waitForSelector('#plotEditor');
    const edge=await p.locator('#plotEditor [data-edge=w]').boundingBox();
    await p.mouse.move(edge.x+4,edge.y+4);await p.mouse.down();await p.mouse.move(edge.x+18,edge.y+4);await p.mouse.up();
    await p.click('#plotConfirm');assert((await check())[0].box.x>a.box.x);
    await p.keyboard.press('Control+z');
    const pdf=artifact('plotbox_aligned_showcase.pdf');
    const staged=file('showcase.pdf');
    await app.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath})},staged);
    await p.evaluate(()=>printSlides(false));assert.equal(fs.readFileSync(staged).toString('ascii',0,4),'%PDF');
    fs.copyFileSync(staged,pdf);
    await p.click('#showMenu');await p.click('#showPreflight');
    await p.waitForSelector('#goLive:enabled');
    log.preflight=await p.innerText('.checkList');
    assert.equal(await p.locator('.checkList>div').count(),7);
    await p.screenshot({path:artifact('preflight.png')});
    await p.click('#goLive');await p.waitForSelector('#showCurrent .sheet');await p.keyboard.press('Escape');
    await p.waitForSelector('#presentation',{state:'hidden'});
    await app.evaluate(({screen,BrowserWindow})=>{
      // Keep both windows off the user's displays. BrowserWindow dimensions
      // still feed the same renderer metrics used on the physical screens.
      const win=BrowserWindow.getAllWindows()[0];win.hide();
      const show=BrowserWindow.prototype.showInactive;
      BrowserWindow.prototype.showInactive=function(){this.setIgnoreMouseEvents(true);this.setOpacity(.01);show.call(this)};
      BrowserWindow.prototype.setFullScreen=function(){};
      BrowserWindow.prototype.focus=function(){};
      BrowserWindow.prototype.setBounds=function(){};
      const primary={...screen.getPrimaryDisplay(),bounds:{x:0,y:0,width:1600,height:900}};
      Object.defineProperty(screen,'getAllDisplays',{configurable:true,value:()=>[primary,{...primary,id:primary.id+1}]});
    });
    const seen=app.waitForEvent('window',{timeout:15000});
    await p.evaluate(()=>startShow('dual'));
    const spectator=await seen;
    await spectator.waitForFunction(()=>document.body.dataset.ready&&document.querySelector('#presentation.audienceOnly'));
    const send=k=>p.keyboard.press(k);
    await send('ArrowRight');await send('ArrowRight');
    await spectator.waitForFunction(()=>!document.querySelector('#showCurrent .waiting'));
    const remote=()=>spectator.evaluate(()=>document.querySelector('#showCurrent').innerHTML);
    const before=await remote();
    await send('q');await p.waitForSelector('#qaSearch');
    await p.fill('#qaSearch','衰减');
    await p.waitForSelector('.qaThumb .sheet');
    assert.equal(await p.locator('.qaResults button').count(),3);
    await p.waitForTimeout(240);
    const capture=async(index,filename)=>{
      const data=await app.evaluate(async({BrowserWindow},index)=>{
        const w=BrowserWindow.getAllWindows().sort((a,b)=>a.id-b.id)[index];
        return (await w.webContents.capturePage(undefined,{stayHidden:true})).toDataURL();
      },index);
      assert(data.length>18000);
      if(index===1)assert(await p.evaluate(async data=>{
        const img=new Image();img.src=data;await img.decode();
        const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height;
        const c=cv.getContext('2d');c.drawImage(img,0,0);
        return c.getImageData(img.width*.7,img.height*.92,1,1).data[1]<150 && c.getImageData(img.width*.27,img.height*.61,1,1).data[1]>180;
      },data),'Captured audience frame must show bright center and dimmed surroundings');
      fs.writeFileSync(artifact(filename),Buffer.from(data.split(',')[1],'base64'));
    };
    await capture(0,'qa_search.png');
    await p.fill('#qaSearch','时间常数');
    assert.equal(await p.locator('.qaResults button').count(),1);
    assert.equal(await p.innerText('.qaNumber'),'B1');
    assert.equal(await remote(),before);
    assert.equal(await spectator.locator('#qaSearch').count(),0);
    await send('Enter');
    await spectator.waitForSelector('#showCurrent[data-index="2"]');
    await send('Backspace');
    await spectator.waitForSelector('#showCurrent[data-index="0"]');
    assert.equal(await spectator.locator('#showCurrent .waiting').count(),0);
    await send('l');
    await p.evaluate(()=>{
      const target=document.querySelector('#showCurrent'),r=target.firstElementChild.getBoundingClientRect();
      target.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:r.x+r.width*.27,clientY:r.y+r.height*.645}));
      target.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:-400}));
    });
    await spectator.waitForFunction(()=>document.querySelector('#spotMask').style.background.includes('122px'));
    await p.waitForTimeout(250);
    const gradient=await p.locator('#spotMask').evaluate(el=>el.style.background);
    await spectator.waitForFunction(g=>document.querySelector('#spotMask').style.background===g,gradient);
    assert.match(gradient,/at 2[67].*% 64.*%/);
    await p.waitForTimeout(900);await capture(1,'spotlight.png');
    log.spotlight=gradient;log.jump='B1 → 01, both cards revealed';log.audience='unchanged during query';
    await send('Escape');await p.waitForSelector('#presentation',{state:'hidden'});
    assert.deepEqual(errors,[]);
    fs.writeFileSync(artifact('presentation.json'),JSON.stringify(log,null,2));
    console.log('Presentation, preflight, audience sync and plot alignment passed',log);
  }finally{await app.evaluate(({app})=>app.exit(0)).catch(()=>{})}
}
runTest().catch(err=>{console.error(err,log);process.exitCode=1});
