'use strict';
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {randomUUID}=require('node:crypto');
const {atomic,stamp}=require('./background');
const {commandPath}=require('./command-path');
const {ensureLauncher}=require('./launcher');

function setupCommand(option){
  const {app}=require('electron');
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.whenReady().then(()=>commandPath(app.getPath('exe'),option==='--register-command'?'register':'unregister'))
    .then(()=>app.exit(0),()=>app.exit(1));
}

function localSkill(source,_exe,root){
  const quote=s=>"'"+s.replaceAll("'","''")+"'";
  const launch='noteslide';
  return source.replace('在仓库根目录工作。','在当前项目目录工作。')
    .replace(/\]\(\.\.\/(examples|templates|schema|guidelines|profiles)\/([-\w./]+)\)/g,(_,group,file)=>{
      const target=group==='schema'?path.join(root,file):path.join(root,'ai',group,file);
      return ']('+pathToFileURL(target).href+')';
    })
    .replace(/^(?:node bin\/noteslide-cli\.mjs|noteslide) (.+)$/gm,(_,args)=>
      launch+' '+args.replace(/(^|\s)(ai\/(?:examples|templates)\/[-\w.]+)/g,(_match,gap,relative)=>
        gap+quote(path.join(root,relative))));
}

function skillFile(home,create=false){
  let dir=home;
  for(const name of ['.codex','skills','noteslide']){
    dir=path.join(dir,name);
    const stat=fs.lstatSync(dir,{throwIfNoEntry:false});
    if(!stat){
      if(create)fs.mkdirSync(dir);
    }else if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('技能目录不可写或包含链接');
  }
  const file=path.join(dir,'SKILL.md');
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(stat&&(!stat.isFile()||stat.isSymbolicLink()))throw Error('技能文件不能是目录或链接');
  return file;
}

function installSkill(home,text){
  const file=skillFile(home,true);
  if(!fs.existsSync(file)){
    fs.writeFileSync(file,text,{flag:'wx'});
    return;
  }
  const expected=stamp(file);
  if(fs.readFileSync(file,'utf8')===text)return;
  fs.copyFileSync(file,file+'.'+randomUUID()+'.bak',fs.constants.COPYFILE_EXCL);
  atomic(file,text,expected);
}

function skillHome(app){
  // Explicit profiles also isolate startup maintenance for automated checks.
  return app.commandLine?.hasSwitch('user-data-dir')?app.getPath('userData'):app.getPath('home');
}
function refreshLauncher(app){
  try{
    const exe=app.getPath('exe');
    if(!/NoteSlide\.exe$/i.test(exe))return;
    const isolated=app.commandLine.hasSwitch('user-data-dir');
    const base=isolated?app.getPath('userData'):process.env.LOCALAPPDATA;
    ensureLauncher(exe,base);
    const home=skillHome(app),file=skillFile(home);
    if(!fs.existsSync(file))return;
    const old=fs.readFileSync(file,'utf8');
    if(!/^---\r?\nname: noteslide\r?\n/.test(old))return;
    const legacy=/^& '((?:''|[^'\r\n])+\\NoteSlide\.exe)' --cli /gmi;
    const stale=[...old.matchAll(legacy)].some(m=>!fs.existsSync(m[1].replaceAll("''","'")));
    // Keep user prose, only migrate generated command prefixes and resource paths.
    const folder=pathToFileURL(__dirname).href;
    let migrated=(stale||old.includes('\\NoteSlide-Portable\\'))?old.replace(legacy,'noteslide '):old;
    if(old.includes('# NoteSlide 科研演示')){
      migrated=migrated.replace(/file:\/\/\/[^)\s]*?\/NoteSlide-Portable\/[\w.-]+\/[\w-]+\/resources\/app\//gi,()=>folder+'/');
      migrated=migrated.replace(/'[^'\r\n]+\\NoteSlide-Portable\\[\w.-]+\\[\w-]+\\resources\\app\\ai\\/gi,()=>"'"+__dirname.replaceAll("'","''")+"\\ai\\");
    }
    if(migrated!==old)installSkill(home,migrated);
  }catch(e){console.warn('NoteSlide launcher:',e.message)}
}

function bindIntegration({app,shell,clipboard,handle},pathAction=commandPath){
  // Only the AI tab and window focus request a fresh check. Copying a prompt or
  // reading the disk cache must not spin up another PowerShell process.
  let registration=Promise.resolve(false);
  handle('integration',async({win},action)=>{
    const exe=app.getPath('exe'),home=skillHome(app);
    const skillDir=path.join(home,'.codex','skills','noteslide');
    const backupDir=path.join(app.getPath('userData'),'backups');
    const mcp=JSON.stringify({mcpServers:{noteslide:{command:exe,args:['--mcp']}}},null,2);
    const prompt='请使用 NoteSlide 根据我提供的材料写一份 Markdown 科研演示，保留数据出处、单位与误差。用本机 PowerShell 命令 & \''+
      exe.replaceAll("'","''")+'\' --cli build talk.md -o talk.noteslide --contact-sheet overview.png 创建工程。查看拼图与排版诊断，用 patch 只修正有问题的页面，复查后交付可编辑工程和矢量 PDF。';
    switch(action){
      case 'data':break;
      case 'status':registration=pathAction(exe,'status').catch(()=>false);break;
      case 'register':registration=Promise.resolve(await pathAction(exe,'register'));break;
      case 'install':{
        const bundled=path.join(__dirname,'SKILL.md');
        const source=fs.existsSync(bundled)?bundled:path.join(__dirname,'../ai/skill/SKILL.md');
        installSkill(home,localSkill(fs.readFileSync(source,'utf8'),exe,__dirname));
        break;
      }
      case 'openSkill':
        if(!fs.existsSync(skillFile(home))||await shell.openPath(skillDir))throw Error('无法打开技能目录');
        break;
      case 'copyMcp':case 'copyPrompt':
        await clipboard.writeText(action==='copyMcp'?mcp:prompt);
        break;
      default:throw Error('未知设置操作');
    }
    let installed=false;
    try{installed=fs.existsSync(skillFile(home))}catch{/* Linked paths must never be followed. */}
    const registered=await registration;
    const cacheBytes=action==='data'?await win.webContents.session.getCacheSize():undefined;
    return {exe,skillDir,backupDir,installed,registered,cacheBytes,mcp,prompt};
  });
}
module.exports={refreshLauncher,bindIntegration,setupCommand,localSkill,installSkill};
