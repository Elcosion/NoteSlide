#!/usr/bin/env node
// One JSON-RPC message per line. Serialize writes so edits observe the last
// completed revision. Each tool runs a fresh sandboxed Chromium renderer.
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
const cli=fileURLToPath(new URL('../../bin/noteslide-cli.mjs',import.meta.url));
const schema=JSON.parse(fs.readFileSync(new URL('../schema/ai-deck.schema.json',import.meta.url),'utf8'));
const file={type:'string',minLength:1},index={type:'integer',minimum:1},indices={type:'array',items:index,minItems:1,uniqueItems:true};
const bool={type:'boolean'},obj={type:'object'},common={deck:file,output:file};
const definitions=[
 ['get_schema','获取 13 种版式、三套母版、过场、文献及表格高亮 Schema 与 SVG 静帧约定',{},[]],
 ['create_deck','按 theme.surfacePreset 或 .nstpl 建稿，支持 transition、citation、tinted、verticalAlign 与 highlightRows。base 为图片基准目录。',{input:obj,output:file,template:file,base:file},['input','output']],
 ['inspect_deck','读取文稿或模板结构、公式和备注',{deck:file},['deck']],
 ['upsert_slide','按 1 起始页号替换，支持 citation 及卡片 tinted、verticalAlign、highlightRows。省略 index 追加，省略 output 原地修改。',{...common,index,slide:obj,base:file},['deck','slide']],
 ['delete_slides','删除指定页号，至少保留一页。省略 output 原地修改。',{...common,indices},['deck','indices']],
 ['reorder_slides','用全部页号的排列重排，省略 output 原地修改。',{...common,indices},['deck','indices']],
 ['replace_image','替换第 index 页第 cardIndex 卡首图。image 为含 image 路径或 svg 的对象，支持 autoTrim 和 annotations。',{...common,index,cardIndex:index,image:obj,base:file},['deck','index','cardIndex','image']],
 ['check_layout','检查溢出、字号下限、缺图与小图',{deck:file},['deck']],
 ['render_slides','高清 PNG，页码从 1 开始。指定页码时包含所选备用页。',{deck:file,directory:file,slides:indices,scale:{type:'integer',enum:[2,3]},includeBackup:bool},['deck','directory']],
 ['export_pdf','导出矢量正文或 A4 备注讲义',{...common,handout:bool,includeBackup:bool},['deck','output']],
 ['open_gui','在桌面打开指定工程，供人工编辑',{deck:file},['deck']]
];
const tools=definitions.map(([key,description,properties,required])=>({name:'noteslide_'+key,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
function valid(v,t){
  if(t.enum)return t.enum.includes(v);
  if(t.type==='integer')return Number.isSafeInteger(v)&&v>=1;
  if(t.type==='array')return Array.isArray(v)&&v.length>0&&new Set(v).size===v.length&&v.every(x=>valid(x,index));
  return typeof v===t.type&&v!==null&&!Array.isArray(v)&&(t.type!=='string'||v.trim().length>0);
}
function run(args,input){
  return new Promise((resolve,reject)=>{
    const cp=spawn(process.execPath,[cli,...args],{windowsHide:true,stdio:['pipe','pipe','inherit']});
    cp.stdin.on('error',()=>{});
    cp.stdin.end(input?JSON.stringify(input):'');
    let output='';
    cp.stdout.setEncoding('utf8');cp.stdout.on('data',s=>{output+=s});
    cp.on('error',reject);
    cp.on('close',code=>{
      try{
        const result=JSON.parse(output);
        if(code||result.error)throw Error(result.error||'CLI exit '+code);
        resolve(result);
      }catch(e){reject(e)}
    });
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
  const source=a.deck&&name(a.deck),out=a.output&&name(a.output);
  const backup=a.includeBackup?['--include-backup']:[];
  const base=a.base?['--base',name(a.base)]:[];
  switch(cmd){
    case 'get_schema':return {schema,layouts:schema.$defs.slide.properties.layout.enum,svg:'Self-contained SVG with viewBox, CSS @keyframes. No scripts, external resources or events. data-print-frame="true" shows a static layer; "false" hides a moving layer in exports.'};
    case 'create_deck':return run(['build','-','-o',out,...base,...(a.template?['--template',name(a.template)]:[])],a.input);
    case 'open_gui':return run(['inspect',source,'--open']);
    case 'inspect_deck':return run(['inspect',source]);
    case 'check_layout':return run(['check',source]);
    case 'render_slides':return run(['render',source,'--png-dir',name(a.directory),'--scale',String(a.scale||2),...backup,...(a.slides?['--slides',a.slides.join(',')]:[])]);
    case 'export_pdf':return run(['render',source,a.handout?'--handout':'--pdf',out,...backup]);
    default:return run(['edit',source,'-o',out||source,...base],{...a,action:cmd==='replace_image'?'image':cmd.split('_')[0]});
  }
}
function respond(id,reply){
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...reply})+'\n');
}
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  let msg;
  try{msg=JSON.parse(line)}catch{respond(null,{error:{code:-32700,message:'Parse error'}});continue}
  if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string'){respond(null,{error:{code:-32600,message:'Invalid request'}});continue}
  const {id,method,params}=msg;
  if(id===undefined)continue;
  switch(method){
    case 'initialize':respond(id,{result:{protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'noteslide-mcp',version:'3.2.0'}}});break;
    case 'ping':respond(id,{result:{}});break;
    case 'tools/list':respond(id,{result:{tools}});break;
    case 'tools/call':
      try{
        const value=await invoke(params);
        respond(id,{result:{content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value}});
      }catch(error){respond(id,{result:{isError:true,content:[{type:'text',text:error.message}]}})}
      break;
    default:respond(id,{error:{code:-32601,message:'Method not found'}});
  }
}
