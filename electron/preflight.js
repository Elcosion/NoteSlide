'use strict';
const fs=require('node:fs'),path=require('node:path');
const {read,local,asset,ext}=require('./cli-input');
const json=file=>JSON.parse(read(local(file),['.json']).toString().replace(/^\uFEFF/,''));
function profile(name='academic'){
  const root=path.join(__dirname,fs.existsSync(path.join(__dirname,'ai'))?'ai':'../ai','profiles');
  const base=json(path.join(root,'academic.json'));
  if(name==='minimal')return {...base,name};
  const bundled=['academic','conference','defense'].includes(name);
  const custom=json(bundled?path.join(root,name+'.json'):name);
  if(!custom||typeof custom!=='object'||Array.isArray(custom))throw Error('检查配置需要 JSON 对象');
  const p={...base,...custom,name:bundled?name:'custom',antiCheat:base.antiCheat};
  if(![p.minDpi,p.minFontSizePt,p.maxChars].every(v=>Number.isFinite(v)&&v>0)||!Array.isArray(p.internalCodes)||
    !p.internalCodes.every(v=>typeof v==='string'&&v.length))throw Error('检查配置无效');
  return p;
}
function payload(params,opts){
  const p={...params,...params.payload};
  delete p.payload;
  for(const [k,v] of Object.entries({'--slide':'slide','--card':'card','--width':'widthPt','--height':'heightPt','--font-size':'fontSizePt'})){
    if(opts[k])p[v]=Number(opts[k]);
  }
  for(const [k,v] of Object.entries({'--slide-id':'slideId','--card-id':'cardId','--element-id':'elementId','--layout':'layout','--text':'text','--image':'image','--auto-trim':'autoTrim'})){
    if(opts[k])p[v]=opts[k];
  }
  if(opts['--svg'])p.svg=opts['--svg'].trim().startsWith('<')?opts['--svg']:read(local(opts['--svg']),['.svg']).toString();
  if(opts['--table'])p.table=opts['--table'].trim().startsWith('[')?JSON.parse(opts['--table']):json(opts['--table']);
  asset(p,process.cwd());
  return p;
}
async function scan(dir,opts,js,write){
  const sheet=opts['--contact-sheet']&&local(opts['--contact-sheet']);
  const output=opts['--json']&&local(opts['--json']);
  if(output&&ext(output)!=='.json')throw Error('索引需要 .json 文件');
  const files=/** @type {any[]} */([]),errors=/** @type {any[]} */([]);
  const queue=[dir];
  while(queue.length){
    const folder=queue.shift();
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
      const file=path.join(folder,entry.name);
      if(entry.isSymbolicLink())continue;
      if(entry.isDirectory()&&opts['--recursive'])queue.push(file);
      if(!entry.isFile()||!/\.(png|jpe?g|svg|pdf|webp)$/i.test(file)||file.toLowerCase()===sheet?.toLowerCase())continue;
      const relativePath=path.relative(dir,file).replaceAll('\\','/'),format=ext(file).slice(1);
      try{
        const {size,mtimeMs}=fs.statSync(file);
        const source=/** @type {any} */({image:file});asset(source,dir);
        const info=await js('AssetScanner.decode('+JSON.stringify(source.url)+','+JSON.stringify(format)+','+!!sheet+')');
        files.push({relativePath,filename:entry.name,format,fileSizeBytes:size,mtimeMs,...info});
      }catch(e){errors.push({relativePath,error:e.message})}
    }
  }
  const outputs=/** @type {any} */({});
  if(sheet&&files.length){
    const png=await js('AssetScanner.sheet(JSON.parse('+JSON.stringify(JSON.stringify(files))+'))');
    write(sheet,Buffer.from(png,'base64'),'.png');outputs.contactSheet=sheet;
  }
  for(const f of files)delete f.thumb;
  const groups=await js('AssetScanner.groups(JSON.parse('+JSON.stringify(JSON.stringify(files))+'))');
  const report={ok:!errors.length&&(!sheet||!!files.length),files,groups,errors,outputs};
  if(output){outputs.json=output;write(output,JSON.stringify(report,null,2),'.json')}
  return report;
}
module.exports={scan,payload,profile};
