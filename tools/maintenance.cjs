'use strict';
const {maintain,orphan}=require('../electron/maintenance');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const dir=fs.mkdtempSync(path.resolve('output/m7/maintenance-')),rec=path.join(dir,'recovery');
const now=Date.now(),day=86400000;
function put(folder,name,age){
  fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,name);
  fs.writeFileSync(file,'controlled test');
  const time=new Date(now-age*day);
  fs.utimesSync(file,time,time);
  return file;
}
(async()=>{
  const keep=[],drop=[],dead=2000000000;
  assert(orphan('session-'+dead+'-'+randomUUID()+'.noteslide'));
  function session(pid=dead){return 'session-'+pid+'-'+randomUUID()+'.noteslide'}
  const tmp=()=>'.noteslide-'+randomUUID()+'.tmp';
  keep.push(put(rec,session(process.pid),14),put(rec,session(),6),put(rec,session(),7),
    put(rec,'session-'+dead+'-11111111-2222-3333-4444-555555555555.noteslide',9),
    put(rec,'unrelated.noteslide',21),put(rec,tmp(),2),put(dir,'note.tmp',14),
    put(path.join(rec,'nested'),tmp(),12),put(dir,'meeting.noteslide',26));
  drop.push(put(rec,session(),8),put(rec,tmp(),9),put(dir,tmp(),8));
  const docs=path.join(dir,'documents');
  const recent=[put(docs,'project.noteslide',45)];
  keep.push(...recent,put(docs,'test.tmp',8));drop.push(put(docs,tmp(),8));
  const cleaned=[...await maintain(dir,recent,now),...await maintain(dir,recent,now,true)];
  assert.deepEqual(cleaned.sort(),drop.sort());assert(keep.every(p=>fs.existsSync(p)));
  assert.deepEqual(await maintain(dir,recent,now),[]);
  console.log('retained',keep.length,'expired',cleaned.length);
})().catch(e=>{console.error(e);process.exitCode=1});
