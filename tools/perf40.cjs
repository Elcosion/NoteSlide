'use strict';
// Native refresh rate, no frame-rate overrides. Use the release binary as-is.
const { _electron }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const app=path.resolve('release/NoteSlide-win32-x64-4.0.0');
const out=path.resolve('output/v4.0');
fs.mkdirSync(out,{recursive:true});
const profile=fs.mkdtempSync(out+'/perf-'),deck=path.join(profile,'synthetic.noteslide');
const env={...process.env,USERPROFILE:profile,TEMP:profile,TMP:profile,APPDATA:profile,LOCALAPPDATA:profile};
const p95=a=>a.slice().sort((a,b)=>a-b)[Math.ceil(.95*a.length)-1];
async function run(){
  require('./bench-deck.cjs')(deck,app);
  const client=await _electron.launch({executablePath:path.join(app,'NoteSlide.exe'),env,args:['--user-data-dir='+profile,deck],timeout:30000});
  try{
    const p=await client.firstWindow();
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    await p.waitForFunction(()=>document.body.dataset.ready&&!document.querySelector('main').inert&&pages.length===12);
    const result=await p.evaluate(async()=>{
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const field=pages[current].querySelector('[contenteditable=true]');
      field.focus();if(document.activeElement!==field)throw Error('not interactive');
      field.blur();await document.fonts.ready;await new Promise(r=>setTimeout(r,1100));
      const frames=[],logic=[],idle=[];
      for(let i=1;i<=2000;i++){
        await frame();const t=performance.now();
        go(i%12);pages[current].getBoundingClientRect();
        if(current!==i%12||!pages[current].classList.contains('active'))throw Error('navigation failed');
        logic.push(performance.now()-t);
        await frame();frames.push(performance.now()-t);
      }
      for(let i=0;i<180;i++){
        await frame();const t=performance.now();await frame();idle.push(performance.now()-t);
      }
      return {frames,logic,idle,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio};
    });
    const summary={n:result.frames.length,p95:p95(result.frames),logicP95:p95(result.logic),idleP95:p95(result.idle),
      slow:result.frames.filter(t=>t>=7).length,max:Math.max(...result.frames),errors};
    console.log(summary);
    fs.writeFileSync(profile+'/run.json',JSON.stringify({summary,...result}));
    fs.copyFileSync(profile+'/run.json','artifacts/v4.0/performance.json');
    assert.deepEqual(errors,[]);assert.equal(summary.n,2000);assert(summary.p95<7);
  }finally{await client.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
