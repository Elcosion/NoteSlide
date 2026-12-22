'use strict';
const {desktop,ready,watch,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const data={};
async function exercise(p,name){
  const session=await p.context().newCDPSession(p);
  const send=(method,params={})=>session.send(method,params);
  await p.evaluate(()=>{
    const make=URL.createObjectURL,release=URL.revokeObjectURL;
    const urls=new Set();
    window.urlStats=()=>urls.size;
    window.closedProjects=[];
    URL.createObjectURL=b=>{const u=make(b);urls.add(u);return u};
    URL.revokeObjectURL=u=>{urls.delete(u);release(u)};
  });
  if(name!=='desktop'){
    for(const key of ['Control+s','png']){
      const download=p.waitForEvent('download',{timeout:12000});
      if(key==='png')await p.evaluate(()=>exportPNG(2));else await p.keyboard.press(key);
      const d=await download;
      assert.equal(await d.failure(),null);
      const bytes=fs.readFileSync(await d.path());
      assert(bytes.length>5000);
      assert.equal(bytes.subarray(0,2).toString('hex'),key==='png'?'8950':'504b');
    }
  }
  const cycle=async()=>{
    for(const [key,count] of [['t',2],['w',1]]){
      await p.keyboard.press('Control+'+key);
      let ok=false;
      for(let i=0;i<100&&!ok;i++){
        await p.waitForTimeout(25);
        ok=await p.evaluate(n=>host.idle()&&document.querySelectorAll('.docTab').length===n,count);
      }
      assert(ok,'Ctrl+'+key);
      if(key==='t')await p.evaluate(()=>{window.closedProjects.push(new WeakRef(project))});
    }
  };
  const snapshots=data[name]=[];
  async function measure(n){
    await p.waitForTimeout(850);
    const global=[];
    for(const expression of ['window','document']){
      const {result:{objectId}}=await send('Runtime.evaluate',{expression,objectGroup:'measure'});
      const {listeners}=await send('DOMDebugger.getEventListeners',{objectId});
      global.push(listeners.length);
    }
    await send('Runtime.releaseObjectGroup',{objectGroup:'measure'});
    await send('HeapProfiler.collectGarbage');
    await p.waitForTimeout(120);
    await send('HeapProfiler.collectGarbage');
    const {usedSize}=await send('Runtime.getHeapUsage');
    const live=await p.evaluate(()=>window.closedProjects.filter(r=>r.deref()).length);
    const sample={n,live,...await send('Memory.getDOMCounters'),global,urls:await p.evaluate(()=>window.urlStats()),usedSize};
    snapshots.push(sample);console.log(name,JSON.stringify(sample));
  }
  for(let i=0;i<3;i++)await cycle();
  await measure(0);
  for(let i=1;i<=20;i++){await cycle();if(i%5===0)await measure(i)}
  await session.detach();
}
(async()=>{
  await desktop(null,p=>exercise(p,'desktop'));
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true});watch(p);
      await p.goto(pathToFileURL(path.resolve('dist/index.html')).href);await ready(p);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  fs.writeFileSync('output/m7/leak.json',JSON.stringify(data,null,2));
  assert.deepEqual([...errors,...external],[]);
  for(const samples of Object.values(data)){
    const begin=samples[0],end=samples.at(-1);
    for(const s of samples){assert.equal(s.live,0);assert.equal(s.urls,0);assert.deepEqual(s.global,begin.global)}
    for(const field of ['documents','jsEventListeners','nodes'])assert(end[field]<=begin[field],field);
    assert(end.usedSize-begin.usedSize<1024**2);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
