
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
const sustained=process.argv.includes('--sustained');
const name=sustained?'m8-sustained':'m8',out=path.resolve('output/m8');
const orig=path.resolve('release','NoteSlide-win32-x64-3.1.0');
const root=out+'/bench-'+name;
fs.mkdirSync(root,{recursive:true});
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
  for(const c of '记录不同漂移时间对应的信号幅度与拟合结果') await run(()=>{
    if(!document.execCommand('insertText',false,c)) throw Error('input');
  },typing,typeFrames);
  if(el.textContent!=='记录不同漂移时间对应的信号幅度与拟合结果') throw Error('input mismatch');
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
  const args=['--user-data-dir='+profile,path.resolve('output/m7/inputs/m1b_edited.noteslide')];
  const t0=Date.now();
  const proc=cp.spawnSync(root+'/NoteSlide.exe',args,{env:{...process.env,BENCH:file},timeout:30000,encoding:'utf8'});
  if(proc.status!==0) throw Error(proc.stderr);
  const x=JSON.parse(fs.readFileSync(file));
  x.shown-=t0;x.interactive=Math.max(x.interactive-t0,x.shown);
  const p95=values=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
  const avg=values=>values.reduce((a,b)=>a+b)/values.length;
  if(x.paint) x.paint=Math.max(x.shown,x.paint-t0);
  const stats=[x.shown,x.interactive,p95(x.switches),avg(x.typing),p95(x.typing),p95(x.switchFrames),avg(x.typeFrames),p95(x.typeFrames),x.paint];
  console.log(name,i,stats);data.push({...x,stats});
}
const median=data[0].stats.map((_,i)=>data.map(d=>d.stats[i]).sort((a,b)=>a-b)[1]);
fs.writeFileSync(out+'/'+name+'-perf.json',JSON.stringify({data,median},null,2));
console.log(name,'median',median);
