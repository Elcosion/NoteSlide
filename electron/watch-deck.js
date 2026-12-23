'use strict';
const fs=require('node:fs'),path=require('node:path');
const {stamp}=require('./background');

// Bind the local branch to the exact source file generation. Reopening a
// newer revision cannot silently apply an earlier draft to the wrong source.
function branchFor(file,version){
  const key=require('node:crypto').createHash('sha256').update(path.resolve(file).toLowerCase()+'\n'+version).digest('hex');
  return path.join(require('node:os').tmpdir(),'NoteSlide-Sandbox',key+'.noteslide');
}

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
  let lastBranch;
  function checkBranch(){
    if(closed||tab.pending||!tab.stamp)return;
    try{
      const branch=branchFor(file,tab.stamp);
      if(!fs.existsSync(branch)){lastBranch=null;return}
      if(stamp(file)!==tab.stamp)return;
      const next='sandbox:'+stamp(branch);
      if(next!==lastBranch){lastBranch=next;notify(next)}
    }catch{/* Atomic updates can briefly be invisible to a polling reader. */}
  }
  schedule();
  const monitor=setInterval(checkBranch,1000);
  monitor.unref();
  tab.stopWatch=()=>{
    closed=true;
    clearInterval(monitor);
    watcher?.close();
    clearTimeout(timer);
    fs.unwatchFile(file,schedule);
  };
}

function external(tab,expected,action,read){
  if(typeof expected==='string'&&expected.startsWith('sandbox:')&&/\.noteslide$/i.test(tab.file)){
    const branch=branchFor(tab.file,tab.stamp);
    function verify(){
      if(stamp(tab.file)!==tab.stamp||'sandbox:'+stamp(branch)!==expected||fs.lstatSync(branch).isSymbolicLink())
        throw Error('沙盒或原稿已更新，请重新审阅。');
    }
    verify();
    if(action==='read'){const bytes=read(branch);verify();return bytes}
    if(!['accept','discard'].includes(action)||tab.pending||tab.staging)throw Error('请等待后台保存完成。');
    // Never touch the source. Only consume the explicitly reviewed branch.
    fs.unlinkSync(branch);
    return true;
  }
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
module.exports={watchDeck,external,branchFor};
