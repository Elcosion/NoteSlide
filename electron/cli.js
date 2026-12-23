'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {fileURLToPath}=require('node:url');
const {randomUUID}=require('node:crypto');
const root=__dirname;
const {ext,read,local,loadData,options,usage}=require('./cli-input');
const schema=()=>JSON.parse(fs.readFileSync(path.join(root,'ai-deck.schema.json'),'utf8'));
function write(file,data,suffix,original=/** @type {Buffer | undefined} */(undefined)){
  if(ext(file)!==suffix)throw Error('输出文件必须使用 '+suffix);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const {atomic,stamp}=require('./background');
  const expected=original?stamp(file):null;
  if(original&&!read(file,['.noteslide']).equals(original))throw Error('CONFLICT_REVISION: 工程已改变，请重新读取');
  try{atomic(file,data,expected)}catch(e){
    if(expected&&stamp(file)!==expected)throw Error('CONFLICT_REVISION: 文稿已更新，请重新读取');
    throw e;
  }
}
function css(){
  return fs.readFileSync(path.join(root,'app.css'),'utf8').replace(/url\(fonts\/([\w.-]+\.woff2)\)/g,(_,name)=>
    'url(data:font/woff2;base64,'+fs.readFileSync(path.join(root,'fonts',name)).toString('base64')+')');
}
async function createRenderer(){
  const win=new BrowserWindow({show:false,width:1600,height:980,webPreferences:{
    contextIsolation:true,sandbox:true,nodeIntegration:false,partition:'cli-'+randomUUID(),backgroundThrottling:false}});
  const wc=win.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  wc.on('will-navigate',e=>e.preventDefault());
  wc.session.webRequest.onBeforeRequest((details,respond)=>{
    const url=details.url;
    let allow=/^(blob|data):/.test(url);
    if(url.startsWith('file:')){
      const rel=path.relative(root,fileURLToPath(url)).replaceAll('\\','/');
      allow=/^(index\.html|app\.(js|css)|(?:pptx-read|pptx-write|pdf-read)\.js|fonts\/[\w.-]+\.woff2|assets\/[\w.-]+\.(?:jpg|png|svg|webp|jpeg))$/i.test(rel);
    }
    respond({cancel:!allow});
  });
  const js=code=>wc.executeJavaScript(code);
  await win.loadFile(path.join(root,'index.html'));
  await js('new Promise((resolve,reject)=>{const start=Date.now();function poll(){if(document.body.dataset.ready)resolve(true);else if(Date.now()-start>10000)reject(Error("编辑器初始化超时"));else setTimeout(poll,20)}poll()})');
  return {win,wc,js,styled:false};
}
async function execute(argv,stdin=undefined,session=/** @type {any} */({})){
  const {methods,requestLive}=require('./live-session');
  let [mode,source,...args]=argv;
  const normalized=mode?.replaceAll('-','_');
  const query=methods.has(normalized)&&!['apply_operations','snapshot'].includes(normalized);
  if(query)mode=normalized;
  if(normalized==='apply_operations')mode='apply';
  const fit=['slot-budget','preview-fit'].includes(mode);
  if(fit&&source?.startsWith('--')&&source!=='--help'){args.unshift(source);source='-'}
  if(query&&(!source||source.startsWith('-')&&source!=='--help')){
    if(source)args.unshift(source);source='@active';
  }
  if(!mode||mode==='--help'||source==='--help')return {ok:true,usage:usage[mode]||usage};
  if(mode==='schema')return schema();
  if(!source||!Object.hasOwn(usage,mode))throw Error(usage[mode]||'可用命令 '+Object.keys(usage).join(', '));
  const opts=options(mode,args);
  opts.stdin=stdin;
  if(mode==='audit-public'){
    const packaged=fs.existsSync(path.join(root,'public-auditor.js'));
    const {auditPublic}=require(packaged?'./public-auditor':'../src/core/public-auditor');
    const zip=require(packaged?'./fflate':'../src/vendor/fflate');
    return auditPublic(read(local(source),['.noteslide','.html']),zip.unzipSync);
  }
  const paramsFile=opts['--params']||opts['--ops'];
  const payload=paramsFile?JSON.parse((paramsFile==='-'?stdin??fs.readFileSync(0):read(local(paramsFile),['.json'])).toString().replace(/^\uFEFF/,'')):{};
  const params=Array.isArray(payload)?{operations:payload}:payload;
  const finishQuery=result=>{
    if(result.png&&opts['-o']){
      const target=local(opts['-o']);
      write(target,Buffer.from(result.png,'base64'),'.png');
      delete result.png;result.outputs={png:target};
    }
    return result;
  };
  const directoryMode=mode==='scan-assets';
  if(fit||directoryMode){
    if(!session.renderer||session.renderer.win.isDestroyed())session.renderer=await createRenderer();
    const {js}=session.renderer;
    if(directoryMode)return require('./preflight').scan(local(source),opts,js,write);
    const p=require('./preflight').payload(params,opts);
    const target=source==='@active'?'':source==='-'?(p.slideId||p.cardId||p.slide?'':null):local(source);
    const live=target===null?null:await requestLive('snapshot',{},target);
    if(target===''&&!live)throw Error('NO_ACTIVE_EDITOR');
    const bytes=live?.encoded||(target?read(target,['.noteslide']).toString('base64'):null);
    return js('Headless.trial(JSON.parse('+JSON.stringify(JSON.stringify(p))+'),'+JSON.stringify(bytes)+','+(mode==='preview-fit')+')');
  }
  const feedback=require('./feedback').store();
  const file=source==='@active'?'':local(source);
  if(query||mode==='apply'){
    if(mode==='apply'){
      if(!paramsFile)throw Error(usage.apply);
      for(const [key,flag] of Object.entries({dryRun:'--dry-run',expectedRevision:'--expected-revision',sandbox:'--sandbox',allowDataChange:'--allow-data-change'})){
        if(opts[flag])params[key]=opts[flag];else if(params[key])opts[flag]=params[key];
      }
    }else{
      if(opts['--slide'])params.slide=+opts['--slide'];
      if(opts['--scale'])params.scale=+opts['--scale'];
      for(const [name,key] of [['--element-id','elementId'],['--slide-id','slideId'],['--since-revision','sinceRevision']])if(opts[name])params[key]=opts[name];
    }
    if(!query&&(opts['--sandbox']||opts['-o'])&&await requestLive('get_editor_state',{},file))
      throw Error('LIVE_OUTPUT_UNSUPPORTED: 在线事务只生成审阅提案，另存副本请在编辑器中操作');
    const live=await requestLive(query?mode:'apply_operations',params,file);
    if(live)return finishQuery(live);
    if(mode==='get_editor_state')return {ok:true,connected:false,mode:'offline'};
    if(!file||['get_task','get_design_preferences'].includes(mode))throw Error('NO_ACTIVE_EDITOR: 请打开编辑器或指定工程文件');
  }
  let memory;
  if(['inspect','render','check','human-feedback','export-md','sanitize'].includes(mode))memory=await requestLive('snapshot',{},file);
  if(['edit','fix','patch','build','apply'].includes(mode)){
    const destination=opts['-o']?local(opts['-o']):file;
    for(const target of new Set([destination,...(['edit','fix','patch'].includes(mode)?[file]:[])])){
      if(target&&await requestLive('get_editor_state',{},target))throw Error('USE_APPLY: 已打开的工程请用 apply 提交审阅');
    }
  }
  const extracting=mode==='extract-template';
  const copying=mode==='sanitize'||mode==='import-pptx';
  const sandbox=!!opts['--sandbox'];
  const original=sandbox?local(source):'';
  if(sandbox&&(ext(original)!=='.noteslide'||opts['-o']&&local(opts['-o']).toLowerCase()!==original.toLowerCase()))
    throw Error('--sandbox 需要 .noteslide 原稿，分支位置自动管理，请勿另指定 -o');
  const {stamp}=require('./background');
  const generation=sandbox?stamp(original):null;
  const branch=sandbox?require('./watch-deck').branchFor(original,generation):'';
  const resume=sandbox&&fs.existsSync(branch);
  if(resume&&fs.lstatSync(branch).isSymbolicLink())throw Error('无效沙盒文件');
  const data=memory?(copying?memory.encoded:{bytes:memory.encoded,inspectOnly:mode==='inspect'}):extracting||copying?read(local(source),[mode==='sanitize'?'.noteslide':'.pptx']).toString('base64'):loadData(mode,resume?branch:source,opts);
  if(mode==='apply')data.edit={action:'operations',request:params};
  if(mode==='build'&&!data.template&&!data.input.stylePreference){
    const prefs=await requestLive('get_design_preferences');
    data.input.stylePreference={...feedback.accepted(),...prefs?.stylePreference};
  }
  const output=['build','edit','patch','fix','apply'].includes(mode)?branch||local(opts['-o']||source):null;
  if(output&&ext(output)!=='.noteslide')throw Error('请用 -o 指定 .noteslide 文件');
  if(!session.renderer||session.renderer.win.isDestroyed())session.renderer=await createRenderer();
  const {wc,js}=session.renderer;
  async function styles(){
    if(session.renderer.styled)return;
    await js("globalThis.cliStyleSheet="+JSON.stringify(css())+";true");session.renderer.styled=true;
  }
  // The source text is always passed as a quoted JSON string. Never execute
  // model-generated HTML or allow a renderer to choose a filesystem path.
  if(copying){
    const file=local(opts['-o']);
    if(ext(file)!=='.noteslide'||file.toLowerCase()===local(source).toLowerCase()||fs.existsSync(file))
      throw Error('请指定新的 .noteslide 文件名，不得覆盖原件或其他文件');
    const config={mode:opts['--mode']||'bento',trim:!!opts['--auto-trim'],title:path.basename(source,path.extname(source))};
    const {encoded,...report}=await js(mode==='sanitize'?'PublicCopy.clean('+JSON.stringify(data)+')':
      'pptxImportBytes('+JSON.stringify(data)+','+JSON.stringify(config)+')');
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,Buffer.from(encoded,'base64'),{flag:'wx',flush:true});
    return {ok:true,...report,outputs:{noteslide:file}};
  }
  if(extracting){
    const file=local(opts['-o']);
    const {encoded,summary}=await js('pptxTemplateBytes('+JSON.stringify(data)+')');
    write(file,Buffer.from(encoded,'base64'),'.nstpl');
    return {ok:true,summary,outputs:{template:file}};
  }
  if(mode==='build'&&output&&fs.existsSync(output)){
    // Rebuilding an existing deck must not sidestep its AI locks.
    data.overwrite=read(output,['.noteslide']).toString('base64');
  }
  if(mode==='edit'&&data.edit?.action==='update_text'){
    const op=data.edit;
    data.edit={action:'operations',request:{operations:[op],allowDataChange:opts['--allow-data-change']===true}};
  }
  const action=data.edit?.action;
  if(sandbox&&['snapshot','diff'].includes(action))throw Error('该操作不支持沙盒写入');
  const snap=action==='snapshot',compare=action==='diff';
  let snapshot='';
  if(action==='restore'||snap){
    if(typeof data.edit.name!=='string'||!/^[\p{L}\d_-][\p{L}\d_. -]{0,79}$/u.test(data.edit.name))throw Error('请提供 1–80 字的快照名称');
    snapshot=path.join(path.dirname(local(source)),'.noteslide-snapshots',path.basename(source),data.edit.name+'.noteslide');
    if(!snap)data.other=read(snapshot,['.noteslide']).toString('base64');
  }
  if(compare)data.other=read(local(data.edit.other),['.noteslide']).toString('base64');
  data.expected=opts['--expected-revision'];
  data.dryRun=!!opts['--dry-run'];
  data.allowDataChange=opts['--allow-data-change']===true;
  data.variant=opts['--variant'];
  data.renderMode=['render','check','export-md'].includes(mode);
  const key=memory?.filePath||file;
  const baselineKey=mode==='build'?output:resume?branch:key;
  if(mode==='human-feedback'||output&&!data.dryRun&&!snap&&!compare)data.feedback=true;
  if(mode==='check'){
    data.profile=require('./preflight').profile(opts['--profile']);
    if(opts['--before'])data.beforeBytes=read(local(opts['--before']),['.noteslide']).toString('base64');
  }
  if(data.feedback||data.profile)data.priorSnapshot=feedback.baseline(baselineKey);
  if(data.profile&&!data.beforeBytes)data.guardSnapshot=feedback.guard(key);
  const result=await js('Headless.load(JSON.parse('+JSON.stringify(JSON.stringify(data))+')).catch(e=>{return {operationError:{error:e.message,code:e.code,violations:e.violations,operationIndex:e.operationIndex}}})');
  if(result.operationError&&mode==='check'){
    const detail=result.operationError.error;
    const code=/KaTeX|parse error/i.test(detail)?'FORMULA_INVALID':/图片|资源|asset/i.test(detail)?'MISSING_IMAGE':'INVALID_DECK';
    return {ok:false,profile:data.profile.name,antiCheat:data.profile.antiCheat,diagnostics:[{code,severity:'error',detail}]};
  }
  if(result.operationError)throw Object.assign(Error(result.operationError.error),{details:result.operationError});
  if(memory)result.deckRevision=memory.deckRevision;
  if(query){
    if(mode.startsWith('render_'))await styles();
    return finishQuery(await js('LiveEditor.query('+JSON.stringify(mode)+',JSON.parse('+JSON.stringify(JSON.stringify(params))+'),'+JSON.stringify(result.deckRevision)+')'));
  }
  if(result.violations)throw Object.assign(Error('DATA_INTEGRITY_VIOLATION: 科研数据变更未获授权，请核实每一项差异。'),{violations:result.violations});
  const out=Object.create(null);
  const {encoded,backups,feedback:record,...report}=result;
  if(mode==='human-feedback'){
    const summary=feedback.report(key,record.changes);
    return {ok:true,deckRevision:result.deckRevision,...summary};
  }
  if(sandbox)report.sandbox=true;
  if(mode==='export-md'){
    const file=local(opts['-o']);
    if(ext(file)!=='.md')throw Error('请指定 .md 文件');
    const folder=opts['--assets-dir']?local(opts['--assets-dir']):file.slice(0,-3)+'_assets';
    const prefix=path.relative(path.dirname(file),folder).replaceAll('\\','/')||'.';
    const {markdown,assets}=await js('Headless.markdown('+JSON.stringify(prefix)+')');
    out.assets=[];
    for(const {name,base64} of assets){
      if(!/^[\w.-]+\.(?:png|jpe?g|webp|svg)$/i.test(name))throw Error('非法图片文件名');
      const target=path.join(folder,name);
      const bytes=Buffer.from(base64,'base64');
      fs.mkdirSync(folder,{recursive:true});
      try{fs.writeFileSync(target,bytes,{flag:'wx'})}catch(e){
        if(e.code!=='EEXIST'||!read(target,[ext(target)]).equals(bytes))throw Error('资源无法写入或存在同名异图，请更换 --assets-dir');
      }
      out.assets.push(target);
    }
    write(file,markdown,'.md');out.markdown=file;
    return {...report,outputs:out};
  }
  if(action==='operations'&&(data.dryRun||!report.operations?.length&&(!opts['-o']||local(opts['-o']).toLowerCase()===file.toLowerCase())))return {...report,dryRun:data.dryRun,deckRevision:report.previousRevision,outputs:out};
  if(data.dryRun){
    const changes=report.changes||[];
    const pages=changes.some(c=>!c.slideIndex)?backups.map((_,i)=>i):[...new Set(changes.map(c=>Math.min(c.slideIndex,backups.length)-1).filter(i=>i>=0))];
    await styles();
    const folder=fs.mkdtempSync(path.join(app.getPath('temp'),'noteslide-preview-'));
    out.previews=[];
    for(const i of pages.length?pages:[0]){
      const png=await js('Headless.png('+i+',2)');
      const file=path.join(folder,'slide-'+(i+1)+'.png');
      write(file,Buffer.from(png,'base64'),'.png');out.previews.push(file);
    }
    return {...report,dryRun:true,outputs:out};
  }
  if(compare||snap){
    if(snap){
      fs.mkdirSync(path.dirname(snapshot),{recursive:true});
      fs.writeFileSync(snapshot,Buffer.from(data.bytes,'base64'),{flag:'wx',flush:true});out.snapshot=snapshot;
    }
    return {...report,outputs:out};
  }
  const indices=opts['--slides']?opts['--slides'].split(',').map(v=>Number(v)-1):backups.map((_,i)=>i).filter(i=>opts['--include-backup']||!backups[i]);
  if(indices.some(i=>!Number.isInteger(i)||i<0||i>=backups.length)||new Set(indices).size!==indices.length)throw Error('无效的页码范围');
  if(mode==='render'&&!opts['--html-player']&&!opts['--contact-sheet']&&!opts['--pptx']&&!opts['--pdf']&&!opts['--png-dir']&&!opts['--handout'])throw Error('请指定 --html-player、--contact-sheet、--pptx、--pdf、--handout 或 --png-dir');
  if(!indices.length&&(opts['--pptx']||opts['--pdf']||opts['--png-dir']||opts['--handout']))throw Error('没有正文页，请使用 --include-backup');
  if(opts['--pdf']&&opts['--handout']&&local(opts['--pdf']).toLowerCase()===local(opts['--handout']).toLowerCase())throw Error('PDF 输出路径重复');
  for(const flag of ['--pdf','--handout'])if(opts[flag]&&ext(local(opts[flag]))!=='.pdf')throw Error('请指定 .pdf 文件');
  if(opts['--png-dir']&&opts['--contact-sheet']&&indices.some(i=>path.join(local(opts['--png-dir']),String(i+1).padStart(2,'0')+'.png').toLowerCase()===local(opts['--contact-sheet']).toLowerCase()))throw Error('拼图路径与单页 PNG 重复，请改用 overview.png');
  if(output){
    if(sandbox&&generation!==stamp(original))throw Error('CONFLICT_REVISION: 沙盒原稿已更新');
    const prior=resume?Buffer.from(data.bytes,'base64'):data.overwrite?Buffer.from(data.overwrite,'base64'):data.bytes&&output.toLowerCase()===local(source).toLowerCase()?Buffer.from(data.bytes,'base64'):undefined;
    const next=Buffer.from(encoded,'base64');
    if(mode==='fix'&&prior&&!prior.equals(next)){
      out.undo=output.slice(0,-10)+'-before-fix-'+randomUUID()+'.noteslide';
      write(out.undo,prior,'.noteslide');
    }
    if(sandbox&&!resume){
      fs.mkdirSync(path.dirname(branch),{recursive:true});
      try{fs.writeFileSync(branch,next,{flag:'wx',flush:true})}
      catch(e){if(e.code==='EEXIST')throw Error('CONFLICT_REVISION: 沙盒已有更新');throw e}
    }else{
      if(!sandbox&&mode!=='build'&&!prior&&fs.existsSync(output))throw Error('请使用新的输出路径，以免覆盖其他工程。');
      write(output,next,'.noteslide',prior);
    }
    out.noteslide=output;
    try{
      if(baselineKey!==output&&record.previous)feedback.report(baselineKey,record.changes);
      feedback.report(output,baselineKey===output?record.changes:[],record.snapshot,record.previous);
    }catch(e){report.feedbackWarning='文稿已写入，基线保存失败 '+e.message}
  }
  if(mode==='build'||mode==='render'){
    const blocked=report.diagnostics.some(d=>d.code.endsWith('OVERFLOW')&&indices.includes(d.slideIndex-1));
    if(opts['--html-player']||opts['--contact-sheet']||opts['--png-dir']||opts['--pptx'])await styles();
    if(!blocked&&opts['--html-player']){
      const file=local(opts['--html-player']);
      const player=await js('PlayerExport.html('+JSON.stringify(indices)+')');
      write(file,Buffer.from(player),'.html');out.htmlPlayer=file;
    }
    if(opts['--contact-sheet']){
      const file=local(opts['--contact-sheet']);
      const selection=opts['--slides']?indices:backups.map((_,i)=>i);
      const warnings=[...new Set(report.diagnostics.map(d=>d.slideIndex-1))];
      const request={indices:selection,cols:+opts['--cols']||3,width:+opts['--thumb-width']||480,warnings};
      const png=await js('Headless.contact('+JSON.stringify(request)+')');
      write(file,Buffer.from(png,'base64'),'.png');out.contactSheet=file;
    }
    if(!blocked&&opts['--pptx']){
      const file=local(opts['--pptx']);
      const encoded=await js('powerPointBytes('+JSON.stringify(indices)+').then(bytes=>bytes.toBase64())');
      write(file,Buffer.from(encoded,'base64'),'.pptx');out.pptx=file;
    }
    if(!blocked&&opts['--png-dir']){
      const folder=local(opts['--png-dir']),scale=Number(opts['--scale']||2);
      out.pngs=[];
      for(const i of indices){
        const png=await js('Headless.png('+i+','+scale+')');
        const file=path.join(folder,String(i+1).padStart(2,'0')+'.png');
        write(file,Buffer.from(png,'base64'),'.png');out.pngs.push(file);
      }
    }
    for(const kind of ['pdf','handout']){
      if(blocked||!opts['--'+kind])continue;
      const notes=kind==='handout',file=local(opts['--'+kind]);
      await js('Headless.prepare('+JSON.stringify(indices)+','+notes+')');
      const pdf=await wc.printToPDF({printBackground:true,preferCSSPageSize:true,margins:{top:0,right:0,bottom:0,left:0},
        ...(notes?{}:{pageRanges:indices.map(i=>i+1).sort((a,b)=>a-b).join(',')})});
      await js('Headless.reset()');
      const labels=notes?[]:await js('outlineLabels('+JSON.stringify([...indices].sort((a,b)=>a-b))+')');
      write(file,require('./bookmarks').withOutline(pdf,labels),'.pdf');out[kind]=file;
    }
  }
  if(opts['--open']){
    const target=original||output||local(source);
    spawn(process.execPath,[target],{detached:true,stdio:'ignore'}).unref();
  }
  return {...report,outputs:out};
}
function failure(e){
  const error=String(e.message||e);
  return {ok:false,...e.details,code:e.details?.code||error.match(/\b(CONFLICT_REVISION|AI_LOCKED|INVALID_EDIT|DATA_INTEGRITY_VIOLATION)\b/)?.[0]||'COMMAND_FAILED',error,...(e.violations?{violations:e.violations}:{})};
}
function run(worker=false){
  const argv=process.argv.slice(process.argv.indexOf('--cli')+1);
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-gpu-rasterization');
  app.setPath('userData',path.join(app.getPath('temp'),worker||argv[0]==='--daemon'?'NoteSlide-Worker':'NoteSlide-CLI'));
  if(worker||argv[0]==='--daemon'){
    const entry='./headless-worker.mjs';
    app.whenReady().then(()=>import(entry)).catch(e=>{console.error(e);app.exit(1)});return;
  }
  let done=false;
  function finish(result,code){
    if(done)return;done=true;
    process.stdout.write(JSON.stringify(result)+'\n',()=>app.exit(code));
  }
  const fail=e=>finish(failure(e),1);
  setTimeout(()=>fail(Error('渲染超时')),180000).unref();
  app.whenReady().then(()=>execute(argv)).then(x=>finish(x,argv[0]==='audit-public'&&!x.ok?1:0),fail);
}
module.exports={run,execute,failure};
