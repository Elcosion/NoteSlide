'use strict';
const fs=require('node:fs').promises,path=require('node:path'),{createHash}=require('node:crypto');
const local=file=>typeof file==='string'&&/^[a-z]:[\\/][^:\0]+\.(csv|tsv|json|xlsx)$/i.test(file);
function bindDataFiles(handle,dialog){
  const known=new Set();
  handle('data-file',async({win},action,file,hash)=>{
    if(!local(file)||!['check','read','selected'].includes(action))return null;
    const real=await fs.realpath(file);
    if(!local(real)||path.extname(file).toLowerCase()!==path.extname(real).toLowerCase())return null;
    if(action==='read'&&!known.has(real)){
      const r=await dialog.showMessageBox(win,{type:'question',title:'刷新数据',message:'允许从此路径载入数据？',
        detail:real,buttons:['取消','载入数据'],defaultId:0,cancelId:0});
      if(r.response!==1)return null;
      known.add(real);
    }
    const input=await fs.open(real,'r');
    try{
      const stat=await input.stat();
      if(!stat.isFile()||stat.size>16*1024*1024)throw Error('数据文件须小于 16 MiB');
      const bytes=await input.readFile();
      if(stat.mtimeMs!==(await input.stat()).mtimeMs||bytes.length!==stat.size)throw Error('请等待文件写入完成');
      const fileHash=createHash('sha256').update(bytes).digest('hex');
      if(action==='selected'||hash===fileHash)known.add(real);
      if(action==='check')return {changed:fileHash!==hash};
      return {bytes,source:{localPath:file,fileHash,mtimeMs:stat.mtimeMs,linked:true,format:path.extname(file).slice(1).toLowerCase()}};
    }finally{await input.close()}
  });
}
module.exports={bindDataFiles};
