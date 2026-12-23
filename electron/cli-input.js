'use strict';
const fs=require('node:fs'),path=require('node:path');
const ext=f=>path.extname(f).toLowerCase();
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
function asset(c,base){
  if(!c||typeof c!=='object')throw Error('无效便签');
  delete c.url;delete c.filename;delete c.imageSource;
  if(!c.image)return;
  if(c.svg)throw Error('图片路径与内联 SVG 只能二选一');
  const file=local(c.image,base);
  const mime={'.pdf':'pdf','.png':'png','.jpeg':'jpeg','.jpg':'jpeg','.svg':'svg+xml','.webp':'webp'};
  const bytes=read(file,Object.keys(mime));
  c.filename=path.basename(file);
  const pdf=ext(file)==='.pdf';
  c.imageSource={linked:true,localPath:file,fileHash:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),mtimeMs:fs.statSync(file).mtimeMs};
  if(pdf){
    const page=c.pdfPage??1;
    if(!Number.isSafeInteger(page)||page<1)throw Error('pdfPage 从 1 开始，请指定有效的 PDF 页码');
    c.imageSource.pdfPage=page;
  }
  c.url='data:'+(pdf?'application/pdf':'image/'+mime[ext(file)])+';base64,'+bytes.toString('base64');
}

const queries=[...require('./live-session').methods].filter(k=>!['snapshot','apply_operations'].includes(k));
const fitFlags='--params --layout --slide --card --slide-id --card-id --element-id --width --height --font-size --text --image --svg --table --auto-trim';
const usage={
  'slot-budget':'noteslide slot-budget [deck.noteslide --slide-id ID --card-id ID | --layout NAME] [--card 1]',
  'preview-fit':'noteslide preview-fit [deck.noteslide --slide 1 --card 1 | --width PT --height PT] --params payload.json | --text TEXT | --svg plot.svg | --table table.json | --image path',
  'scan-assets':'noteslide scan-assets dir [--recursive] [--contact-sheet out.png] [--json out.json]',
  'human-feedback':'noteslide human-feedback deck.noteslide',
  ...Object.fromEntries(queries.map(q=>[q,'noteslide '+q+' [@active|deck.noteslide] [--params request.json] [--slide N] [--element-id ID] [-o preview.png]'])),
  apply:'noteslide apply deck.noteslide|@active --ops ops.json [--dry-run] [--expected-revision ID] [-o copy.noteslide]',
  'import-pptx':'noteslide import-pptx source.pptx --mode bento|native [--auto-trim] -o target.noteslide',
  sanitize:'noteslide sanitize source.noteslide -o public.noteslide',
  build:'noteslide build talk.md -o talk.noteslide [--template master.nstpl] [--contact-sheet overview.png] [--pdf talk.pdf]',
  'export-md':'noteslide export-md talk.noteslide -o talk.md [--assets-dir dir]',
  fix:'noteslide fix talk.noteslide --layout-only [-o copy.noteslide] [--dry-run]',
  patch:'noteslide patch talk.noteslide [--sandbox] [--allow-data-change] [--expected-revision HASH] [--dry-run] [--slide-id ID --card-id ID --replace-image img.png] [--slide 2 --file page.md | --slide 2 --card 1 --replace-image img.png [--auto-trim] | --slide 2 --set-notes "..." | --append-file extra.md] [-o copy.noteslide]',
  'audit-public':'noteslide audit-public file.noteslide|file.html',
  render:'noteslide render talk.noteslide [--variant ID_OR_NAME] [--contact-sheet overview.png --cols 4 --thumb-width 480] [--pdf talk.pdf] [--html-player talk_present.html] [--pptx talk.pptx] [--handout notes.pdf] [--png-dir images --scale 2] [--slides 1,2 | --include-backup]',
  inspect:'noteslide inspect talk.noteslide',check:'noteslide check talk.noteslide [--profile academic|conference|defense|minimal|custom.json] [--before old.noteslide]',
  'extract-template':'noteslide extract-template source.pptx -o style.nstpl',schema:'noteslide schema',
  edit:'noteslide edit talk.noteslide -o copy.noteslide < edit.json'
};
const render='--html-player --pptx --scale --pdf --handout --png-dir --slides --include-backup --contact-sheet --cols --thumb-width';
function options(mode,args){
  const keys={...Object.fromEntries(queries.map(q=>[q,'--params --slide --slide-id --since-revision --element-id --scale -o'])),
    apply:'--ops --expected-revision --sandbox --dry-run --allow-data-change -o','audit-public':'','import-pptx':'-o --mode --auto-trim',sanitize:'-o','export-md':'-o --assets-dir --variant',fix:'-o --layout-only --dry-run --expected-revision',build:'--dry-run -o --open --template --base --format --allow-data-change '+render,render:render+' --variant',
    edit:'-o --base --dry-run --expected-revision',inspect:'--open',check:'--variant --profile --before','slot-budget':fitFlags,'preview-fit':fitFlags,'scan-assets':'--recursive --json --contact-sheet','human-feedback':'','extract-template':'-o',
    patch:'--slide-id --card-id --dry-run --expected-revision -o --base --format --slide --card --file --auto-trim --replace-image --set-notes --append-file'};
  const flags=Object.create(null),allowed=keys[mode].split(' ');
  if(['patch','edit','fix'].includes(mode))allowed.push('--sandbox','--allow-data-change','--open');
  for(let i=0;i<args.length;i++){
    const k=args[i];
    if(!k||!allowed.includes(k)||k in flags)throw Error('未知或重复选项 '+k+'。示例 '+usage[mode]);
    if(['--recursive','--layout-only','--dry-run','--open','--include-backup','--auto-trim','--sandbox','--allow-data-change'].includes(k))flags[k]=true;
    else{
      const value=args[++i];
      if(value==null||k!=='--set-notes'&&(!value||value.startsWith('--')||value==='-o'))throw Error(k+' 缺少参数。示例 '+usage[mode]);
      flags[k]=value;
    }
  }
  for(const key of ['--slide','--card','--thumb-width']){
    if(key in flags&&(!/^[1-9]\d*$/.test(flags[key])||!Number.isSafeInteger(+flags[key])))throw Error(key+' 请填写从 1 开始的整数');
  }
  for(const [key,list] of Object.entries({'--mode':['native','bento'],'--cols':['3','4'],'--scale':queries.includes(mode)?['1','2','3','4']:['2','3'],'--format':['md','json']})){
    if(key in flags&&!list.includes(flags[key]))throw Error(key+' 可选 '+list.join(' / '));
  }
  if((flags['--cols']||flags['--thumb-width'])&&!flags['--contact-sheet'])throw Error('请指定 --contact-sheet overview.png');
  if(flags['--thumb-width']&&(+flags['--thumb-width']<160||+flags['--thumb-width']>1920))throw Error('--thumb-width 范围 160–1920');
  if(mode==='fix'&&!flags['--layout-only'])throw Error(usage.fix);
  if(['import-pptx','sanitize','build','edit','export-md','extract-template'].includes(mode)&&!flags['-o'])throw Error('缺少输出文件。示例 '+usage[mode]);
  for(const [key,suffix] of [['--html-player','.html'],['--contact-sheet','.png'],['--pptx','.pptx'],['--pdf','.pdf'],['--handout','.pdf']]){
    if(key in flags&&ext(local(flags[key]))!==suffix)throw Error(key+' 请指定 '+suffix+' 文件');
  }
  return flags;
}
function parseFile(file,opts){
  const buf=file==='-'?(opts.stdin??fs.readFileSync(0)):read(local(file),['.md','.markdown','.json']);
  if(opts['--format']==='md'||(!opts['--format']&&/\.md$|\.markdown$/i.test(file))){
    const {parseMarkdown}=require(fs.existsSync(path.join(__dirname,'md-deck-parser.js'))?'./md-deck-parser':'../src/core/md-deck-parser');
    return parseMarkdown(buf.toString('utf8'));
  }
  try{return json(buf)}catch(e){throw Error('JSON 解析失败。Markdown 请使用 .md 或 --format md。'+e.message)}
}
function patch(opts){
  const selected=['--file','--append-file','--replace-image','--set-notes'].filter(k=>k in opts);
  const index=+opts['--slide']||undefined,cardIndex=+opts['--card']||undefined;
  const page=index||opts['--slide-id'],card=cardIndex||opts['--card-id'];
  if(index&&opts['--slide-id']||cardIndex&&opts['--card-id'])throw Error('序号与 ID 请二选一');
  if(selected.length!==1||!!page===!!opts['--append-file']||!!card!==!!opts['--replace-image']||opts['--auto-trim']&&!card)
    throw Error('一次只能执行一种补丁，请检查页号、便签序号和选项。'+usage.patch);
  if(card)return {action:'image',index,cardIndex,image:{image:opts['--replace-image'],autoTrim:!!opts['--auto-trim']}};
  if('--set-notes' in opts)return {action:'notes',index,notes:opts['--set-notes']};
  const raw=parseFile(opts['--file']||opts['--append-file'],opts);
  const slides=raw?.slides??[raw];
  if(!Array.isArray(slides)||!slides.length||slides.some(s=>!s?.layout))throw Error('补丁需要含 layout 的单页或 slides 数组');
  if(!page)return {action:'append',slides};
  if(slides.length!==1)throw Error('替换只接受一页，追加多页请用 --append-file');
  return {action:'upsert',index,slide:slides[0]};
}
function loadData(mode,source,opts){
  const origin=mode==='patch'?opts['--file']||opts['--append-file']||'-':source;
  const base=opts['--base']?local(opts['--base']):origin==='-'?process.cwd():path.dirname(local(origin));
  const data=Object.create(null);
  if(mode==='build'){
    const input=parseFile(source,opts);
    if(!Array.isArray(input?.slides))throw Error('需要 slides 数组');
    const tpl=opts['--template']?local(opts['--template']):input.template?local(input.template,base):null;
    if(tpl)data.template=read(tpl,['.nstpl']).toString('base64');
    data.input=input;
  }else{
    data.bytes=read(local(source),['.noteslide','.nstpl','.json']).toString('base64');
    if(mode==='edit'||mode==='patch'){
      if(ext(source)!=='.noteslide')throw Error('只允许编辑 .noteslide');
      data.edit=mode==='patch'?{...patch(opts),patch:true,slideId:opts['--slide-id'],cardId:opts['--card-id']}:json(opts.stdin??fs.readFileSync(0));
      if(data.edit.image)asset(data.edit.image,base);
    }
    if(mode==='fix')data.edit={action:'fix'};
    data.inspectOnly=mode==='inspect';
  }
  for(const s of data.input?.slides||data.edit?.slides||(data.edit?.slide?[data.edit.slide]:[])){
    for(const c of [...s.cards||[],...s.freeElements||[],...(s.cards||[]).flatMap(c=>c.extraBlocks||[])])asset(c,base);
  }
  return data;
}
module.exports={asset,ext,read,local,options,usage,loadData,patch};
