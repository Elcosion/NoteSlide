'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {inflateRawSync}=require('node:zlib');

function pageCount(file){
  // Read only a bounded manifest. The editor validates the whole archive on open.
  const fd=fs.openSync(file,'r');
  try{
    const header=Buffer.alloc(30),name=Buffer.alloc(13);
    for(let i=0,pos=0;i<8192;i++){
      if(fs.readSync(fd,header,0,30,pos)!==30||header.readUInt32LE(0)!==0x04034b50)break;
      const size=header.readUInt32LE(18),names=header.readUInt16LE(26);
      const start=pos+30+names+header.readUInt16LE(28);
      if(names===13&&fs.readSync(fd,name,0,13,pos+30)===13&&name.toString()==='manifest.json'){
        if(size>65536)break;
        const data=Buffer.alloc(size);
        if(fs.readSync(fd,data,0,size,start)!==size)break;
        const value=JSON.parse((header.readUInt16LE(8)===8?inflateRawSync(data,{maxOutputLength:65536}):data).toString());
        if(Number.isSafeInteger(value.slideCount)&&value.slideCount>0)return value.slideCount;
        break;
      }
      pos=start+size;
    }
  }catch{/* Unknown legacy metadata can still be recovered. */}
  finally{fs.closeSync(fd)}
  return null;
}
function folder(root,file){
  const key=createHash('sha256').update(path.resolve(file).toLowerCase()).digest('hex');
  const dir=path.join(root,key);
  for(const p of [root,dir]){
    fs.mkdirSync(p,{recursive:true});
    if(fs.lstatSync(p).isSymbolicLink())throw Error('备份目录不能指向外部位置');
  }
  return dir;
}
function entries(dir){
  return fs.readdirSync(dir,{withFileTypes:true})
    .filter(d=>d.isFile()&&/^\d{13}-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.noteslide$/.test(d.name))
    .map(d=>d.name).sort().reverse();
}
function overwrite(root,file,save){
  if(!fs.existsSync(file))return save();
  const dir=folder(root,file),previous=entries(dir);
  const time=Math.max(Date.now(),Number(previous[0]?.slice(0,13)||0)+1);
  const version=path.join(dir,time+'-'+randomUUID()+'.noteslide');
  fs.copyFileSync(file,version,fs.constants.COPYFILE_EXCL);
  try{save()}catch(error){fs.unlinkSync(version);throw error}
  for(const key of previous.slice(4)){
    try{fs.unlinkSync(path.join(dir,key))}catch(e){console.warn('无法轮换旧版',e.message)}
  }
}
function bindFiles({app,dialog,shell,handle,lookup,read,output}){
  const root=path.join(app.getPath('userData'),'backups');
  handle('versions',(client,id,key,data)=>{
    const {file}=lookup(client,id);
    if(!file||!file.toLowerCase().endsWith('.noteslide'))return [];
    const dir=folder(root,file);
    // Named checkpoints live outside the rolling filename namespace.
    if(data!==undefined){
      if(typeof key!=='string'||!key.trim()||key.length>48||!(data instanceof Uint8Array)||
        data.length>256*1024*1024||data[0]!==80||data[1]!==75)throw Error('无效的里程碑');
      const name=Buffer.from(key.trim()).toString('base64url');
      const filename=Date.now()+'-pin-'+randomUUID().slice(0,8)+'-'+name+'.noteslide';
      const tmp=path.join(dir,filename+'.tmp');
      fs.writeFileSync(tmp,data,{flag:'wx'});
      fs.renameSync(tmp,path.join(dir,filename));
      return filename;
    }
    const pins=fs.readdirSync(dir,{withFileTypes:true})
      .filter(d=>d.isFile()&&/^\d{13}-pin-[a-f0-9]{8}-[\w-]+\.noteslide$/.test(d.name))
      .map(d=>d.name);
    const items=[...entries(dir),...pins].sort().reverse();
    if(key!==undefined){
      if(!items.includes(key))throw Error('该版本已轮换，请重新打开版本列表');
      return read(path.join(dir,key));
    }
    return items.map(key=>{
      const f=path.join(dir,key);
      const name=key.includes('-pin-')?Buffer.from(key.slice(27,-10),'base64url').toString():'';
      return {key,name,time:Number(key.slice(0,13)),size:fs.statSync(f).size,pages:pageCount(f)};
    });
  });
  handle('maintenance',async({win},action)=>{
    if(action==='cache')return win.webContents.session.clearCache();
    if(action!=='folder')throw Error('未知操作');
    fs.mkdirSync(root,{recursive:true});
    if(fs.lstatSync(root).isSymbolicLink()||await shell.openPath(root))throw Error('无法打开备份目录');
  });
  handle('batch',async(client,action,name,data)=>{
    if(action==='start'){
      client.pngDir=null;client.lastPng=null;
      if(!name?.ask){
        client.pngDir=output.target(client,name,true).folder;
        return true;
      }
      const result=await dialog.showOpenDialog(client.win,{title:'选择 PNG 输出目录',properties:['openDirectory','createDirectory']});
      if(!result.canceled)client.pngDir=result.filePaths[0];
      return !!client.pngDir;
    }
    if(action==='end'){client.pngDir=null;if(client.lastPng&&name)output.report(client,client.lastPng);client.lastPng=null;return}
    if(!client.pngDir||action!=='file'||typeof name!=='string'||!/^\d{2,}_[^<>:"/\\|?*\x00-\x1F]{1,120}\.png$/u.test(name)
      ||!(data instanceof Uint8Array)||data.length>32*1024*1024||Buffer.from(data.subarray(0,8)).toString('hex')!=='89504e470d0a1a0a')
      throw Error('无效的 PNG 数据或文件名');
    for(let i=1;i<=10000;i++){
      const file=path.join(client.pngDir,i===1?name:name.slice(0,-4)+' ('+i+').png');
      try{fs.writeFileSync(file,data,{flag:'wx'});client.lastPng=file;return}
      catch(e){if(e.code!=='EEXIST')throw e}
    }
    throw Error('同名文件过多，请选择其他目录');
  });
  return (file,save)=>overwrite(root,file,save);
}
module.exports={bindFiles,overwrite,entries,folder,pageCount};
