'use strict';
const fs=require('node:fs'),path=require('node:path');
const {atomic,stamp}=require('./background');
const banner='@rem NoteSlide managed launcher';
function stableBin(base=process.env.LOCALAPPDATA){
  if(!base||!path.isAbsolute(base))throw Error('找不到本机应用数据目录');
  return path.join(base,'NoteSlide','bin');
}
function ensureLauncher(exe,base=process.env.LOCALAPPDATA){
  const bin=stableBin(base),cmd=path.join(bin,'noteslide.cmd');
  if(!path.isAbsolute(exe)||/["\r\n]/.test(exe))throw Error('启动路径无效');
  fs.mkdirSync(bin,{recursive:true});
  for(const dir of [bin,path.dirname(bin)])if(fs.lstatSync(dir).isSymbolicLink())throw Error('启动器目录不可使用链接');
  const prior=fs.lstatSync(cmd,{throwIfNoEntry:false});
  if(prior&&(!prior.isFile()||prior.isSymbolicLink()))throw Error('启动器路径不可用');
  const expected=prior?stamp(cmd):null;
  const old=prior?fs.readFileSync(cmd,'utf8'):'';
  if(prior&&!old.startsWith(banner+'\r\n'))throw Error('已有非 NoteSlide 管理的同名命令，未覆盖');
  const target=exe.replaceAll('%',()=> '%%');
  const text=[banner,'@echo off','setlocal DisableDelayedExpansion','for /f "tokens=2 delims=:" %%a in (\'chcp\') do set "prevCP=%%a"',
    'chcp 65001 >nul','"'+target+'" --cli %*','set "result=%errorlevel%"','if defined prevCP chcp %prevCP% >nul','exit /b %result%',''].join('\r\n');
  if(old!==text)atomic(cmd,text,expected);
  return bin;
}
module.exports={ensureLauncher,stableBin,banner};
