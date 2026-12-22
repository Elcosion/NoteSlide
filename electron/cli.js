'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {fileURLToPath}=require('node:url');
const {randomUUID}=require('node:crypto');
const root=__dirname;
const ext=f=>path.extname(f).toLowerCase();
const schema=()=>JSON.parse(fs.readFileSync(path.join(root,'ai-deck.schema.json'),'utf8'));
function local(value,base=process.cwd()){
  if(typeof value!=='string'||!value.trim()||/^(?:[\\/]{2}|[a-z]{2,}:)|[:]/i.test(value.replace(/^[A-Za-z]:[\\/]/,'')))throw Error('需要本地文件路径');
  return path.resolve(base,value);
}
function read(file,types){
  const stat=fs.statSync(file);
  if(!types.includes(ext(file))||!stat.isFile()||stat.size>256*1024*1024)throw Error('文件类型或大小无效 '+file);
  return fs.readFileSync(file);
}
function json(bytes){return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))}
function write(file,data,suffix){
  if(ext(file)!==suffix)throw Error('输出文件必须使用 '+suffix);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=path.join(path.dirname(file),'.noteslide-'+randomUUID()+'.tmp');
  fs.writeFileSync(tmp,data,{flag:'wx',flush:true});
  fs.renameSync(tmp,file);
}
function options(args){
  const flags=Object.create(null);
  for(let i=0;i<args.length;i++){
    const k=args[i];
    if(['--open','--include-backup'].includes(k))flags[k]=true;
    else if(['-o','--template','--scale','--pdf','--handout','--png-dir','--slides','--base'].includes(k)&&args[i+1]&&!args[i+1].startsWith('-'))flags[k]=args[++i];
    else throw Error('未知选项或缺少参数 '+k);
  }
  if(flags['--scale']&&!['2','3'].includes(flags['--scale']))throw Error('PNG 倍率只能是 2 或 3');
  return flags;
}
function asset(c,base){
  if(!c||typeof c!=='object')throw Error('无效便签');
  delete c.url;delete c.filename;
  if(!c.image)return;
  if(c.svg)throw Error('图片路径与内联 SVG 只能二选一');
  const file=local(c.image,base);
  const mime={'.png':'png','.jpeg':'jpeg','.jpg':'jpeg','.svg':'svg+xml','.webp':'webp'};
  const bytes=read(file,Object.keys(mime));
  c.filename=path.basename(file);
  c.url='data:image/'+mime[ext(file)]+';base64,'+bytes.toString('base64');
}
function loadData(mode,source,opts){
  const base=opts['--base']?local(opts['--base']):source==='-'?process.cwd():path.dirname(local(source));
  const data=Object.create(null);
  if(mode==='build'){
    const input=json(source==='-'?fs.readFileSync(0):read(local(source),['.json']));
    if(!Array.isArray(input?.slides))throw Error('需要 slides 数组');
    const tpl=opts['--template']?local(opts['--template']):input.template?local(input.template,base):null;
    if(tpl)data.template=read(tpl,['.nstpl']).toString('base64');
    for(const s of input.slides)for(const c of s.cards||[])asset(c,base);
    data.input=input;
  }else{
    data.bytes=read(local(source),['.noteslide','.nstpl','.json']).toString('base64');
    if(mode==='edit'){
      if(ext(source)!=='.noteslide')throw Error('只允许编辑 .noteslide');
      const edit=json(fs.readFileSync(0));
      if(edit.image)asset(edit.image,base);
      for(const c of edit.slide?.cards||[])asset(c,base);
      data.edit=edit;
    }
    data.inspectOnly=mode==='inspect';
  }
  return data;
}
function css(){
  return fs.readFileSync(path.join(root,'app.css'),'utf8').replace(/url\(fonts\/([\w.-]+\.woff2)\)/g,(_,name)=>
    'url(data:font/woff2;base64,'+fs.readFileSync(path.join(root,'fonts',name)).toString('base64')+')');
}
async function execute(argv){
  const [mode,source,...args]=argv;
  if(mode==='schema')return schema();
  if(!source||!['build','edit','check','inspect','render'].includes(mode))throw Error('用法: noteslide-cli build|check|inspect|render|schema');
  const opts=options(args);
  const data=loadData(mode,source,opts);
  const output=mode==='build'||mode==='edit'?local(opts['-o']):null;
  if(output&&ext(output)!=='.noteslide')throw Error('请用 -o 指定 .noteslide 文件');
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
      allow=/^(index\.html|app\.(js|css)|fonts\/[\w.-]+\.woff2|assets\/[\w.-]+\.(?:jpg|png|svg|webp|jpeg))$/i.test(rel);
    }
    respond({cancel:!allow});
  });
  const js=code=>wc.executeJavaScript(code);
  await win.loadFile(path.join(root,'index.html'));
  await js('new Promise((resolve,reject)=>{const start=Date.now();function poll(){if(document.body.dataset.ready)resolve(true);else if(Date.now()-start>10000)reject(Error("编辑器初始化超时"));else setTimeout(poll,20)}poll()})');
  // The source text is always passed as a quoted JSON string. Never execute
  // model-generated HTML or allow a renderer to choose a filesystem path.
  const result=await js('Headless.load(JSON.parse('+JSON.stringify(JSON.stringify(data))+'))');
  const out=Object.create(null);
  const {encoded,backups,...report}=result;
  const indices=opts['--slides']?opts['--slides'].split(',').map(v=>Number(v)-1):backups.map((_,i)=>i).filter(i=>opts['--include-backup']||!backups[i]);
  if(indices.some(i=>!Number.isInteger(i)||i<0||i>=backups.length)||new Set(indices).size!==indices.length)throw Error('无效的页码范围');
  if(mode==='render'&&!opts['--pdf']&&!opts['--png-dir']&&!opts['--handout'])throw Error('请指定输出 PDF、讲义或 PNG 目录');
  if(!indices.length&&(opts['--pdf']||opts['--png-dir']||opts['--handout']))throw Error('没有正文页，请使用 --include-backup');
  if(opts['--pdf']&&opts['--handout']&&local(opts['--pdf']).toLowerCase()===local(opts['--handout']).toLowerCase())throw Error('PDF 输出路径重复');
  for(const flag of ['--pdf','--handout'])if(opts[flag]&&ext(local(opts[flag]))!=='.pdf')throw Error('请指定 .pdf 文件');
  if(opts['--png-dir'])local(opts['--png-dir']);
  if(output){
    if(mode==='edit'&&output.toLowerCase()===local(source).toLowerCase()&&!read(output,['.noteslide']).equals(Buffer.from(data.bytes,'base64')))throw Error('工程已改变，请重新读取');
    write(output,Buffer.from(encoded,'base64'),'.noteslide');out.noteslide=output;
  }
  if(mode==='build'||mode==='render'){
    const blocked=report.diagnostics.some(d=>d.code==='OVERFLOW'&&indices.includes(d.slideIndex-1));
    if(!blocked&&opts['--png-dir']){
      const folder=local(opts['--png-dir']),scale=Number(opts['--scale']||2);
      await js('globalThis.cliStyleSheet='+JSON.stringify(css())+';true');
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
function run(){
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-gpu-rasterization');
  app.setPath('userData',path.join(app.getPath('temp'),'NoteSlide-CLI'));
  let done=false;
  function finish(result,code){
    if(done)return;done=true;
    process.stdout.write(JSON.stringify(result)+'\n',()=>app.exit(code));
  }
  const fail=e=>finish({ok:false,error:String(e.message||e)},1);
  setTimeout(()=>fail(Error('渲染超时')),180000).unref();
  app.whenReady().then(()=>execute(process.argv.slice(process.argv.indexOf('--cli')+1))).then(x=>finish(x,0),fail);
}
module.exports={run};
