'use strict';
if(process.argv[1]==='--mcp'){
  const mcpApp=require('electron').app;
  mcpApp.commandLine.appendSwitch('disable-background-networking');
  mcpApp.commandLine.appendSwitch('disable-component-update');
  mcpApp.setPath('userData',require('node:path').join(mcpApp.getPath('temp'),'NoteSlide-MCP'));
  const server='./server.mjs';
  mcpApp.whenReady().then(()=>import(server)).then(()=>mcpApp.exit(0),err=>{console.error(err.message);mcpApp.exit(1)});
}
else if(['--register-command','--unregister-command'].includes(process.argv[1]))require('./integration').setupCommand(process.argv[1]);
else if(process.argv[1]==='--headless-worker')require('./cli').run(true);
else if(process.argv.slice(1).includes('--cli'))require('./cli').run();
else{
const {bindBackground,atomic,stamp}=require('./background');
const {app,BrowserWindow,dialog,ipcMain,session,clipboard,ClipboardItem,Menu,screen}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {randomUUID}=require('node:crypto');
const {watchDeck,external}=require('./watch-deck');
const {maintain,orphan}=require('./maintenance');
const entry=pathToFileURL(path.join(__dirname,'index.html')).href;
const assets=JSON.parse(fs.readFileSync(path.join(__dirname,'assets.json'),'utf8'));
const allowed=new Set(['app.js','app.css','pptx-read.js','pptx-write.js','pdf-read.js',...assets.map(f=>'assets/'+f),
  ...fs.readdirSync(path.join(__dirname,'fonts')).filter(f=>f.endsWith('.woff2')).map(f=>'fonts/'+f)]
  .map(f=>new URL(f,entry).href));
allowed.add(entry);
const icon=path.join(__dirname,'assets','app.ico');
const maxSize=256*1024*1024;
const windows=new Map(),sessions=new Map(),moves=new Map();
let recent=[],recentPath,recoveryDir,first=true;
const args=process.argv.slice(1);
const {openFiles}=require('./open-files');
const waiting=openFiles(args);
function deliver(files){
  const clients=[...windows.values()].filter(c=>!c.closing&&!c.win.isDestroyed());
  const client=clients.find(c=>c.win.isFocused())||clients[0];
  if(!client){waiting.push(...files);return}
  const {win}=client;
  if(win.isMinimized())win.restore();
  win.focus();
  client.queue.push(...files);
  if(client.ready&&files.length)notify(win,'open');
}
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-sync');
// CPU raster avoids first-use GPU uploads on dense figure pages. Keep GPU compositing and display vsync.
app.commandLine.appendSwitch('disable-gpu-rasterization');
const workers=Math.min(8,Math.floor(require('node:os').availableParallelism()/2));
if(workers>4)app.commandLine.appendSwitch('num-raster-threads',String(workers));
function read(file){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>maxSize) throw Error('不是工程文件或超过 256 MiB');
  return fs.readFileSync(file);
}
function setFile(file){
  if(file){
    recent=[file,...recent.filter(p=>p!==file)].slice(0,10);
    try{atomic(recentPath,JSON.stringify(recent))}catch(e){console.warn(e.message)}
  }
  for(const {win} of windows.values()) if(!win.webContents.isCrashed()) notify(win,'recent',recent);
  return recent;

}
function clean(file){
  // A locked recovery backup must never prevent rebinding a new document.
  try{fs.unlinkSync(file)}catch(e){if(e.code!=='ENOENT') console.warn('Recovery retained:',e.message)}
}

function notify(win,type,data){win.webContents.send('tabs:event',type,data)}
function handle(name,fn){
  ipcMain.handle('noteslide:'+name,(ev,...args)=>{
    const client=windows.get(ev.sender.id);
    if(!client||ev.senderFrame!==ev.sender.mainFrame||ev.senderFrame.url!==entry) throw Error('Invalid sender');
    return fn(client,...args);
  });
}
function lookup(client,id){
  const tab=sessions.get(id);
  if(!tab||tab.client!==client) throw Error('工程未绑定到此窗口');
  return tab;
}
function observe(id,tab){
  watchDeck(tab,stamp=>{
    if(sessions.get(id)===tab&&!tab.client.win.isDestroyed())notify(tab.client.win,'outside',{id,stamp});
  });
}
function register(client,file='',recovered=false,version=null){
  if(/\.nstpl$/i.test(file))file='';
  if(file&&!recovered&&focusExisting(file)) throw Error('文件已在其他标签页打开');
  const id=randomUUID(),recovery=path.join(recoveryDir,'session-'+process.pid+'-'+id+'.noteslide');
  if(recovered) fs.renameSync(file,recovery);
  const filePath=recovered?'':file;
  sessions.set(id,{client,file:filePath,recovery,dirty:recovered,stamp:filePath?version:null});
  if(filePath){setFile(filePath);observe(id,sessions.get(id))}
  return {tabId:id,recoveryId:id,filePath};
}
function canonical(file){
  try{return fs.realpathSync.native(file).toLowerCase()}catch{return path.resolve(file).toLowerCase()}
}
function focusExisting(file,except){
  const key=canonical(file);
  for(const [id,t] of sessions){
    if(id===except||!t.file||canonical(t.file)!==key)continue;
    const {win}=t.client;
    if(win.isMinimized()) win.restore();
    win.focus();notify(win,'focus',id);return true;
  }
  return false;
}
function chooseFile(client,file,recovered=false){
  if(!file||!/\.(noteslide|nstpl|json|pptx?)$/i.test(file)) throw Error('不支持此文件');
  // PowerPoint is import-only. Never bind autosave or recovery writes to its path.
  if(/\.pptx?$/i.test(file)){
    client.candidate=null;
    return {name:path.basename(file),bytes:/\.ppt$/i.test(file)?new Uint8Array():read(file)};
  }
  if(!recovered&&focusExisting(file)) return;
  const version=stamp(file),bytes=read(file);
  client.candidate={file,recovered,version};
  return {name:recovered?'':path.basename(file),bytes,recovered};
}
let maintenance;
function snapshots(){
  return fs.readdirSync(recoveryDir,{withFileTypes:true}).filter(e=>e.isFile()&&orphan(e.name))
    .map(e=>path.join(recoveryDir,e.name)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs);
}
function confirmChanges({win}){
  return dialog.showMessageBox(win,{type:'question',title:'NoteSlide',message:'要保存当前工程的修改吗？',
    buttons:['保存','取消','不保存'],defaultId:0,cancelId:1,noLink:true}).then(x=>x.response);
}
function validate(data){
  if(!(data instanceof Uint8Array)||data.length>maxSize||data[0]!==80||data[1]!==75) throw Error('无效工程数据');
}
async function destination(win,ext,label,suggested){
  const {filePath,canceled}=await dialog.showSaveDialog(win,{title:label,defaultPath:suggested,
    filters:[{name:label,extensions:[ext]}]});
  if(canceled||!filePath) return;
  if(path.extname(filePath).toLowerCase()!=='.'+ext) throw Error('请使用 .'+ext+' 扩展名');
  return filePath;
}
const {clipboardData}=require('./clipboard');

function closeProjector(client){
  const projector=client.projector;
  if(!projector)return;
  client.projector=null;
  if(!projector.win.isDestroyed())projector.win.destroy();
}
function displayPair(){
  const primary=screen.getPrimaryDisplay();
  const other=screen.getAllDisplays().find(d=>d.id!==primary.id);
  return other?[primary.bounds,other.bounds]:null;
}
function fillDisplay(win,bounds){
  if(win.isFullScreen())win.setFullScreen(false);
  if(win.isMaximized())win.unmaximize();
  win.setBounds(bounds);
  win.setFullScreen(true);
}
function openProjector(client,payload,pair){
  // A read-only renderer. It is never registered as an editor IPC client.
  const win=new BrowserWindow({icon,...pair[1],show:false,frame:false,skipTaskbar:true,
    backgroundColor:'#000000',webPreferences:{preload:path.join(__dirname,'preload.js'),
      additionalArguments:['--noteslide-audience'],contextIsolation:true,nodeIntegration:false,
      sandbox:true,webSecurity:true,backgroundThrottling:false}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  const projector={win,payload};
  client.projector=projector;
  win.on('closed',()=>{
    if(client.projector!==projector)return;
    client.projector=null;
    notify(client.win,'projectorClosed');
  });
  win.webContents.once('render-process-gone',()=>{if(!win.isDestroyed())win.destroy()});
  win.loadURL(entry);
}
function bindPresentation(){
  handle('screen',(client,action,data)=>{
    const {win,projector}=client;
    const pair=displayPair();
    if(action==='available')return !!pair;
    if(action==='start'){
      if(!client.showState){
        client.showState={max:win.isMaximized(),bounds:win.getNormalBounds(),full:win.isFullScreen()};
        win.setFullScreen(true);
      }
    }else if(action==='stop'&&client.showState){
      const {bounds,max,full}=client.showState;
      closeProjector(client);
      client.showState=null;
      win.setFullScreen(false);
      if(!win.isDestroyed()){
        if(win.isMaximized())win.unmaximize();
        win.setBounds(bounds);
        if(max)win.maximize();
        if(full)win.setFullScreen(true);
      }
    }else if(action==='dual'&&client.showState&&!projector){
      if(!pair)return false;
      fillDisplay(win,pair[0]);
      openProjector(client,data,pair);
      return true;
    }else if(action==='swap'&&pair&&projector){
      projector.swapped=!projector.swapped;
      fillDisplay(projector.win,pair[projector.swapped?0:1]);
      fillDisplay(win,pair[projector.swapped?1:0]);
      win.focus();
    }else if(action==='state'&&projector){
      if(projector.ready)notify(projector.win,'state',data);
      else projector.state=data;
    }
  });
  ipcMain.handle('noteslide:audience',(ev,action,data)=>{
    const client=[...windows.values()].find(c=>c.projector?.win.webContents===ev.sender);
    if(!client||ev.senderFrame!==ev.sender.mainFrame||ev.senderFrame.url!==entry)return;
    const p=client.projector;
    if(action==='load'){
      const payload=p.payload;
      p.payload=null;
      return payload;
    }
    if(action==='ready'){
      p.ready=true;
      p.win.showInactive();
      p.win.setFullScreen(true);
      client.win.focus();
      notify(client.win,'input',{ready:true});
    }
    if(action==='input')notify(client.win,'input',data);
    if(action==='failed')p.win.destroy();
  });
  screen.on('display-removed',()=>{
    for(const client of windows.values())if(client.projector)client.projector.win.destroy();
  });
  handle('sheet-css',()=>{
    // SVG foreignObject cannot request external fonts. Inline packaged faces only.
    const css=fs.readFileSync(path.join(__dirname,'app.css'),'utf8');
    return css.replace(/url\(fonts\/([\w.-]+\.woff2)\)/g,(_,name)=>{
      const file=path.join(__dirname,'fonts',name);
      return 'url(data:font/woff2;base64,'+fs.readFileSync(file).toString('base64')+')';
    });
  });
}
function bind(){
  const output=require('./exports').bindExports({app,handle,lookup,destination,dialog,notify,shell:require('electron').shell,icon,atomic});
  handle('png',async(client,bytes,index,scale,options)=>{
    if(!(bytes instanceof Uint8Array)||bytes.length>maxSize||![1,2,3,4].includes(scale)||
       !Number.isSafeInteger(index)||index<0||Buffer.from(bytes.subarray(0,8)).toString('hex')!=='89504e470d0a1a0a')
      throw Error('无效 PNG 图片');
    const title=String(options.title||'页面').replace(/[<>:"/\\|?*\x00-\x1F]+/g,'_').slice(0,80);
    return output.save(client,{...options,page:true},'png','导出高清 PNG','',bytes,String(index+1).padStart(2,'0')+'_'+title+'.png');
  });
  handle('public-copy',async(client,bytes,options)=>{
    validate(bytes);
    return output.save(client,options,'noteslide','保存公开副本','_公开版',bytes);
  });
  require('./figures').bindFigures(handle,dialog);
  require('./data-files').bindDataFiles(handle,dialog);
  require('./associations').bindAssociations({app,dialog,handle,shell:require('electron').shell});
  require('./integration').bindIntegration({app,shell:require('electron').shell,clipboard,handle});
  // A temporary buffer shared only by NoteSlide windows in this user profile.
  const dir=app.getPath('userData'),ttl=30*60*1000;
  let owned,expiry;
  function transfers(){
    return fs.readdirSync(dir).filter(f=>/^page-\d+-[a-f0-9-]+\.bin$/.test(f))
      .map(f=>path.join(dir,f)).sort().reverse();
  }
  function expired(file){
    try{return Date.now()-fs.statSync(file).mtimeMs>ttl}catch{return true}
  }
  function release(){clearTimeout(expiry);if(owned)clean(owned);owned=null}
  app.on('will-quit',release);
  for(const file of transfers()) if(expired(file)) clean(file);
  handle('original',async(_,name)=>{
    if(!assets.includes(name)) throw Error('Unknown asset');
    return fs.promises.readFile(path.join(__dirname,'assets',name));
  });
  handle('import-pages',async({win})=>{
    const {canceled,filePaths}=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'NoteSlide',extensions:['noteslide']}]});
    if(!canceled && /\.noteslide$/i.test(filePaths[0])) return read(filePaths[0]);
  });
  handle('copy',(_,data)=>{
    validate(data);
    const file=path.join(dir,'page-'+Date.now()+'-'+randomUUID()+'.bin');
    atomic(file,data);
    release();owned=file;
    for(const old of transfers()) if(old<file) clean(old);
    expiry=setTimeout(release,ttl);
    expiry.unref();
  });
  handle('paste',()=>{
    const [file]=transfers();
    if(!file||expired(file)) return;
    return read(file);
  });
  handle('pending-open-files',client=>client.queue.map(file=>path.basename(file)));
  handle('start',async client=>{
    const {incoming,win}=client;
    if(incoming)return {recent,incoming};
    if(first){
      first=false;
      if(client.queue.length)return {recent};
      await maintenance;
      if(client.queue.length)return {recent};
      for(const file of snapshots()){
        const {response}=await dialog.showMessageBox(win,{type:'question',message:'检测到异常退出，恢复上次未保存的工程？',
          detail:fs.statSync(file).mtime.toLocaleString(),buttons:['恢复','以后再说','放弃副本'],cancelId:1});
        if(response===0) return {...chooseFile(client,file,true),recent};
        if(response===1) break;
        clean(file);
      }
    }
    return {recent};
  });
  bindBackground({dir,lookup,handle,notify,windows});
  handle('open',async(client,index)=>{
    if(index==='cli')return client.queue.length?chooseFile(client,client.queue.shift()):null;
    if(index!==-1&&index!=='template'){
      if(!recent.includes(index)) throw Error('最近项目不存在');
      return chooseFile(client,index);
    }
    const {canceled,filePaths}=await dialog.showOpenDialog(client.win,{properties:['openFile'],filters:index==='template'?[{name:'NoteSlide 模板',extensions:['nstpl']}]:[{name:'NoteSlide 与 PowerPoint',extensions:['noteslide','nstpl','json','pptx','ppt']}]});
    if(!canceled) return chooseFile(client,filePaths[0]);
  });
  handle('register',(client,accept)=>{
    if(!accept){client.candidate=null;return register(client)}
    if(!client.candidate) throw Error('尚未选择工程');
    const {file,recovered,version}=client.candidate;
    client.candidate=null;
    return register(client,file,recovered,version);
  });
  require('./library').bindLibrary({handle,atomic,app});
  handle('ui-theme',(_,mode)=>{
    if(['dark','light','system'].includes(mode))require('electron').nativeTheme.themeSource=mode;
  });
  require('./markdown').bindMarkdown({handle,output});
  handle('external',(client,id,expected,action)=>external(lookup(client,id),expected,action,read));
  handle('discard',async(client,id)=>{
    const tab=lookup(client,id);
    await tab.pending?.catch(()=>{});
    tab.stopWatch?.();clean(tab.recovery);sessions.delete(id);
  });
  handle('confirm',confirmChanges);
  const overwrite=require('./versions').bindFiles({app,dialog,shell:require('electron').shell,handle,lookup,read,output});
  handle('pptx',async(client,data,options)=>{
    validate(data);
    return output.save(client,options,'pptx','导出为 PowerPoint','',data);
  });
  handle('template',async({win},data)=>{
    validate(data);
    const file=await destination(win,'nstpl','另存为 NoteSlide 模板','演示模板.nstpl');
    if(!file)return false;
    atomic(file,data);return true;
  });
  handle('save',async(client,id,data,as)=>{
    validate(data);
    const tab=lookup(client,id);
    await tab.pending?.catch(()=>{});
    tab.staging=null;
    let file=tab.file;
    if(as||!file.toLowerCase().endsWith('.noteslide')){
      file=await destination(client.win,'noteslide','保存 NoteSlide 工程',file?.replace(/\.json$/i,'.noteslide')||'未命名.noteslide');
    }
    if(!file) return;
    if(lookup(client,id)!==tab||focusExisting(file,id))throw Error('文件已在其他标签页打开，无法覆盖');
    const same=tab.file&&path.resolve(file).toLowerCase()===path.resolve(tab.file).toLowerCase();
    if(same)overwrite(file,()=>atomic(file,data,tab.stamp));
    else atomic(file,data);
    tab.file=file;tab.stamp=stamp(file);tab.lastBackup=same?Date.now():null;
    observe(id,tab);setFile(file);
    clean(tab.recovery);
    return {filePath:file,name:path.basename(file)};
  });

  handle('dirty',(client,id,value)=>{lookup(client,id).dirty=!!value});
  handle('image',async()=> (await clipboardData(clipboard)).files[0]);
  handle('clipboard',()=>clipboardData(clipboard));
  handle('style',(_,style)=>{
    const file=path.join(app.getPath('userData'),'default-style.json');
    if(style===undefined)return fs.existsSync(file)?JSON.parse(read(file).toString('utf8')):null;
    if(style===null){fs.rmSync(file,{force:true});return}
    const bytes=Buffer.from(JSON.stringify(style));
    if(bytes.length>maxSize)throw Error('默认外观过大');
    atomic(file,bytes);
  });
  handle('drop', (client,file)=>{
    if(typeof file!=='string'||!path.isAbsolute(file)||!/\.(noteslide|nstpl|pptx?)$/i.test(file))throw Error('请拖入本地工程');
    return chooseFile(client,file);
  });
  handle('copy-card',async(_,bytes)=>{
    if(!(bytes instanceof Uint8Array)||bytes.length>maxSize||Buffer.from(bytes.subarray(0,8)).toString('hex')!=='89504e470d0a1a0a')throw Error('无效便签图像');
    await clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array(bytes)],{type:'image/png'})})]);
  });
  handle('save-image',async(client,bytes,type,name,options)=>{
    const ext=new Map([['image/png','png'],['image/jpeg','jpg'],['image/webp','webp'],['image/svg+xml','svg']]).get(type);
    if(!ext||typeof name!=='string'||!(bytes instanceof Uint8Array)||bytes.length>maxSize)throw Error('无效图像');
    return output.save(client,options,ext,'导出原始图片','',bytes,path.parse(name).name.replace(/[<>:"/\\|?*\x00-\x1F]/g,'_')+'.'+ext);
  });
  handle('print',async(client,id,range=[],handout=false,ask=false,labels=[])=>{
    if(!Array.isArray(range)||!range.every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid page range');
    return output.save(client,{id,ask},'pdf',handout?'导出讲义 PDF':'导出 PDF',handout?'_讲义':'',()=>client.win.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,pageRanges:range.join(','),
      margins:{top:0,bottom:0,left:0,right:0}}).then(bytes=>require('./bookmarks').withOutline(bytes,labels)));
  });
  handle('window',(client,action)=>{
    const {win}=client;
    switch(action){
      case 'close': win.close();break;
      case 'max': win.isMaximized()?win.unmaximize():win.maximize();break;
      case 'min': win.minimize();break;
      case 'ready': client.ready=true;if(client.queue.length)notify(win,'open');break;
      case 'cancel': client.closing=false;break;
      case 'approved':
        if(!client.closing) return;
        for(const t of sessions.values()) if(t.client===client)clean(t.recovery);
        win.destroy();break;
      case 'merge':
        for(const other of windows.values()) if(other!==client&&other.ready)notify(other.win,'join',win.webContents.id);
        break;
    }
  });
  handle('tabs:detach',(client,id,payload,point)=>{
    const tab=lookup(client,id);
    const coords=point&&Number.isFinite(point.x)&&Number.isFinite(point.y)?{x:Math.round(point.x),y:Math.round(point.y)}:null;
    let target;
    if(point?.windowId) target=windows.get(point.windowId);
    else if(coords){
      for(const other of windows.values()){
        if(other===client||other.win.isMinimized()) continue;
        const {x,y,width}=other.win.getContentBounds();
        if(coords.x>=x&&coords.x<x+width&&coords.y>=y&&coords.y<y+38){target=other;break}
      }
    }
    if(client===target||client.closing||target?.closing||(target&&!target.ready)||
       (!target&&(point?.windowId||[...sessions.values()].filter(t=>t.client===client).length<2))) return false;
    const token=randomUUID(), incoming={token,id,payload},fresh=!target;
    if(fresh) target=createWindow(incoming,coords);
    return new Promise(resolve=>{
      // Never release the source until the target has mounted the live session.
      const timer=setTimeout(()=>finish(false),30000);
      function finish(ok){
        clearTimeout(timer);
        moves.delete(token);
        target.incoming=null;
        ok=ok&&sessions.get(id)===tab&&tab.client===client&&!target.win.isDestroyed();
        if(ok){tab.client=target;observe(id,tab)}
        else if(fresh&&!target.win.isDestroyed())target.win.destroy();
        resolve(ok);return ok;
      }
      moves.set(token,{client,target,finish});
      if(!fresh)notify(target.win,'transfer',incoming);
    });
  });
  handle('tabs:attach',(target,token,ok)=>{
    const move=moves.get(token);
    if(move?.target!==target)return false;
    return move.finish(!!ok);
  });
}
function createWindow(incoming,point){
  const position={};
  if(point){
    const area=screen.getDisplayNearestPoint(point).workArea;
    position.x=Math.max(area.x,Math.min(point.x-100,area.x+area.width-450));
    position.y=Math.max(area.y,Math.min(point.y-16,area.y+area.height-200));
  }
  const win=new BrowserWindow({icon,width:1600,height:1000,minWidth:960,minHeight:640,show:false,
    frame:false,thickFrame:true,...position,backgroundColor:'#F2F2F5',
    webPreferences:{preload:path.join(__dirname,'preload.js'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false}});
  const id=win.webContents.id,client={win,queue:incoming?[]:waiting.splice(0),incoming};
  windows.set(id,client);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  const updateMax=()=>notify(win,'max',win.isMaximized());
  win.on('maximize',updateMax);win.on('unmaximize',updateMax);
  win.on('close',e=>{
    if(win.webContents.isCrashed())return;
    if([...moves.values()].some(m=>m.client===client||m.target===client)){e.preventDefault();return}
    if(!client.ready||![...sessions.values()].some(t=>t.client===client)) return;
    e.preventDefault();
    if(!client.closing){client.closing=true;notify(win,'close')}
  });
  win.on('closed',()=>{
    closeProjector(client);
    windows.delete(id);
    for(const [key,t] of sessions)if(t.client===client){t.stopWatch?.();sessions.delete(key)}
    for(const m of moves.values())if(m.target===client||m.client===client)m.finish(false);
  });
  win.once('ready-to-show',()=>{if(!args.includes('--headless-test')) win.show()});
  win.loadURL(entry);
  return client;
}
// Register before readiness. additionalData preserves UTF-8 and ordering
// when Chromium rewrites argv on a second launch.
if(!app.requestSingleInstanceLock({openFiles:waiting.slice()}))app.quit();
else{
  app.on('second-instance',(_,argv,cwd,data)=>{
    const files=openFiles(data&&typeof data==='object'&&'openFiles' in data?data.openFiles:null,cwd);
    deliver(files.length?files:openFiles(argv,cwd));
  });
  app.on('open-file',(event,file)=>{event.preventDefault();deliver(openFiles([file]))});
  app.whenReady().then(()=>{
  const dir=app.getPath('userData');
  require('./live-session').bindLive({app,windows,handle,sessions,canonical,notify});
  recentPath=path.join(dir,'recent.json');
  recoveryDir=path.join(dir,'recovery');
  fs.mkdirSync(recoveryDir,{recursive:true});
  try{
    const items=JSON.parse(fs.readFileSync(recentPath,'utf8'));
    if(Array.isArray(items)) recent=items.filter(p=>typeof p==='string'&&/^[A-Za-z]:\\.*\.(noteslide|json)$/i.test(p)).slice(0,10);
  }catch{}
  maintenance=maintain(dir,[]).catch(()=>{});
  maintain(dir,recent,Date.now(),true).catch(()=>{});
  const ses=session.defaultSession;
  ses.webRequest.onBeforeRequest((d,done)=>done({cancel:!allowed.has(d.url)&&!/^(?:data|blob):/.test(d.url)}));
  ses.setPermissionCheckHandler(()=>false);
  ses.setPermissionRequestHandler((_wc,_p,done)=>done(false));
  ses.on('will-download',e=>e.preventDefault());
  Menu.setApplicationMenu(null);
  app.setAppUserModelId('com.noteslide.desktop');
  bind();
  bindPresentation();
  setImmediate(()=>require('./integration').refreshLauncher(app));
  createWindow();
  });
}
app.on('window-all-closed',()=>app.quit());
}
