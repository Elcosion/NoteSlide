
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
const sustained=process.argv.includes('--sustained');
const baseline=process.argv.includes('--baseline');
const round=process.argv.find(arg=>/^--pair=[123]$/.test(arg));
const prefix=round?'paired'+round.slice(-1)+'-':'';
const name=prefix+(baseline?'baseline':'v32')+(sustained?'-sustained':''),out=path.resolve('output/v3.2');
const p95=values=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
if(process.argv.includes('--paired')){
  for(const i of [1,2,3]) for(const prior of (i%2?[true,false]:[false,true])){
    const args=[__filename,'--pair='+i];
    if(prior)args.push('--baseline');
    cp.execFileSync(process.execPath,args,{stdio:'inherit',windowsHide:true});
  }
  process.exit(0);
}
if(process.argv.includes('--report')){
  const readRows=file=>JSON.parse(fs.readFileSync(file)).data.map(row=>
    Object.fromEntries(['switches','switchFrames','idleFrames'].map(k=>[k,row[k].map(t=>Number(t.toFixed(2)))])));
  const results={};
  for(const key of ['baseline','v32']){
    const version=key==='baseline'?'3.1.0':'3.2.0';
    const raw={},summary={};
    for(const suffix of ['','-sustained']){
      const file=path.join(out,key+suffix+'-perf.json');
      if(key==='baseline'&&!fs.existsSync(file))continue;
      raw[suffix?'sustained':'standard']=readRows(file);
    }
    const paired=[1,2,3].map(i=>path.join(out,'paired'+i+'-'+key+'-perf.json'));
    if(paired.every(f=>fs.existsSync(f)))raw.paired=paired.flatMap(readRows);
    if(!Object.keys(raw).length) continue;
    for(const [group,rows] of Object.entries({...raw,all:Object.values(raw).flat()})){
      const frames=rows.flatMap(r=>r.switchFrames),idle=rows.flatMap(r=>r.idleFrames);
      summary[group]={n:frames.length,p95:p95(frames),max:Math.max(...frames),atLeast7:frames.filter(t=>t>=7).length,
        synchronousP95:p95(rows.flatMap(r=>r.switches)),idleN:idle.length,idleP95:p95(idle)};
    }
    results[version]={summary,raw};
    console.log(version,summary);
  }
  fs.mkdirSync('artifacts/v3.2',{recursive:true});
  const report={unit:'ms',slides:12,results};
  const previous=path.join(out,'packaged-initial','initial-performance.json');
  if(fs.existsSync(previous))report.beforeOptimization=JSON.parse(fs.readFileSync(previous)).results;
  fs.writeFileSync('artifacts/v3.2/performance.json',JSON.stringify(report)+'\n');
  process.exit(0);
}
const orig=path.resolve('release','NoteSlide-win32-x64-'+(baseline?'3.1.0':'3.2.0'));
fs.mkdirSync(out,{recursive:true});
const fixture=path.join(out,'benchmark.noteslide');
require('./bench-deck.cjs')(fixture,orig);
const root=fs.mkdtempSync(out+'/bench-'+name+'-');
// Reuse immutable runtime files via hard links. Only the instrumented entry is copied.
for(const entry of fs.readdirSync(orig,{recursive:true,withFileTypes:true})){
  const from=path.join(entry.parentPath,entry.name),to=path.join(root,path.relative(orig,from));
  if(entry.isDirectory())fs.mkdirSync(to,{recursive:true});
  else if(from.startsWith(path.join(orig,'resources','app')+path.sep)&&/\.(js|html|css|json)$/.test(from))fs.copyFileSync(from,to);
  else if(!fs.existsSync(to))fs.linkSync(from,to);
}
const main=root+'/resources/app/main.js';
// Same passive instrumentation on both copies. No debugger or Playwright on launch.
async function measure(longRun){
  const frame=()=>new Promise(ok=>requestAnimationFrame(ok));
  while(!document.body.dataset.ready||document.querySelector('main').inert||pages.length!==12) await frame();
  const field=pages[current].querySelector('[contenteditable=true]');
  if(!field?.getBoundingClientRect().width||getComputedStyle(field).visibility!=='visible') throw Error('no canvas');
  field.focus();
  if(document.activeElement!==field) throw Error('not interactive');
  const interactive=Date.now();
  field.blur();
  await document.fonts.ready;
  await new Promise(ok=>setTimeout(ok,1100));
  const switches=[],typing=[],switchFrames=[],typeFrames=[];
  const run=async(fn,costs,frames)=>{
    await frame();
    const start=performance.now();
    fn();
    pages[current].getBoundingClientRect();
    costs.push(performance.now()-start);
    await frame();frames.push(performance.now()-start);
  };
  const idleFrames=[],idleCosts=[];
  for(let i=1;i<=(longRun?480:48);i++) await run(()=>go(i%12),switches,switchFrames);
  if(longRun) for(let i=1;i<=480;i++) await run(()=>{},idleCosts,idleFrames);
  go(5);
  const el=pages[5].querySelector('.card .top');
  el.focus();
  const sel=getSelection();sel.selectAllChildren(el);
  for(const c of '记录不同采样间隔对应的地表温度与日变化趋势') await run(()=>{
    if(!document.execCommand('insertText',false,c)) throw Error('input');
  },typing,typeFrames);
  if(el.textContent!=='记录不同采样间隔对应的地表温度与日变化趋势') throw Error('input mismatch');
  const paint=performance.getEntriesByName('first-contentful-paint')[0];
  return {paint:paint?performance.timeOrigin+paint.startTime:null,interactive,switches,typing,switchFrames,typeFrames,idleFrames};
}
const hook="let shown; const mark=()=>{shown??=Date.now()};win.once('show',mark);if(win.isVisible())mark();"+
  "win.webContents.once('did-finish-load',async()=>{try{const result=await win.webContents.executeJavaScript("+JSON.stringify('('+measure.toString()+')('+sustained+')')+");"+
  "if(!shown)throw Error('never shown');fs.writeFileSync(process.env.BENCH,JSON.stringify({shown,...result}));app.exit(0)}catch(e){console.error(e);app.exit(1)}});";
const source=fs.readFileSync(main,'utf8');
if(!source.includes('win.loadURL(entry)')) throw Error('hook');
fs.writeFileSync(main,source.replace(/win\.loadURL\(entry\)(?![\s\S]*win\.loadURL\(entry\))/,()=>hook+'win.loadURL(entry)'));
const data=[];
for(let i=0;i<3;i++){
  const profile=fs.mkdtempSync(out+'/profile-bench-'),file=profile+'/perf.json';
  const args=['--user-data-dir='+profile,fixture];
  const t0=Date.now();
  const proc=cp.spawnSync(root+'/NoteSlide.exe',args,{env:{...process.env,BENCH:file},timeout:30000,encoding:'utf8'});
  if(proc.status!==0) throw Error(proc.stderr);
  const x=JSON.parse(fs.readFileSync(file));
  x.shown-=t0;x.interactive=Math.max(x.interactive-t0,x.shown);
  const avg=values=>values.reduce((a,b)=>a+b)/values.length;
  if(x.paint) x.paint=Math.max(x.shown,x.paint-t0);
  const stats=[x.shown,x.interactive,p95(x.switches),avg(x.typing),p95(x.typing),p95(x.switchFrames),avg(x.typeFrames),p95(x.typeFrames),x.paint];
  console.log(name,i,stats);data.push({...x,stats});
}
const median=data[0].stats.map((_,i)=>data.map(d=>d.stats[i]).sort((a,b)=>a-b)[1]);
fs.writeFileSync(out+'/'+name+'-perf.json',JSON.stringify({data,median},null,2));
console.log(name,'median',median);
