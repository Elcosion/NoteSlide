// Regenerate a synthetic .pptx, exercise both conversion modes and verify the
// editable document, native positioning, speaker notes, PDF and MCP response.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const zip=require('../src/vendor/fflate.js'),cp=require('node:child_process'),{createCanvas}=require('@napi-rs/canvas');
const root=path.resolve(__dirname,'..'),out=path.join(root,'artifacts/v4.0');
const work=path.join(root,'output/v4.0/ppt');
fs.mkdirSync(work,{recursive:true});fs.mkdirSync(out,{recursive:true});
const dir=fs.mkdtempSync(path.join(work,'run-'));
const file=name=>path.join(dir,name);
const exe=path.resolve(root,'release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const env={...process.env,TEMP:dir,TMP:dir,APPDATA:file('roaming'),LOCALAPPDATA:file('local'),USERPROFILE:file('home')};
for(const k of ['APPDATA','LOCALAPPDATA','USERPROFILE'])fs.mkdirSync(env[k]);
const sandbox={console,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,setTimeout,clearTimeout,Promise};
sandbox.window=sandbox.self=sandbox;
const Pptx=vm.runInNewContext(fs.readFileSync(path.join(root,'src/vendor/pptxgen.bundle.js'),'utf8')+'\n;PptxGenJS',sandbox);
const curve=(x,k)=>Math.exp(-k*x);
function plot(rates){
  const canvas=createCanvas(1600,960),ctx=canvas.getContext('2d');
  ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,1600,960);
  const left=170,top=127,w=1300,h=660;
  function line(x,y,X,Y,c,width){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();
  }
  ctx.fillStyle='#3F4D61';ctx.font='36px Arial';
  for(let i=0;i<5;i++){
    const y=top+h*(1-i/4),x=left+i*w/4;
    line(left,y,left+w,y,'#DBE3ED',2);line(x,top,x,top+h,'#DBE3ED',2);
    ctx.textAlign='right';ctx.fillText((i/4).toFixed(2),left-20,y+12);
    ctx.textAlign='center';ctx.fillText(String(i),x,top+h+55);
  }
  ctx.textAlign='left';ctx.fillText('I(t) / I(0)',left-40,78);ctx.fillText('t  (s)',left+w-52,915);
  line(left,top,left,top+h,'#3F4D61',4);line(left,top+h,left+w,top+h,'#3F4D61',4);
  for(const k of rates){
    const c=k===.5?'#1369D6':'#00826D';
    ctx.fillStyle=c;ctx.font='bold 42px Arial';ctx.fillText('k = '+k.toFixed(1)+' /s',left+w-350,top+(k===.5?90:170));
    const y=x=>top+h*(1-curve(x,k));
    for(let j=1;j<=250;j++)line(left+(j-1)*w/250,y(4*(j-1)/250),left+j*w/250,y(4*j/250),c,8);
    for(let j=0;j<=4;j++){ctx.beginPath();ctx.arc(left+j*w/4,y(j),13,0,Math.PI*2);ctx.fill()}
  }
  return 'data:image/png;base64,'+canvas.toBuffer('image/png').toString('base64');
}
async function sample(){
  const deck=new Pptx();deck.layout='LAYOUT_WIDE';
  deck.author='NoteSlide';deck.title='Exponential decay · synthetic demonstration';
  const page=(title,note)=>{
    const s=deck.addSlide();
    s.addText(title,{x:.55,y:.25,w:12.1,h:.78,fontSize:30,bold:true,color:'1D2636',margin:0});
    s.addNotes(note);return s;
  };
  const s=page('两组衰减曲线的起点相同，下降速度不同','模拟数据。比较 t = 2 s 时两条曲线的剩余强度。');
  [.5,1].forEach((k,i)=>{
    const x=.57+i*6.24;
    s.addText('组 '+(i?'B':'A')+'    /    k = '+k.toFixed(1)+' s⁻¹',{x,y:1.34,w:5.85,h:.52,fontSize:20,bold:true,color:i?'00826D':'1369D6',margin:0});
    s.addImage({x,y:1.98,w:5.85,h:3.51,data:plot([k])});
    s.addText('2 秒后剩余初值的 '+(curve(2,k)*100).toFixed(1)+'%。',{x,y:5.89,w:5.85,h:.7,fontSize:17,margin:0});
  });
  const t=page('按秒取样，比较两组相对强度','表中数值直接由 exp(−kt) 计算，保留四位小数。');
  t.addTable([['时间 / s','A 组 · I / I₀','B 组 · I / I₀'],...[0,1,2,3,4].map(x=>[String(x),curve(x,.5).toFixed(4),curve(x,1).toFixed(4)])],
    {x:.6,y:1.6,w:12,h:4.5,colW:[3,4.5,4.5],rowH:.72,autoPage:false,border:{type:'solid',color:'D5DDE8',pt:.55},fontSize:18,align:'center'});
  const f=page('衰减常数增大一倍，半衰期减半','示意图仅用于验证演示文稿转换。');
  f.addImage({x:2.6,y:1.21,w:8.05,h:4.83,data:plot([.5,1])});
  f.addText('A 组半衰期约为 1.39 s，B 组约为 0.69 s。',{x:.6,y:6.37,w:12,h:.65,fontSize:19});
  return new Uint8Array(await deck.write({outputType:'uint8array'}));
}
function run(args,input,ok=true){
  const result=cp.spawnSync(exe,args,{env,cwd:dir,input,encoding:'utf8',windowsHide:true,timeout:90000});
  assert.equal(result.status,ok?0:1,result.stdout||result.stderr);
  return JSON.parse(result.stdout.trim());
}
const cli=(...args)=>run(['--cli',...args]);
(async()=>{
  const source=file('synthetic.pptx'),deck=file('imported_from_pptx.noteslide'),native=file('native.noteslide');
  fs.writeFileSync(source,await sample());
  const bento=cli('import-pptx',source,'-o',deck);
  console.log('Bento',bento);
  assert.equal(bento.stats.images,3);assert.equal(bento.stats.tables,1);assert.equal(bento.stats.notes,3);
  const inspect=cli('inspect',deck);
  assert.deepEqual(inspect.slides.map(s=>s.layout),['two-figure-compare','blank','single-figure-conclusion']);
  assert.equal(inspect.slides[1].cards[0].blocks.find(b=>b.table).table[3][1],'0.3679');
  assert.match(inspect.slides[0].notes,/模拟数据/);
  assert.equal(inspect.slides[0].title,'两组衰减曲线的起点相同，下降速度不同');
  assert.equal(inspect.slides[0].cards[0].blocks.find(b=>b.role==='title').text,'组 A    /    k = 0.5 s⁻¹');
  assert(inspect.slides[2].cards.some(c=>c.blocks.some(b=>b.text?.includes('1.39'))));
  const call={id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'noteslide_import_pptx',arguments:{source,output:native,mode:'native',autoTrim:true}}};
  const response=run(['--mcp'],JSON.stringify(call)+'\n');
  assert(!response.result.isError,JSON.stringify(response));
  const {slides}=JSON.parse(zip.strFromU8(zip.unzipSync(fs.readFileSync(native))['project.json']));
  const image=slides[0].freeElements.find(n=>n.type==='free-image');
  assert(image.imageCrop&&Math.abs(image.rect.x-.57*72)<.1&&image.zIndex===2);
  assert.equal(slides[1].freeElements[1].type,'free-table');
  assert.equal(slides[0].freeElements[0].doc.blocks[0].runs[0].bold,true);
  const pdf=file('imported_from_pptx.pdf'),result=cli('render',deck,'--pdf',pdf);
  assert(result.ok,JSON.stringify(result.diagnostics));
  assert.equal(fs.readFileSync(pdf).toString('ascii',0,4),'%PDF');
  for(const item of [source,deck,pdf])fs.copyFileSync(item,path.join(out,path.basename(item)));
  fs.writeFileSync(path.join(out,'pptx_import.json'),JSON.stringify({bento:bento.stats,native:response.result.structuredContent.stats,diagnostics:result.diagnostics},null,2));
  console.log('CLI and MCP dual import verified',dir);
  if(process.argv.includes('--web'))await web();
})().catch(e=>{console.error(e);process.exitCode=1});

async function web(){
  const {chromium}=require('playwright'),results=[];
  for(const channel of ['chrome','msedge']){
   const browser=await chromium.launchPersistentContext(fs.mkdtempSync(file(channel+'-')),{offline:true,acceptDownloads:true,channel,headless:true,timeout:15000});
   try{
   const p=await browser.newPage();p.setDefaultTimeout(9000);
   const errors=[];p.on('pageerror',e=>{console.error(e);errors.push(e.message)});p.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,200));errors.push(m.text().slice(0,200))}});p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
   await p.goto(require('node:url').pathToFileURL(path.join(root,'dist/index.html')).href);
   await p.waitForFunction(()=>document.body.dataset.ready);
   assert(await p.evaluate(()=>!globalThis['ns:pptx-read']));
   for(const mode of ['bento','native']){
     const choose=p.waitForEvent('filechooser');
     await p.click('#fileMenu');await p.click('#importPptx');
     await (await choose).setFiles(path.join(out,'synthetic.pptx'));
     await p.check('#pptxMode input[value="'+mode+'"]');
     await p.click('#startPptxImport');
     await p.waitForFunction(mode=>project.slides.length===3&&host.idle()&&((mode==='native')===!!project.slides[0].freeElements?.length),mode);
     console.log(channel,mode,await p.evaluate(()=>[project.meta.title,project.slides[0].notes]));
   }
   assert.deepEqual(errors,[]);
   results.push({channel,modes:['bento','native'],errors});
   }finally{await browser.close()}
  }
  fs.writeFileSync(path.join(out,'pptx_web.json'),JSON.stringify(results,null,2));
}
