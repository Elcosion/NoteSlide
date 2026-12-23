'use strict';
const fs=require('node:fs').promises,path=require('node:path'),{createHash}=require('node:crypto');
const types={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.pdf':'application/pdf'};
function local(file){
  return typeof file==='string'&&/^[A-Za-z]:[\\/][^:\0]+$/.test(file)&&!!types[path.extname(file).toLowerCase()];
}
async function inspectFile(file){
  if(!local(file))throw Error('只支持本地图片和 PDF');
  const real=await fs.realpath(file);
  if(!local(real))throw Error('不能链接网络路径');
  const input=await fs.open(real,'r');
  try{
    const stat=await input.stat();
    if(!stat.isFile()||stat.size>128*1024*1024)throw Error('原图须小于 128 MiB');
    const bytes=await input.readFile(),next=await input.stat();
    if(stat.mtimeMs!==next.mtimeMs||bytes.length!==stat.size)throw Error('文件正在更新，请稍后重试');
    return {source:{linked:true,localPath:file,fileHash:createHash('sha256').update(bytes).digest('hex'),mtimeMs:stat.mtimeMs},type:types[path.extname(real).toLowerCase()],name:path.basename(file),bytes};
  }finally{await input.close()}
}
function bindFigures(handle,dialog){
  // A path stored inside somebody else's deck never grants access to bytes.
  // Trust actual File selections, matching embedded hashes, or a native user decision.
  const approved=new Set();
  handle('figure-file',async({win},action,file,hash)=>{
    if(!local(file))return null;
    try{
      if(action==='read'&&!approved.has(file)){
        const answer=await dialog.showMessageBox(win,{type:'question',title:'刷新外部文件',message:'允许从此路径重新载入图片？',detail:file,buttons:['取消','载入图片'],defaultId:0,cancelId:0});
        if(answer.response!==1)return null;
        approved.add(file);
      }
      const data=await inspectFile(file);
      if(action==='selected'||hash===data.source.fileHash)approved.add(file);
      if(action==='read')return data;
      if(action==='selected')return data.source;
      return {changed:data.source.fileHash!==hash,mtimeMs:data.source.mtimeMs};
    }catch{return null}
  });
}
module.exports={bindFigures,inspectFile,local};
