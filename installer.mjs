import fs from 'node:fs';
import path from 'node:path';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import zip from './src/vendor/fflate.js';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const pkg='resources/packaging';
const out=path.resolve('output/v5.1/package');
const source=path.resolve('release/NoteSlide-win32-x64-5.1.0');
const hash=buf=>createHash('sha256').update(buf).digest('hex');
if(process.platform!=='win32')throw Error('Run the Windows installer build on Windows.');
const tool=fs.readFileSync(pkg+'/nsis-3.11.zip');
if(hash(tool)!=='c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1')throw Error('Unexpected NSIS archive');
const nsis=zip.unzipSync(tool);
for(const [name,data] of Object.entries(nsis)){
  if(name.endsWith('/'))continue;
  const file=path.join(out,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,data);
}
const run=promisify(execFile);
const compiler=path.join(out,'nsis-3.11/Bin/makensis.exe');
const dirs=new Set(),files=[],remove=[],check=[],manifest={};
let bytes=0;
// Explicit allow-list of release paths, no directory-wide uninstall wildcards.
function enumerate(dir=''){
  const children=fs.readdirSync(path.join(source,dir),{withFileTypes:true});
  dirs.add(dir);
  files.push('  SetOutPath "$INSTDIR'+(dir?'\\'+dir:'')+'"');
  for(const entry of children){
    const relative=path.join(dir,entry.name);
    if(!/^[\w\-\.]+$/.test(entry.name)||entry.isSymbolicLink())throw Error('Unexpected package entry: '+relative);
    if(entry.isDirectory())continue;
    if(!entry.isFile()||!/\.(bin|cmd|md|mjs|nstpl|svg|css|dat|dll|exe|html|ico|jpe?g|js|json|pak|png|txt|woff2)$|^(LICENSE|version)$/i.test(relative))throw Error(relative);
    if(/\.test\.|\.spec\.|^locales\\(?!zh-CN\.pak$|en-US\.pak$)/i.test(relative))throw Error('Unexpected release file: '+relative);
    check.push('  IfFileExists "$INSTDIR\\'+relative+'" 0 unpack');
    const bin=fs.readFileSync(path.join(source,relative));
    bytes+=bin.length;
    manifest[relative]=hash(bin);
    files.push('  File "'+path.join(source,relative)+'"');
    remove.push('  Delete "$INSTDIR\\'+relative+'"');
  }
  // Emit every child directory after its parent files. SetOutPath is stateful.
  for(const entry of children)if(entry.isDirectory())enumerate(path.join(dir,entry.name));
}
enumerate();
// Do not redistribute archived experiments, including files left by an
// earlier incremental build. Abort without removing anything from disk.
if(Object.keys(manifest).some(file=>/^resources[\\/]app[\\/]assets[\\/]image\d*\.(?:png|jpe?g)$/i.test(file)))
  throw Error('Unexpected legacy media in the desktop output. Build into a clean directory.');
for(const file of ['dist/index.html',path.join(source,'resources/app/app.js')]){
  if(/"cee-\d+-\d+"/i.test(fs.readFileSync(file,'utf8')))throw Error('Unexpected sample assets in '+file);
}
if(JSON.parse(fs.readFileSync(path.join(source,'resources/app/package.json'))).version!=='5.1.0')
  throw Error('Unexpected packaged Electron version');
const icon=path.join('resources/app/assets/app.ico');
const required=['NoteSlide.exe','bin/noteslide.cmd','resources/app/server.mjs','resources/app/md-deck-parser.js','resources/app/SKILL.md',icon,'resources/app/assets/doc.ico','resources/app/assets/tpl.ico',
  'resources/app/cli-input.js','resources/app/integration.js','resources/app/command-path.js','resources/app/ai/examples/decay.md','resources/app/cli.js','resources/app/ai-deck.schema.json','resources/app/main.js','resources/app/index.html','resources/app/preload.js',
  'resources/app/clipboard.js','resources/app/app.css','resources/app/app.js','resources/app/package.json'];
for(const dir of ['skill','guidelines','profiles','examples']){
  for(const name of fs.readdirSync('ai/'+dir,{recursive:true})){
    const file=path.join('ai',dir,String(name));
    if(!fs.statSync(file).isFile())continue;
    if(manifest[path.join('resources/app',file)]!==hash(fs.readFileSync(file)))throw Error('Missing or stale AI resource '+file);
  }
}
if(required.some(file=>!manifest[path.normalize(file)])||Object.keys(manifest).length<100)throw Error('Build the complete desktop release first.');
for(const dir of [...dirs].filter(Boolean).sort((a,b)=>b.length-a.length))remove.push('  RMDir "$INSTDIR\\'+dir+'"');
const stamp=hash(JSON.stringify(manifest)).slice(0,20);
async function compile(kind){
  const test=kind==='isolated',portable=kind==='portable';
  const id=randomUUID();
  const dir=path.join(out,'test-'+id);
  const key='Software\\NoteSlide.InstallTest.'+id;
  const names=test?{HOME:path.join(dir,'默认安装'),CUSTOM:path.join(dir,'测试 安装'),DESK:path.join(dir,'Desktop'),MENU:path.join(dir,'Start Menu'),REG:key}:
    {HOME:'$LOCALAPPDATA\\Programs\\NoteSlide',DESK:'$DESKTOP',MENU:'$SMPROGRAMS',REG:'Software'};
  const dest=test?path.join(out,'test-installer.exe'):path.resolve('release/NoteSlide-'+(portable?'Portable':'Setup')+'-5.1.0-x64.exe');
  const args={...names,OUT:dest,MB:Math.ceil(bytes/1e6),STAMP:stamp,CHECK:check.join('\n'),FILES:files.join('\n'),REMOVE:remove.join('\n'),APPICON:path.join(source,icon),KIB:Math.ceil(bytes/1024)};
  const template=fs.readFileSync(pkg+(portable?'/portable.nsi':'/installer.nsi'),'utf8');
  const script=template.replace(/@([A-Z]+)@/g,(_,name)=>args[name]??'');
  const target=path.join(out,kind+'.nsi');
  fs.writeFileSync(target,script);
  const options={windowsHide:true,stdio:'inherit'};
  await run(compiler,['/INPUTCHARSET','UTF8','/V2','/WX',...(test?['/DISOLATED']:[]),target],{windowsHide:true}).catch(e=>{throw Error(e.stdout+e.stderr)});
  const blue=Number(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Add-Type -Path (Resolve-Path tools/IconResources.cs) -ReferencedAssemblies System.Drawing; "+
    "[IconResources]::BlueFraction($env:SETUP_EXE,256).ToString([Globalization.CultureInfo]::InvariantCulture)"],
    {encoding:'utf8',windowsHide:true,env:{...process.env,SETUP_EXE:dest}}));
  if(!(blue>.40))throw Error('Wrong setup icon');
  for(const [file,digest] of Object.entries(manifest)){
    if(hash(fs.readFileSync(path.join(source,file)))!==digest)throw Error('Payload changed during compilation: '+file);
  }
  const info={uncompressedBytes:bytes,stamp,blue,file:dest,hash:hash(fs.readFileSync(dest)),bytes:fs.statSync(dest).size,manifest};
  const report=path.join(out,kind+'.json');
  fs.writeFileSync(report,JSON.stringify(info,null,2));
  console.log(dest,info.hash,info.bytes,Object.keys(manifest).length,'files');
  if(test){
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.resolve(pkg,'verify.ps1'),id],options);
  }
}
const jobs=process.argv.includes('--test')?['isolated']:process.argv.includes('--verify')?['isolated','portable','release']:['portable','release'];
await Promise.all(jobs.map(compile));
