'use strict';
// Only the bound session in the main process can select a destination.
// The renderer streams immutable pieces, keeping each synchronous IPC copy small.
const path=require('node:path'),fs=require('node:fs');
const {Worker,parentPort,isMainThread}=require('node:worker_threads');
const {randomUUID}=require('node:crypto');
const {overwrite}=require('./versions');
const max=256*1024*1024;
function checkpoint(last,manual,now=Date.now()){
  return manual||last==null||now-last>=600000;
}
function stamp(file){
  const s=fs.statSync(file,{bigint:true});
  return [s.ino,s.size,s.mtimeNs].join('/');
}
/** @param {string|null} [expected] File stamp from the last read, if replacing a known revision. */
function atomic(file,data,expected=null){
  const temp=expected?file+'.saving.tmp':path.join(path.dirname(file),'.noteslide-'+randomUUID()+'.tmp');
  // The unique, exclusive staging slot is also the writer lock. Renaming it
  // releases the slot only after the checked revision is replaced.
  let fd;
  try{fd=fs.openSync(temp,'wx')}catch(e){
    if(e.code==='EEXIST')throw Error('CONFLICT_REVISION: 正在保存或有未完成的保存临时文件，请检查 '+temp);
    throw e;
  }
  try{
    try{fs.writeFileSync(fd,data);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
    if(expected&&expected!==stamp(file))throw Error('文件已被外部更改，请另存');
    fs.renameSync(temp,file);
  }catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
}
function writeJob(job,zipSync){
  const {chunks,file,expected,root,rotate}=job;
  const parts=Object.create(null);
  for(const [name,list] of chunks)parts[name]=list.length===1?list[0]:Buffer.concat(list);
  const start=performance.now();
  const data=zipSync(parts,{level:0});
  if(data.length>max)throw Error('工程过大');
  const ready=performance.now();
  if(expected&&expected!==stamp(file))throw Error('文件已被外部更改，请另存');
  const save=()=>atomic(file,data,expected);
  if(rotate)overwrite(root,file,save);
  else save();
  return {stamp:stamp(file),bytes:data.length,zipMs:ready-start,writeMs:performance.now()-ready,rotate};
}
if(!isMainThread&&parentPort){
  const port=parentPort;
  const zip=require(path.join(__dirname,'fflate.js'));
  port.on('message',job=>{
    try{port.postMessage({key:job.key,result:writeJob(job,zip.zipSync)})}
    catch(e){port.postMessage({key:job.key,error:e.message})}
  });
}
function createWriter(){
  let worker;
  const requests=new Map();
  return job=>new Promise((resolve,reject)=>{
    if(!worker){
      const current=worker=new Worker(__filename);
      current.unref();
      current.on('message',({key,error,result})=>{
        const pair=requests.get(key);requests.delete(key);
        if(error)pair.reject(Error(error));else pair.resolve(result);
      });
      const failed=error=>{
        if(current!==worker)return;
        worker=null;
        for(const {reject} of requests.values())reject(error);
        requests.clear();
      };
      current.on('error',failed);
      current.on('exit',()=>failed(Error('后台保存已中断')));
    }
    const key=randomUUID();
    requests.set(key,{resolve,reject});
    try{
      const transfer=new Set();
      for(const list of job.chunks.values())for(const chunk of list)if(!(chunk.buffer instanceof SharedArrayBuffer))transfer.add(chunk.buffer);
      worker.postMessage({...job,key},[...transfer]);
    }catch(e){requests.delete(key);reject(e)}
  });
}
function bindBackground({dir,lookup,handle,notify,windows}){
  const preference=path.join(dir,'automatic.json'),root=path.join(dir,'backups');
  // Immutable STORE blocks stay in the main process and are shared with
  // the ZIP worker. Never reuse bytes across tabs or unconfirmed commits.
  const write=createWriter(),cache=new WeakMap();
  let enabled=true;
  try{enabled=JSON.parse(fs.readFileSync(preference,'utf8')).enabled!==false}catch{}
  handle('automatic',(_,value)=>{
    if(typeof value==='boolean'){
      atomic(preference,JSON.stringify({enabled:value}),undefined);
      enabled=value;
      for(const {win} of windows.values())notify(win,'automatic',enabled);
    }
    return enabled;
  });
  handle('background',async(client,id,action,name,bytes)=>{
    const tab=lookup(client,id);
    if(action==='cancel'){tab.staging=null;return}
    if(tab.pending)throw Error('已有后台保存任务');
    if(action==='begin'){
      const chunks=new Map(),prior=cache.get(tab);
      const reuse=prior&&prior.token===name&&Array.isArray(bytes)&&bytes.length<=4094&&bytes.every(k=>prior.assets.has(k));
      let size=0;
      if(reuse)for(const key of new Set(bytes)){
        const list=prior.assets.get(key);chunks.set(key,list);
        for(const c of list)size+=c.length;
      }
      tab.staging={size,chunks};
      return !!reuse;
    }
    const stage=tab.staging;
    if(!stage)throw Error('后台保存任务不存在');
    if(action==='part'){
      if(typeof name!=='string'||!/^(?:manifest\.json|project\.json|assets\/[\w-]{1,128}\.(?:png|jpe?g|svg|webp))$/.test(name)
        ||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>512*1024||(stage.size+=bytes.length)>max)
        throw Error('工程数据异常');
      if(!stage.chunks.has(name))stage.chunks.set(name,[]);
      if(name.startsWith('assets/')){
        const copy=new Uint8Array(new SharedArrayBuffer(bytes.length));copy.set(bytes);bytes=copy;
      }
      stage.chunks.get(name).push(bytes);
      return;
    }
    tab.staging=null;
    if(!tab.dirty)return;
    const auto=action==='save';
    if(!auto&&action!=='snapshot'||!stage.chunks.has('manifest.json')||!stage.chunks.has('project.json'))throw Error('缺失工程数据');
    if(auto&&(!enabled||!tab.file?.toLowerCase().endsWith('.noteslide')||!tab.stamp))return;
    const rotate=auto&&checkpoint(tab.lastBackup,false);
    const file=auto?tab.file:tab.recovery;
    tab.pending=write({chunks:stage.chunks,file,expected:auto?tab.stamp:null,root,rotate});
    try{
      const result=await tab.pending;
      const assets=new Map();
      for(const [name,list] of stage.chunks)if(name.startsWith('assets/'))assets.set(name,list);
      const token=randomUUID();cache.set(tab,{assets,token});result.cacheToken=token;
      if(auto){
        tab.stamp=result.stamp;
        if(rotate)tab.lastBackup=Date.now();
        try{fs.unlinkSync(tab.recovery)}catch{}
      }
      return result;
    }finally{tab.pending=null}
  });
}
module.exports={atomic,checkpoint,stamp,bindBackground,writeJob};
