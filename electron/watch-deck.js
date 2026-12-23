'use strict';
const fs=require('node:fs'),path=require('node:path');
const {stamp}=require('./background');

// Watch the directory: an atomic rename replaces the file's inode. Do not
// briefly report our own save while the background writer posts its new stamp.
function watchDeck(tab,notify){
  tab.stopWatch?.();
  if(!/\.noteslide$/i.test(tab.file))return;
  const file=tab.file,name=path.basename(file).toLowerCase();
  let timer,watcher,closed=false,announced;
  function check(){
    if(closed)return;
    if(tab.pending){schedule();return}
    let current;
    try{current=stamp(file)}catch{return}
    if(current===tab.stamp){announced=null;return}
    if(announced!==current){
      announced=current;
      notify(current);
    }
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(check,500)}
  function fallback(){
    watcher?.close();
    if(!closed)fs.watchFile(file,{interval:1200,persistent:false},schedule);
  }
  try{
    watcher=fs.watch(path.dirname(file),{persistent:false},(_,f)=>{
      if(!f||f.toLowerCase()===name)schedule();
    });
    watcher.on('error',fallback);
  }catch{fallback()}
  schedule();
  tab.stopWatch=()=>{
    closed=true;
    watcher?.close();
    clearTimeout(timer);
    fs.unwatchFile(file,schedule);
  };
}

function external(tab,expected,action,read){
  if(!/\.noteslide$/i.test(tab.file)||!expected||stamp(tab.file)!==expected)
    throw Error('文件再次发生变化，请审阅最新版本。');
  if(action==='read'){
    const bytes=read(tab.file);
    if(stamp(tab.file)!==expected)throw Error('文件读取期间发生变化。');
    return bytes;
  }
  if(action!=='accept'||tab.pending||tab.staging)throw Error('请等待后台保存完成。');
  tab.stamp=expected;
  tab.lastBackup=null;
  return true;
}
module.exports={watchDeck,external};
