'use strict';
// Verify background writer from the actual packaged app, no live user profile.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve('release/NoteSlide-win32-x64-4.0.0/resources/app');
const {bindBackground,stamp}=require(base+'/background.js'),{unzipSync}=require(base+'/fflate.js');
const dir=fs.mkdtempSync(path.resolve('output/v4.0/save-')),file=path.join(dir,'synthetic.noteslide');
const handlers={},tab={dirty:true,file,recovery:path.join(dir,'snapshot.noteslide')};
const other={dirty:true,recovery:path.join(dir,'other.noteslide')};
bindBackground({dir,lookup:(_,id)=>id===1?tab:other,handle:(n,h)=>handlers[n]=h,notify(){},windows:new Map()});
const run=(...args)=>handlers.background(null,1,...args);
const key='assets/trace.png',buf=new Uint8Array(512*1024);
const part=(name,data)=>run('part',name,new TextEncoder().encode(JSON.stringify(data)));
async function main(){
 const sizes=[],n=24;
 fs.writeFileSync(file,'initial');tab.stamp=stamp(file);
 let token;
 for(let i=0;i<3;i++){
  const start=performance.now();
  assert.equal(await run('begin',token,i===2?[]:[key]),i>0);
  await part('manifest.json',{kind:'deck'});await part('project.json',{revision:i});
  if(!i)for(let j=0;j<n;j++){buf.fill(j);await run('part',key,buf)}
  const saved=await run('save');assert.equal(saved.rotate,i===0);
  sizes.push({revision:i,ipcAssetBytes:i?0:n*buf.length,totalBytes:saved.bytes,ms:Math.round(performance.now()-start)});
  token=saved.cacheToken;assert(token);
  const stored=unzipSync(fs.readFileSync(file));
  assert.equal(JSON.parse(Buffer.from(stored['project.json'])).revision,i);
  if(i<2){
   assert.equal(stored[key].length,n*buf.length);
   for(let j=0;j<n;j++)assert(Buffer.from(stored[key].subarray(j*buf.length,(j+1)*buf.length)).equals(Buffer.alloc(buf.length,j)));
   assert.equal(await handlers.background(null,2,'begin',token,[key]),false);
   assert.equal(await run('begin','expired',[key]),false);
   await run('cancel');
  }else assert(!stored[key]);
 }
 console.log(sizes);fs.writeFileSync('artifacts/v4.0/autosave.json',JSON.stringify(sizes,null,2));
}
main().then(()=>process.exit(0),err=>{console.error(err);process.exit(1)});
