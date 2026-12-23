'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');

// The renderer never supplies a directory or an open/drag target. Only a
// successful write grants a short-lived capability for that exact file.
function automaticDestination(file,custom,downloads,png=false){
  const name=file?path.parse(file).name:'演示文稿';
  const folder=custom||(file?path.join(path.dirname(file),name+'_导出'):downloads);
  return {name,folder:png?path.join(folder,'PNG'):folder};
}
function createUnique(folder,name,bytes){
  if(!name||name!==path.basename(name)||/[<>:"/\\|?*\x00-\x1F]/.test(name))throw Error('导出文件名无效');
  const parsed=path.parse(name);
  for(let n=1;n<=10000;n++){
    const file=path.join(folder,n===1?name:parsed.name+' ('+n+')'+parsed.ext);
    try{fs.writeFileSync(file,bytes,{flag:'wx',flush:true});return file}
    catch(e){if(e.code!=='EEXIST')throw e}
  }
  throw Error('同名文件过多，请更换导出目录');
}
function bindExports({app,handle,lookup,destination,dialog,notify,shell,icon,atomic}){
  const pref=path.join(app.getPath('userData'),'export-folder.json');
  let custom='';
  try{
    const saved=JSON.parse(fs.readFileSync(pref,'utf8'));
    if(typeof saved==='string'&&path.isAbsolute(saved))custom=saved;
  }catch{/* First use or malformed preference: keep the built-in policy. */}
  handle('export-folder',async({win},action)=>{
    if(action==='choose'){
      const pick=await dialog.showOpenDialog(win,{title:'选择默认导出目录',properties:['openDirectory','createDirectory']});
      if(pick.canceled||!pick.filePaths[0])return custom;
      atomic(pref,JSON.stringify(pick.filePaths[0]));custom=pick.filePaths[0];
    }
    if(action==='reset'){atomic(pref,'""');custom=''}
    return custom;
  });
  function report(client,file){
    const token=randomUUID();
    client.lastExport={file,token,time:Date.now()};
    notify(client.win,'exported',{name:path.basename(file),token});
    return true;
  }
  handle('export-action',async(client,token,action)=>{
    const last=client.lastExport;
    if(!last||token!==last.token||Date.now()-last.time>60000)throw Error('导出提示已过期');
    const {file}=last;
    if(!fs.lstatSync(file).isFile())throw Error('导出文件已被移动');
    if(action==='drag')return client.win.webContents.startDrag({file,icon});
    if(action==='folder')return shell.showItemInFolder(file);
    if(action==='open'&&await shell.openPath(file))throw Error('无法打开文件');
  });
  function target(client,options,png=false){
    const {file}=lookup(client,options?.id);
    const downloads=file||custom?'':options?.ask?app.getPath('temp'):app.getPath('downloads');
    const result=automaticDestination(file,custom,downloads,png);
    if(!options?.ask){
      fs.mkdirSync(result.folder,{recursive:true});
      if(fs.lstatSync(result.folder).isSymbolicLink())throw Error('导出文件夹不能是目录链接');
    }
    return result;
  }
  async function save(client,options,ext,label,suffix,bytes,filename=''){
    const {folder,name}=target(client,options,ext==='png'&&!!options?.page);
    const suggested=filename||name+suffix+'.'+ext;
    const prepare=dir=>typeof bytes==='function'?bytes(dir):bytes;
    if(!options.ask)return report(client,createUnique(folder,suggested,await prepare(folder)));
    const file=await destination(client.win,ext,label,suggested);
    if(!file)return false;
    bytes=await prepare(path.dirname(file));
    if(ext==='noteslide'){
      try{fs.writeFileSync(file,bytes,{flag:'wx',flush:true})}
      catch(e){if(e.code==='EEXIST')throw Error('文件已存在，请为副本选择新的名称。');throw e}
    }else atomic(file,bytes);
    return report(client,file);
  }
  handle('player',async(client,bytes,options)=>{
    if(!(bytes instanceof Uint8Array)||bytes.length>512*1024*1024)throw Error('无效的 HTML 放映包');
    return save(client,options,'html','导出独立 HTML 放映包','',bytes,'NoteSlide_present.html');
  });
  handle('extract-assets',async(client,parts,options)=>{
    if(!parts||typeof parts!=='object')throw Error('无效的资产');
    const entries=Object.entries(parts);
    if(!entries.length||entries.length>16000||entries.some(([k,v])=>
      !/^(?:outline\.txt|formulas\.tex|table-\d+-\d+\.csv|image-\d+\.(?:png|jpg|webp|svg))$/.test(k)||!(v instanceof Uint8Array)))
      throw Error('资产类型不正确');
    let folder;
    if(options?.ask){
      const pick=await dialog.showOpenDialog(client.win,{properties:['openDirectory','createDirectory']});
      if(pick.canceled)return false;
      folder=pick.filePaths[0];
    }else folder=target(client,options).folder;
    for(let i=1;i<=10000;i++){
      const dir=path.join(folder,i===1?'资产':'资产 ('+i+')');
      try{fs.mkdirSync(dir)}catch(e){if(e.code==='EEXIST')continue;throw e}
      for(const [name,bytes] of entries)fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx'});
      return report(client,path.join(dir,'outline.txt'));
    }
    throw Error('请更换导出目录');
  });
  return {target,save,report};
}
module.exports={automaticDestination,createUnique,bindExports};
