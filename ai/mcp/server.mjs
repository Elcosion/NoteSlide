#!/usr/bin/env node
// One JSON-RPC message per line. Serialize writes so edits observe the last
// completed revision. Share a single sandboxed Chromium worker for this connection.
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
const native=!!process.versions.electron;
const schema=JSON.parse(fs.readFileSync(new URL(native?'./ai-deck.schema.json':'../schema/ai-deck.schema.json',import.meta.url),'utf8'));
const file={type:'string',minLength:1},index={type:'integer',minimum:1},indices={type:'array',items:index,minItems:1,uniqueItems:true};
const bool={type:'boolean'},obj={type:'object'},common={deck:file,output:file};
const sheet={cols:{type:'integer',enum:[3,4]},thumbWidth:{type:'integer',minimum:160,maximum:1920}};
const target={...common,slideId:file,cardId:file,elementId:file,blockIndex:index};
const queries={
  get_editor_state:'查看活动标签、未保存状态、选区和版本。离线返回 connected=false。',
  get_task:'领取用户在 AI 面板发送的下一条本地任务（一次性）。',
  get_design_preferences:'读取用户、工程和当前页偏好。',
  get_outline:'先读轻量大纲与 deckRevision。省略 deck 使用活动编辑器。',
  get_slide:'读取单页语义、便签和自由对象。slide 从 1 开始。',
  get_element:'按 elementId 查看单个对象及测量值。',
  get_changes_since:'按 sinceRevision 返回变化的页与字段，reset 表示需要重读。',
  render_debug_overlay:'查看带标签的分析图及 ID 映射，output 可选。',
  render_region:'按对象 ID 或归一化 region {x,y,w,h} 渲染局部。',
  measure_element:'读取实际字号、溢出、DPI 与余量。'
};
const slot={deck:file,slideId:file,cardId:file,elementId:file,slide:index,card:index,layout:file,widthPt:{type:'number'},heightPt:{type:'number'}};
const definitions=[
 ['get_slot_budget','按版式或文稿内的卡片查询可用空间，单位 pt。',slot,[]],
 ['preview_fit','在隔离渲染器内试排一种内容。',{...slot,text:file,svg:file,table:{type:'array',items:{type:'array',items:{type:['string','number']}}},image:file,autoTrim:bool,fontSizePt:{type:'number'},payload:obj},[]],
 ['scan_assets','本地素材目录，PDF 取首页。',{directory:file,recursive:bool,contactSheet:file,json:file},['directory']],
 ['get_human_feedback','对照上次 AI 交付，列出人工改动与待确认的本机偏好。',{deck:file},[]],
 ...Object.entries(queries).map(([k,d])=>[k,d,{deck:file,slide:index,slideId:file,elementId:file,cardId:file,sinceRevision:file,
   ...(k.startsWith('render_')?{output:file,region:obj,scale:{type:'integer',minimum:1,maximum:4},showPlotBox:bool,showOverflow:bool,showMargins:bool,showLocks:bool}:{})},k==='get_changes_since'?['sinceRevision']:[]]),
 ['apply_operations','原子事务。省略 deck 提交至活动窗口审阅。每项使用 action、slideId、elementId 或 selector。优先 dryRun 和 expectedRevision。',{...common,operations:{type:'array',items:obj,minItems:1},expectedRevision:file,dryRun:bool,allowDataChange:bool,respectManualOverrides:bool,sandbox:bool},['operations']],
 ['audit_public','独立检查公开文稿或单文件 HTML 放映包。',{deck:file},['deck']],
 ['sanitize','创建脱敏副本。',common,['deck','output']],
 ['export_html','导出独立脱敏放映包。',common,['deck','output']],
 ['update_text','更新文本或公式。blockIndex 从 1 开始，文本支持 Markdown 和 $…$。',{...target,text:{type:'string'}},['deck','slideId','text']],
 ['update_table','更新表格，highlightRows 从 0 开始。',{...target,table:{type:'array',items:{type:'array',items:{type:['string','number']}}},hasHeaderRow:bool,highlightRows:{type:'array',items:{type:'integer',minimum:0}},colAligns:{type:'array',items:file}},['deck','slideId']],
 ['set_cell','设置单元格，行列均从 1 开始。',{...target,row:index,col:index,value:{type:['string','number']}},['deck','slideId','row','col','value']],
 ['add_annotation','新增或按 id 更新 rect / arrow / label / magnifier，坐标归一化。',{...target,annotation:obj},['deck','slideId','annotation']],
 ['set_layout','调整分割权重、切换版式或恢复自适应。',{...target,weights:{type:'array',items:{type:'number'}},layout:file,autoLayout:bool},['deck','slideId']],
 ['move_card','交换便签或停靠至目标边缘。',{...target,targetCardId:file,position:{type:'string',enum:['swap','left','right','top','bottom']}},['deck','slideId','cardId','targetCardId']],
 ['change_theme','更新母版材质、配色或字体。',{...common,surfacePreset:file,presetId:file,palette:{type:'array',items:file},typography:obj},['deck']],
 ['diff','比较两个本地文稿的逐页与逐卡变更。',{deck:file,other:file},['deck','other']],
 ['snapshot','在文稿旁的本地备份目录创建命名快照，已有名称不可覆盖。',{deck:file,name:file},['deck','name']],
 ['restore','从命名快照恢复当前文稿。',{...common,name:file},['deck','name']],
 ['export_markdown','导出可回编的 Markdown 和本地图片。',{...common,assetsDir:file},['deck','output']],
 ['fix_layout','仅修复排版，返回前后诊断。',{...common},['deck']],

 ['get_schema','获取 13 种版式、四套母版、过场、文献及表格高亮 Schema 与 SVG 静帧约定',{},[]],
 ['create_deck','source 本地 .md 或 .json、markdown 原文、input 对象三选一。按 theme.surfacePreset 或 .nstpl 建稿，支持 freeElements、merges、transition、citation、tinted、verticalAlign 与 highlightRows。base 为图片基准目录。',{input:obj,source:file,markdown:file,output:file,template:file,base:file,contactSheet:file,...sheet},['output']],
 ['render_contact_sheet','拼图自检，默认包括备用页，output 为 PNG。',{...common,...sheet,slides:indices},['deck','output']],
 ['patch_slide','按页号 slide 替换 file 或 markdown、换图 card + replaceImage 或改 setNotes。appendFile 追加多页。省略 output 原地写入。',{...common,slideId:file,cardId:file,slide:index,card:index,file,markdown:file,replaceImage:file,autoTrim:bool,appendFile:file,setNotes:{type:'string'},base:file},['deck']],
 ['inspect_deck','读取文稿或模板结构、公式和备注',{deck:file},['deck']],
 ['upsert_slide','按 1 起始页号替换，支持 citation 及卡片 tinted、verticalAlign、highlightRows。省略 index 追加，省略 output 原地修改。',{...common,index,slide:obj,base:file},['deck','slide']],
 ['delete_slides','删除指定页号，至少保留一页。省略 output 原地修改。',{...common,indices},['deck','indices']],
 ['reorder_slides','用全部页号的排列重排，省略 output 原地修改。',{...common,indices},['deck','indices']],
 ['replace_image','替换第 index 页第 cardIndex 卡首图。image 为含本地 image 路径（含 PDF，可选 pdfPage）或 svg 的对象，支持 autoTrim 和 annotations。',{...common,index,slideId:file,cardId:file,cardIndex:index,image:obj,base:file},['deck','image']],
 ['check_layout','分级检查版面、SVG 与学术格式',{deck:file,profile:file,before:file},['deck']],
 ['render_slides','高清 PNG，页码从 1 开始。指定页码时包含所选备用页。',{deck:file,directory:file,slides:indices,scale:{type:'integer',enum:[2,3]},includeBackup:bool},['deck','directory']],
 ['export_pdf','导出矢量正文或 A4 备注讲义',{...common,handout:bool,includeBackup:bool},['deck','output']],
 ['export_pptx','导出可编辑 PowerPoint 演示文稿',{...common,slides:indices,includeBackup:bool},['deck','output']],
 ['import_pptx','将本地 PPTX 导入为新的可编辑工程。bento 为默认，native 保留坐标；autoTrim 可选去白边。',{source:file,output:file,mode:{type:'string',enum:['bento','native']},autoTrim:bool},['source','output']],
 ['extract_template','读取本地 PPTX 的主题、母版和页脚，生成三页示例模板',{source:file,output:file},['source','output']],
 ['open_gui','在桌面打开指定工程，供人工编辑',{deck:file},['deck']]
];
const edits=new Set("create_deck patch_slide upsert_slide delete_slides reorder_slides replace_image update_text update_table set_cell add_annotation set_layout move_card change_theme snapshot restore fix_layout".split(" "));
for(const [key,,props] of definitions)if(edits.has(key))Object.assign(props,{dryRun:bool,...(key==="create_deck"?{}:{expectedRevision:file})});
for(const [key,,props] of definitions){
  if(edits.has(key)&&key!=='snapshot')Object.assign(props,{allowDataChange:{type:'boolean',description:'仅在用户明确授权修改科研数据时使用。'}});
  if(edits.has(key)&&!['snapshot','create_deck'].includes(key))Object.assign(props,{sandbox:bool});
  if(['export_pdf','export_pptx','render_contact_sheet','render_slides','export_markdown','check_layout'].includes(key))Object.assign(props,{variant:file});
}
const tools=definitions.map(([key,description,properties,required])=>({name:'noteslide_'+key,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
function valid(v,t){
  if(Array.isArray(t.type))return t.type.includes(typeof v);
  if(t.enum)return t.enum.includes(v);
  if(t.type==='integer')return Number.isSafeInteger(v)&&v>=(t.minimum??1)&&v<=(t.maximum??Number.MAX_SAFE_INTEGER);
  if(t.type==='array')return Array.isArray(v)&&v.length>=(t.minItems||0)&&(!t.uniqueItems||new Set(v).size===v.length)&&v.every(x=>valid(x,t.items));
  return typeof v===t.type&&v!==null&&!Array.isArray(v)&&(t.type!=='string'||!t.minLength||v.trim().length>0);
}
let worker,seq=0;
function connect(){
  const exe=native?process.execPath:process.env.NOTESLIDE_EXE||fileURLToPath(new URL('../../release/NoteSlide-win32-x64-5.1.0/NoteSlide.exe',import.meta.url));
  const cp=spawn(exe,['--headless-worker'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  const state={cp};
  function stop(error){
    if(worker===state)worker=null;
    state.pending?.reject(error);
    state.pending=null;
  }
  cp.once('error',stop);
  cp.stdin.on('error',stop);
  cp.once('close',()=>stop(Error('渲染进程已退出，请重新检查文稿版本后再试')));
  createInterface({input:cp.stdout}).on('line',line=>{
    if(!line.trim())return;
    try{
      const {id,result,error}=JSON.parse(line);
      if(id!==state.pending?.id)throw Error('渲染响应序号不匹配');
      if(error)state.pending.reject(Object.assign(Error(error.message),{data:error.data}));
      else state.pending.resolve(result);
      state.pending=null;
    }catch(error){stop(error);cp.stdin.end()}
  });
  return state;
}
function run(argv,input){
  return new Promise((resolve,reject)=>{
    if(!worker||worker.cp.exitCode!==null)worker=connect();
    const id=++seq;
    worker.pending={resolve,reject,id};
    const stdin=typeof input==='string'?input:JSON.stringify(input);
    worker.cp.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method:'execute',params:{argv,stdin}})+'\n');
  });
}

function name(s){
  if(/^(?:[\\/]{2}|[a-z]{2,}:)/i.test(s))throw Error('仅支持本地路径');
  return path.resolve(s);
}
async function invoke({name:key,arguments:a={}}){
  const tool=tools.find(t=>t.name===key);
  if(!tool)throw Error('未知工具');
  const {properties,required}=tool.inputSchema;
  if(required.some(k=>!Object.hasOwn(a,k))||Object.keys(a).some(k=>!Object.hasOwn(properties,k)||!valid(a[k],properties[k])))throw Error('工具参数类型不符，请检查 tools/list');
  const cmd=key.slice('noteslide_'.length);
  const source=a.deck==='@active'?'@active':a.deck&&name(a.deck),out=a.output&&name(a.output);
  if(Object.hasOwn(queries,cmd)||cmd==='apply_operations'){
    const apply=cmd==='apply_operations';
    return run([apply?'apply':cmd,source||'@active',apply?'--ops':'--params','-',...(out?['-o',out]:[])],a);
  }
  if(cmd==='get_slot_budget'||cmd==='preview_fit')return run([cmd==='preview_fit'?'preview-fit':'slot-budget',...(source?[source]:[]),'--params','-'],a);
  if(cmd==='get_human_feedback')return run(['human-feedback',source||'@active']);
  if(cmd==='scan_assets')return run(['scan-assets',name(a.directory),...(a.recursive?['--recursive']:[]),...(a.contactSheet?['--contact-sheet',name(a.contactSheet)]:[]),...(a.json?['--json',name(a.json)]:[])]);
  if(cmd==='audit_public')return run(['audit-public',source]);
  if(cmd==='sanitize')return run(['sanitize',source,'-o',out]);
  if(cmd==='export_html')return run(['render',source,'--html-player',out]);
  const variant=a.variant?['--variant',a.variant]:[];
  const backup=[...variant,...(a.includeBackup?['--include-backup']:[])];
  const base=a.base?['--base',name(a.base)]:[];
  const grid=[...(a.cols?['--cols',String(a.cols)]:[]),...(a.thumbWidth?['--thumb-width',String(a.thumbWidth)]:[])];
  const flags=[...(a.sandbox?['--sandbox']:[]),...(a.allowDataChange?['--allow-data-change']:[]),...(a.dryRun?['--dry-run']:[]),...(a.expectedRevision?['--expected-revision',a.expectedRevision]:[])];
  switch(cmd){
    case 'export_markdown':return run(['export-md',source,'-o',out,...variant,...(a.assetsDir?['--assets-dir',name(a.assetsDir)]:[])]);
    case 'fix_layout':return run(['fix',source,'--layout-only',...flags,'-o',out||source]);
    case 'get_schema':return {schema,markdown:'UTF-8 .md: --- slide break, layout/title/notes/backup fields, ### card {tinted} {step=1}, ![](fig.png){trim}, $math$, pipe tables, > label | conclusion.',layouts:schema.$defs.slide.properties.layout.enum,svg:'Self-contained SVG with viewBox, CSS @keyframes. No scripts, external resources or events. data-print-frame="true" shows a static layer; "false" hides a moving layer in exports.'};
    case 'create_deck':{
      if([a.input,a.source,a.markdown].filter(Boolean).length!==1)throw Error('请指定 input、markdown 或 source 其中一项');
      return run(['build',a.source?name(a.source):'-','-o',out,...base,...flags,...(a.markdown?['--format','md']:[]),
        ...(a.template?['--template',name(a.template)]:[]),...(a.contactSheet?['--contact-sheet',name(a.contactSheet)]:[]),...grid],a.input||a.markdown);
    }
    case 'render_contact_sheet':
      return run(['render',source,'--contact-sheet',out,...variant,...grid,...(a.slides?['--slides',a.slides.join(',')]:[])]);
    case 'patch_slide':{
      const args=['patch',source,'-o',out||source,...base,...flags];
      if(a.slideId)args.push('--slide-id',a.slideId);
      if(a.cardId)args.push('--card-id',a.cardId);
      if(a.slide)args.push('--slide',String(a.slide));
      if(a.card)args.push('--card',String(a.card));
      if(a.markdown)args.push('--file','-','--format','md');
      if(a.file)args.push('--file',name(a.file));
      if(a.appendFile)args.push('--append-file',name(a.appendFile));
      if(a.replaceImage)args.push('--replace-image',name(a.replaceImage));
      if(a.autoTrim)args.push('--auto-trim');
      if(Object.hasOwn(a,'setNotes'))args.push('--set-notes',a.setNotes);
      return run(args,a.markdown);
    }
    case 'open_gui':return run(['inspect',source,'--open']);
    case 'inspect_deck':return run(['inspect',source]);
    case 'check_layout':return run(['check',source,...variant,...(a.profile?['--profile',a.profile]:[]),...(a.before?['--before',name(a.before)]:[])]);
    case 'render_slides':return run(['render',source,'--png-dir',name(a.directory),'--scale',String(a.scale||2),...backup,...(a.slides?['--slides',a.slides.join(',')]:[])]);
    case 'export_pptx':return run(['render',source,'--pptx',out,...backup,...(a.slides?['--slides',a.slides.join(',')]:[])]);
    case 'import_pptx':return run(['import-pptx',name(a.source),'-o',out,'--mode',a.mode||'bento',...(a.autoTrim?['--auto-trim']:[])]);
    case 'extract_template':return run(['extract-template',name(a.source),'-o',out]);
    case 'export_pdf':return run(['render',source,a.handout?'--handout':'--pdf',out,...backup]);
    default:return run(['edit',source,'-o',out||source,...base,...flags],{...a,action:({replace_image:'image',upsert_slide:'upsert',delete_slides:'delete',reorder_slides:'reorder'})[cmd]||cmd});
  }
}
function respond(id,reply){
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...reply})+'\n');
}
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
// Windows Electron exposes a dummy process.stdin in the browser process.
const input=native?fs.createReadStream('',{fd:0,autoClose:false}):process.stdin;
for await(const line of createInterface({input,crlfDelay:Infinity})){
  let msg;
  try{msg=JSON.parse(line)}catch{respond(null,{error:{code:-32700,message:'Parse error'}});continue}
  if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string'){respond(null,{error:{code:-32600,message:'Invalid request'}});continue}
  const {id,method,params}=msg;
  if(id===undefined)continue;
  switch(method){
    case 'initialize':respond(id,{result:{protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'noteslide-mcp',version:'5.1.0'}}});break;
    case 'ping':respond(id,{result:{}});break;
    case 'tools/list':respond(id,{result:{tools:tools.filter(t=>!/^noteslide_(?:update_text|set_cell|update_table|add_annotation|set_layout|move_card|change_theme|replace_image)$/.test(t.name))}});break;
    case 'tools/call':
      try{
        const value=await invoke(params);
        const {png,...info}=value;
        respond(id,{result:{content:[{type:'text',text:JSON.stringify(info)},...(png?[{type:'image',mimeType:'image/png',data:png}]:[])],structuredContent:info}});
      }catch(error){respond(id,{result:{isError:true,structuredContent:error.data||{ok:false,error:error.message},content:[{type:'text',text:error.message}]}})}
      break;
    default:respond(id,{error:{code:-32601,message:'Method not found'}});
  }
}
worker?.cp.stdin.end();
await new Promise(resolve=>process.stdout.write('',resolve));
