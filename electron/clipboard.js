'use strict';
const path=require('node:path'),fs=require('node:fs/promises');
const {execFile}=require('node:child_process');
const types=new Map([['.png','image/png'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.webp','image/webp'],['.svg','image/svg+xml']]);
const limit=256*1024*1024;
function paths(bytes,drop){
  if(bytes.length>1024*1024||drop&&bytes.length<20)return [];
  const start=drop?bytes.readUInt32LE():0;
  if(drop&&(start<20||start>=bytes.length))return [];
  return bytes.toString(drop&&!bytes.readUInt32LE(16)?'latin1':'utf16le',start).split('\0').filter(Boolean);
}
// Chromium may expose only FileNameW. Windows can supply the complete list.
// This command is constant. No clipboard or renderer strings enter the shell.
function explorerFiles(){
  return new Promise(resolve=>{
    const file=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    execFile(file,['-NoProfile','-NonInteractive','-STA','-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;ConvertTo-Json -Compress -InputObject @([Windows.Forms.Clipboard]::GetFileDropList())'],
      {windowsHide:true,timeout:4000},(error,result)=>{
        try{const items=JSON.parse(result.trim().replace(/^\uFEFF/,''));resolve(!error&&Array.isArray(items)?items:[])}
        catch{resolve([])}
      });
  });
}
async function clipboardData(clipboard){
  const names=new Set(),bitmaps=[],files=[];
  let text='',html='',total=0;
  for(const item of await clipboard.read()){
    for(const type of item.types){
      const format=type.match(/^electron application\/osclipboard;\s*format="(FileNameW|CF_HDROP|HDROP)"$/i);
      if(!format&&!['text/plain','text/html',...types.values()].includes(type))continue;
      const blob=await item.getType(type);
      if(blob.size>limit)throw Error('剪贴板内容过大');
      if(format){
        const data=Buffer.from(await blob.arrayBuffer());
        for(const name of paths(data,!/^FileNameW$/i.test(format[1])))names.add(name);
      }else if(type==='text/plain')text=await blob.text();
      else if(type==='text/html')html=await blob.text();
      else if(!bitmaps.some(b=>b.item===item))bitmaps.push({item,type,blob});
    }
  }
  if(process.platform==='win32'&&names.size<=1&&(names.size||(!text&&!html&&!bitmaps.length))){
    const extra=await explorerFiles();
    if(!names.size||extra.includes([...names][0]))for(const name of extra)names.add(name);
  }
  for(const file of names){
    if(typeof file!=='string'||!(/^[a-z]:\\[^:]+$/i.test(file)))continue;
    const type=types.get(path.extname(file).toLowerCase());
    if(!type)continue;
    const stat=await fs.lstat(file);
    if(!stat.isFile())continue;
    if((total+=stat.size)>limit)throw Error('图片总量超过 256 MiB');
    files.push({name:path.basename(file),type,data:await fs.readFile(file)});
  }
  if(!files.length)for(const {type,blob} of bitmaps){
    if((total+=blob.size)>limit)throw Error('图片总量超过 256 MiB');
    files.push({name:'clipboard.'+type.slice(6).split('+')[0],type,data:Buffer.from(await blob.arrayBuffer())});
  }
  return {files,text,html};
}
module.exports={clipboardData,paths};
