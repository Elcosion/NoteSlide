'use strict';
// Never accept a renderer-supplied path. Public copies are create-only, even
// when the user typed the current document's name into the native dialog.
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const max=256*1024*1024;
function valid(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length>max||bytes[0]!==80||bytes[1]!==75)throw Error('素材包无效');
}
function create(file,bytes){
  valid(bytes);
  try{fs.writeFileSync(file,bytes,{flag:'wx',flush:true})}
  catch(e){if(e.code==='EEXIST')throw Error('文件已存在，请为副本选择新的名称。');throw e}
}
function libraryStore(root,atomic){
  const assets=path.join(root,'assets'),index=path.join(root,'index.json');
  const list=()=>fs.existsSync(index)?JSON.parse(fs.readFileSync(index,'utf8')):[];
  const types=['page','card','image','table','formula'];
  return (action,entry)=>{
    for(const folder of [root,assets]){
      fs.mkdirSync(folder,{recursive:true});
      if(fs.lstatSync(folder).isSymbolicLink())throw Error('素材库不支持目录链接');
    }
    if(fs.existsSync(index)&&fs.lstatSync(index).isSymbolicLink())throw Error('素材索引不支持链接');
    const records=list();
    if(action==='list')return records;
    if(action==='rename'||action==='touch'||action==='remove'){
      const ids=action==='remove'?entry:[entry?.id];
      if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)))throw Error('素材编号无效');
      const selected=new Set(ids),items=records.filter(r=>selected.has(r.id));
      if(items.length!==selected.size)throw Error('素材已更改，请重新打开素材库');
      if(action==='remove'){
        const files=items.map(r=>path.join(assets,r.id+'.noteslide'));
        if(files.some(f=>fs.existsSync(f)&&!fs.lstatSync(f).isFile()))throw Error('素材库不支持文件链接');
        // Commit the catalog first. A failed index write must never cost the original.
        atomic(index,JSON.stringify(records.filter(r=>!selected.has(r.id))));
        for(const file of files)if(fs.existsSync(file))fs.unlinkSync(file);
        return true;
      }
      if(action==='rename'){
        if(typeof entry.name!=='string'||!entry.name.trim()||entry.name.length>90)throw Error('请检查素材名称');
        items[0].name=entry.name.trim();
      }else items[0].time=Date.now();
      atomic(index,JSON.stringify(records));return items[0];
    }
    if(action==='get'){
      if(typeof entry!=='string'||!/^[a-f0-9-]{36}$/.test(entry)||!records.some(n=>n.id===entry))throw Error('找不到素材');
      const file=path.join(assets,entry+'.noteslide'),stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.size>max)throw Error('素材损坏或过大');
      return fs.readFileSync(file);
    }
    if(action!=='add'||!types.includes(entry?.type)||typeof entry.name!=='string'||!entry.name.trim()||
       typeof entry.tags!=='string'||entry.tags.length>120||entry.name.length>90)throw Error('请检查素材名称与标签');
    const {type,name,tags,bytes}=entry;
    const record={id:randomUUID(),type,name,tags,time:Date.now()};
    create(path.join(assets,record.id+'.noteslide'),bytes);
    atomic(index,JSON.stringify([record,...records]));
    return record;
  };
}
function bindLibrary({handle,atomic,app}){
  const store=libraryStore(path.join(app.getPath('userData'),'library'),atomic);
  handle('library',(_,action,entry)=>store(action,entry));
}
module.exports={bindLibrary,libraryStore,create};
