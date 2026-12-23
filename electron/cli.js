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
  const [mode,source,...args]=argv;
  if(!mode||mode==='--help'||source==='--help')return {ok:true,usage:usage[mode]||usage};
  if(mode==='schema')return schema();
  if(!source||!Object.hasOwn(usage,mode))throw Error(usage[mode]||'可用命令 '+Object.keys(usage).join(', '));
  const opts=options(mode,args);
  opts.stdin=stdin;
  const extracting=mode==='extract-template';
  const copying=mode==='sanitize'||mode==='import-pptx';
  const data=extracting||copying?read(local(source),[mode==='sanitize'?'.noteslide':'.pptx']).toString('base64'):loadData(mode,source,opts);
  const output=['build','edit','patch','fix'].includes(mode)?local(opts['-o']||source):null;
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
  if(mode==='build'&&output&&fs.existsSync(output)&&!opts['--dry-run']){
    // Rebuilding an existing deck must not sidestep its AI locks.
    data.overwrite=read(output,['.noteslide']).toString('base64');
  }
  const action=data.edit?.action;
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
  const result=await js('Headless.load(JSON.parse('+JSON.stringify(JSON.stringify(data))+'))');
  const out=Object.create(null);
  const {encoded,backups,...report}=result;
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
  if(mode==='render'&&!opts['--contact-sheet']&&!opts['--pptx']&&!opts['--pdf']&&!opts['--png-dir']&&!opts['--handout'])throw Error('请指定 --contact-sheet、--pptx、--pdf、--handout 或 --png-dir');
  if(!indices.length&&(opts['--pptx']||opts['--pdf']||opts['--png-dir']||opts['--handout']))throw Error('没有正文页，请使用 --include-backup');
  if(opts['--pdf']&&opts['--handout']&&local(opts['--pdf']).toLowerCase()===local(opts['--handout']).toLowerCase())throw Error('PDF 输出路径重复');
  for(const flag of ['--pdf','--handout'])if(opts[flag]&&ext(local(opts[flag]))!=='.pdf')throw Error('请指定 .pdf 文件');
  if(opts['--png-dir']&&opts['--contact-sheet']&&indices.some(i=>path.join(local(opts['--png-dir']),String(i+1).padStart(2,'0')+'.png').toLowerCase()===local(opts['--contact-sheet']).toLowerCase()))throw Error('拼图路径与单页 PNG 重复，请改用 overview.png');
  if(output){
    const prior=data.overwrite?Buffer.from(data.overwrite,'base64'):data.bytes&&output.toLowerCase()===local(source).toLowerCase()?Buffer.from(data.bytes,'base64'):undefined;
    const next=Buffer.from(encoded,'base64');
    if(mode==='fix'&&prior&&!prior.equals(next)){
      out.undo=output.slice(0,-10)+'-before-fix-'+randomUUID()+'.noteslide';
      write(out.undo,prior,'.noteslide');
    }
    write(output,next,'.noteslide',prior);out.noteslide=output;
  }
  if(mode==='build'||mode==='render'){
    const blocked=report.diagnostics.some(d=>d.code.endsWith('OVERFLOW')&&indices.includes(d.slideIndex-1));
    if(opts['--contact-sheet']||opts['--png-dir']||opts['--pptx'])await styles();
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
      write(file,pdf,'.pdf');out[kind]=file;
    }
  }
  if(opts['--open']){
    const target=output||local(source);
    spawn(process.execPath,[target],{detached:true,stdio:'ignore'}).unref();
  }
  return {...report,outputs:out};
}
function failure(e){
  const error=String(e.message||e);
  return {ok:false,code:error.match(/\b(CONFLICT_REVISION|AI_LOCKED|INVALID_EDIT)\b/)?.[0]||'COMMAND_FAILED',error};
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
  app.whenReady().then(()=>execute(argv)).then(x=>finish(x,0),fail);
}
module.exports={run,execute,failure};
