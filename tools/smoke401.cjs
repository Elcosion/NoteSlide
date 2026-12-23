'use strict';
// Synthetic only. No persistent browser profile, system clipboard or user settings.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const zip=require('../src/vendor/fflate.js'),{createCanvas}=require('@napi-rs/canvas'),{chromium}=require('playwright');
const dir=path.resolve('output/v4.0.1');
fs.mkdirSync(dir,{recursive:true});
const file=name=>path.join(dir,name);
async function fixture(){
  const sandbox={console,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,setTimeout,clearTimeout,Promise};
  sandbox.window=sandbox.self=sandbox;
  const Pptx=vm.runInNewContext(fs.readFileSync('src/vendor/pptxgen.bundle.js','utf8')+'\n;PptxGenJS',sandbox);
  const deck=new Pptx();deck.layout='LAYOUT_WIDE';
  const canvas=createCanvas(880,400),ctx=canvas.getContext('2d');
  ctx.fillStyle='#F2F7FD';ctx.fillRect(0,0,880,400);
  ctx.fillStyle='#2183E6';
  for(let i=0;i<12;i++)ctx.fillRect(i*70+25,340-i*24,53,30+i*24);
  const data='data:image/png;base64,'+canvas.toBuffer('image/png').toString('base64');
  for(let i=0;i<3;i++){
    const s=deck.addSlide(),text=(t,x,y,w,size=11)=>s.addText(t,{x,y,w,h:size>20?.55:.25,fontSize:size,margin:0});
    text(['环境记录 · 15 组模拟样本','多图布局 · 并排对照','单图布局 · 安全区'][i],.5,.28,11,29);
    if(!i){
      const rows=[['序号','温度','湿度','说明与记录'],...Array.from({length:15},(_,j)=>[String(j+1),String(18+j),String(65-j),'模拟环境记录，批次 '+(j+1)])];
      s.addTable(rows,{x:.65,y:1.28,w:12,h:5.3,fontSize:11,margin:.01,autoPage:false});
    }else if(i===1)for(let j=0;j<6;j++)s.addImage({data,x:.4+j%3*4.2,y:1.2+Math.floor(j/3)*2.8,w:4,h:2.5});
    else s.addImage({data,x:.5,y:1.15,w:12.3,h:5.55});
    text('Synthetic series',.4,7.05,3);text('2026/12/23',5,7.05,2);text((i+1)+'/3',11.8,7.05,1);
    if(!i){text('Lab footer',.8,6,2);text('2026/12/24',5,6,2);text('99',10,6,1)}
  }
  const files=zip.unzipSync(new Uint8Array(await deck.write({outputType:'uint8array'})));
  const key='ppt/slides/slide1.xml';
  files[key]=zip.strToU8(zip.strFromU8(files[key]).replace(/<p:sp>[\s\S]*?<\/p:sp>/g,sp=>{
    const type=sp.includes('Lab footer')?'ftr':sp.includes('2026/12/24')?'dt':sp.includes('>99<')?'sldNum':'';
    return type?sp.replace(/<p:nvPr><\/p:nvPr>/,'<p:nvPr><p:ph type="'+type+'"/></p:nvPr>'):sp;
  }));
  assert.equal((zip.strFromU8(files[key]).match(/<p:ph /g)||[]).length,3);
  fs.writeFileSync(file('synthetic.pptx'),zip.zipSync(files));
}
async function smoke(channel){
  const context=await chromium.launchPersistentContext(fs.mkdtempSync(file(channel+'-')),{channel,headless:true,offline:true,viewport:{width:1520,height:900}});
  const p=context.pages()[0],errors=[];
  p.setDefaultTimeout(5500);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,200))}});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  try{
    await p.goto(require('node:url').pathToFileURL(path.resolve('dist/index.html')).href);
    await p.waitForSelector('body[data-ready]');
    await p.setInputFiles('#importPowerPointFile',file('synthetic.pptx'));
    await p.click('#startPptxImport');
    await p.waitForSelector('#pptxReport');
    const report=await p.innerText('#pptxReport');
    console.log(channel,report);assert.match(report,/剥离 12 处/);
    await p.click('#pptxReport button.primary');
    await p.waitForTimeout(240);
    const evalPage=fn=>p.evaluate(fn);
    const stats=await evalPage(()=>{
      const grid=pages[0].querySelector('.dataTable'),n=grid.nodeModel;
      check(pages[0]);
      return {footer:project.footer,cols:n.colWeights,compact:n.compact,rows:n.rows.length,over:grid.querySelectorAll('.overflow').length,
        font:grid.querySelector('.cell').style.fontSize,heights:grid.firstChild.dataset.heights,density:slide().density};
    });
    console.log(stats);
    assert.equal(stats.rows,16);assert(stats.compact&&stats.cols[3]>stats.cols[0]);assert.equal(stats.over,0);
    assert.match(stats.footer.text,/Synthetic series/);assert.match(stats.footer.text,/Lab footer/);
    await p.screenshot({path:file(channel+'-table.png')});
    const warnings=await evalPage(()=>{
      const n=pages[0].querySelector('.dataTable').nodeModel;
      n.colWeights=[1,1,1,.02];paint(0);AutoFit.flush();check(pages[0]);
      return [$('issues').childElementCount,$('issues').textContent];
    });
    console.log('issues',warnings);assert.equal(warnings[0],1);assert.match(warnings[1],/处单元格/);
    await p.click('#issues .issue button:last-child');
    await p.waitForFunction(()=>pages[0].querySelector('.dataTable').nodeModel.colWeights[3]===.45);
    assert.equal(await evalPage(()=>pages[0].querySelectorAll('.cell.overflow').length),0);
    const drag=async(locator,dx,dy)=>{
      const b=await locator.boundingBox(),x=b.x+b.width*.39,y=b.y+b.height/2;
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:6});await p.mouse.up();
      await p.waitForTimeout(125);
    };
    const row=i=>p.locator('#deck .active .rowTrack').nth(i);
    const heights=()=>evalPage(()=>pages[0].querySelector('.dataTable').nodeModel.rowHeightsPt);
    await drag(row(0),0,10);
    await drag(row(3),0,7);
    const h=await heights();
    console.log('custom heights',h);assert(h[0]>28&&h[3]>26);
    const packed=await evalPage(()=>archive.pack(project).toBase64());
    fs.writeFileSync(file(channel+'.noteslide'),Buffer.from(packed,'base64'));
    const data=await evalPage(async()=>new Uint8Array(await powerPointBytes()).toBase64());
    const entries=zip.unzipSync(Buffer.from(data,'base64'));
    const xml=i=>zip.strFromU8(entries['ppt/slides/slide'+i+'.xml']);
    const measured=[...xml(1).matchAll(/<a:tr h="(\d+)"/g)].map(m=>+m[1]/12700);
    console.log('PPTX',measured.slice(0,5));
    for(const i of [0,3])assert(Math.abs(measured[i]-h[i])<.01);
    assert.match(xml(3),/<p:pic>/);
    await row(3).dblclick();
    assert.equal((await heights())[3],undefined);
    await p.keyboard.press('Control+z');assert.equal((await heights())[3],h[3]);
    await drag(p.locator('#inspectorGrip'),-82,0);
    const rail=()=>evalPage(()=>document.querySelector('.railRight').offsetWidth);
    assert.equal(await rail(),374);
    await p.dblclick('#inspectorGrip');await p.waitForTimeout(390);assert.equal(await rail(),292);
    const changeMode=async mode=>{
      await p.click('#pptxStrategy button[value="'+mode+'"]');
      await p.waitForFunction(mode=>slide().pptxMode===mode,mode);
    };
    await changeMode('native');
    assert.equal(await evalPage(()=>slide().freeElements.length),2);
    await changeMode('bento');assert.equal((await heights())[0],h[0]);
    await evalPage(()=>{go(1);workspaceSync()});
    const six=await evalPage(()=>[slide().density,pages[1].querySelectorAll('.slot').length,pages[1].querySelectorAll('.field.blank').length]);
    console.log('six',six);assert.equal(six[0],'compact');assert.equal(six[1],6);assert.equal(six[2],0);
    await evalPage(()=>select(Object.values(slide().cards)[0]));
    await p.waitForTimeout(200);
    assert(await evalPage(()=>$('quick').getBoundingClientRect().top>=nodeEl(slide().elements.find(n=>n.role==='page-title')).getBoundingClientRect().bottom));
    await evalPage(()=>select(null));
    await p.click('.density:has(#pageDensity) button[value="spacious"]');
    assert.equal(await evalPage(()=>Math.min(...Object.values(slide().cards).map(c=>c.rect.x))),44);
    await evalPage(()=>{go(2);workspaceSync()});
    const big=await evalPage(()=>{const c=Object.values(slide().cards)[0];return [slide().fullFigure,c.rect,c.blocks.map(b=>[b.kind||b.type,b.rect]),!!pages[2].querySelector('.fullFigure')]});
    console.log('full',JSON.stringify(big));assert(big[0]&&big[3]);assert.equal(big[1].w,big[2][0][1].w);
    await changeMode('bitmap');
    assert.equal(await evalPage(()=>slide().freeElements[0].type),'free-image');
    await changeMode('bento');
    await evalPage(()=>select(Object.values(slide().cards)[0]));
    await p.click('#quick [data-add=title]');
    await p.keyboard.insertText('模拟图标题');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    assert.equal(await evalPage(()=>plain(Object.values(slide().cards)[0].blocks[0].doc)),'模拟图标题');
    const titleHeight=()=>evalPage(()=>Object.values(slide().cards)[0].blocks.find(b=>b.kind==='title').rect.h);
    const initial=await titleHeight();
    await drag(p.locator('#deck .active .pill.inner').first(),0,30);
    console.log('title',initial,await titleHeight());
    assert((await titleHeight())>initial+8);
    await evalPage(()=>{
      const b=Object.values(slide().cards)[0].blocks[0];
      b.doc=rich('https://example.invalid/'+'u'.repeat(140));paint(current);AutoFit.flush();
    });
    assert(await evalPage(()=>{
      const el=nodeEl(Object.values(slide().cards)[0].blocks[0]);
      return getComputedStyle(el).overflowWrap==='anywhere'&&el.scrollWidth<=el.clientWidth+1;
    }));
    await p.click('#globalTab');await p.click('.density:has(#globalDensity) button[value="spacious"]');
    assert.equal(await evalPage(()=>Object.values(slide().cards)[0].rect.x),44);
    assert.equal(await evalPage(()=>Object.values(project.slides[0].cards)[0].rect.x),20);
    console.log(channel,'PASS');
  }catch(e){
    console.log('status',await p.locator('#status').textContent({timeout:500}).catch(()=>''));throw e;
  }finally{await context.close()}
  assert.deepEqual(errors,[]);
}
function desktop(){
  const cp=require('node:child_process'),exe=path.resolve('release/NoteSlide-win32-x64-4.0.1/NoteSlide.exe');
  const root=fs.mkdtempSync(file('desktop-')),env={...process.env,TEMP:root,TMP:root};
  for(const key of ['USERPROFILE','APPDATA','LOCALAPPDATA'])fs.mkdirSync(env[key]=path.join(root,key));
  function cli(...args){
    const x=cp.spawnSync(exe,['--cli',...args],{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:45000});
    assert.equal(x.status,0,x.stdout||x.stderr);
    return JSON.parse(x.stdout);
  }
  const imported=path.join(root,'import.noteslide');
  const {stats}=cli('import-pptx',file('synthetic.pptx'),'-o',imported);
  assert.equal(stats.footers,12);assert.equal(stats.textBoxes,3);
  const doc=JSON.parse(zip.strFromU8(zip.unzipSync(fs.readFileSync(imported))['project.json']));
  assert.doesNotMatch(JSON.stringify(doc.slides),/Synthetic series|Lab footer|2026\/12\/2[34]/);
  assert.equal(doc.slides.length,3);
  const pdf=path.join(root,'synthetic.pdf');
  cli('render',imported,'--pdf',pdf);
  assert.equal(fs.readFileSync(pdf).subarray(0,4).toString(),'%PDF');
  const edited=file('chrome.noteslide');
  if(fs.existsSync(edited))cli('render',edited,'--pdf',path.join(root,'custom.pdf'),'--png-dir',path.join(root,'renders'));
  console.log('Desktop PASS',root,stats);
}
(async()=>{await fixture();for(const c of process.argv.slice(2))if(c==='desktop')desktop();else await smoke(c)})().catch(e=>{console.error(e);process.exitCode=1});
