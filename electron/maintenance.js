'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
const snapshot=new RegExp('^session-([1-9][0-9]{0,9})-'+uuid+'\\.noteslide$','i');
const temporary=new RegExp('^\\.noteslide-'+uuid+'\\.tmp$','i');
const stale=7*24*60*60*1000;
function orphan(name){
  const id=Number(snapshot.exec(name)?.[1]);
  if(!Number.isSafeInteger(id)||id>0x7fffffff)return false;
  try{process.kill(id,0);return false}catch(e){return e.code==='ESRCH'}
}
// No recursive walks, network shares, user-named files or broad *.tmp globs.
// A released session is unlinked immediately on save/discard in main.js.
async function maintain(dir,recent,now=Date.now(),background=false){
  const recovery=path.join(dir,'recovery');
  const folders=new Set(background?[dir]:[recovery]);
  if(background)for(const p of recent)if(/^[A-Za-z]:\\.+\.noteslide$/i.test(p))folders.add(path.dirname(p));
  const removed=[];
  for(const folder of folders){
    try{
      if(!(await fs.lstat(folder)).isDirectory()||path.normalize(await fs.realpath(folder)).toLowerCase()!==path.normalize(folder).toLowerCase())continue;
      for(const e of await fs.readdir(folder,{withFileTypes:true})){
        if(!e.isFile()||!(temporary.test(e.name)||folder===recovery&&orphan(e.name)))continue;
        const file=path.join(folder,e.name);
        try{
          const stat=await fs.lstat(file);
          if(!stat.isFile()||now-stat.mtimeMs<=stale)continue;
          await fs.unlink(file);removed.push(file);
        }catch{/* Locked or removed since enumeration. Do not block startup. */}
      }
    }catch{/* A recent document may be offline. */}
  }
  return removed;
}
module.exports={maintain,orphan};
