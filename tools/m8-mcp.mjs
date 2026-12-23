import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import zip from '../src/vendor/fflate.js';
const layers=process.argv.includes('--layers');
const surfaces=process.argv.includes('--surfaces');
const art=path.resolve('artifacts/v3.1'),work=path.resolve(layers?'output/v3.3/mcp':surfaces?'output/v3.2/mcp':'output/m8/mcp'),base=path.resolve('ai/examples');
fs.mkdirSync(work,{recursive:true});
const proc=spawn(process.execPath,['ai/mcp/server.mjs'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
const trace=[];
let n=0;
function send(method,params,request=true){
  const msg={jsonrpc:'2.0',...(request?{id:++n}:{}),method,params};
  trace.push({direction:'client',message:msg});
  proc.stdin.write(JSON.stringify(msg)+'\n');
}
async function rpc(method,params){
  send(method,params);
  const {value}=await lines.next(),reply=JSON.parse(value);
  trace.push({direction:'server',message:reply});
  assert.equal(reply.id,n);assert(!reply.error);
  if(reply.result.isError)throw Error(reply.result.content[0].text);
  return reply.result;
}
async function invoke(key,args){
  const result=await rpc('tools/call',{name:'noteslide_'+key,arguments:args});
  const x=result.structuredContent;
  console.log(key,x.slideCount??'',x.diagnostics?.length??'');
  assert.deepEqual(JSON.parse(result.content[0].text),x);
  return x;
}
function images(deck){
  const files=zip.unzipSync(fs.readFileSync(deck));
  return Object.entries(files).filter(([key])=>key.startsWith('assets/')).map(([key,data])=>[key,createHash('sha256').update(data).digest('hex')]).sort();
}
try{
  const hello=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'NoteSlide-acceptance',version:'1'}});
  assert.equal(hello.protocolVersion,'2025-06-18');
  send('notifications/initialized',{},false);
  const list=await rpc('tools/list',{});assert.equal(list.tools.length,28);
  const {layouts,schema}=await invoke('get_schema',{});assert.equal(layouts.length,13);
  if(layers){
    assert(schema.$defs.slide.properties.freeElements&&schema.$defs.card.properties.merges);
    const deck=path.join(work,'sample.noteslide'),source=path.join(work,'layers.pptx'),output=path.join(work,'layers.nstpl');
    const input=JSON.parse(fs.readFileSync(path.join(base,'layers.json')));
    assert.deepEqual((await invoke('create_deck',{input,base,output:deck})).diagnostics,[]);
    const view=await invoke('inspect_deck',{deck});
    assert.equal(view.slides[0].freeElements[0].table.merges.length,3);
    assert.equal((await invoke('export_pptx',{deck,output:source})).outputs.pptx,source);
    const page=Buffer.from(zip.unzipSync(fs.readFileSync(source))['ppt/slides/slide1.xml']).toString();
    for(const mark of ['<a:tbl>','gridSpan="2"','rowSpan="2"','<p:pic>','20 ms'])assert(page.includes(mark),mark);
    assert.equal((await invoke('extract_template',{source,output})).outputs.template,output);
    const template=await invoke('inspect_deck',{deck:output});
    assert.equal(template.slideCount,3);assert.equal(template.surfacePreset,'dark-keynote');
    fs.writeFileSync(path.join(work,'transcript.json'),JSON.stringify(trace,null,2));
  }else if(surfaces){
    assert(schema.properties.theme.properties.surfacePreset.enum.includes('dark-keynote'));
    assert(schema.$defs.slide.properties.citation&&schema.$defs.card.properties.highlightRows);
    const input=JSON.parse(fs.readFileSync(path.join(base,'spectrum.json')));
    const deck=path.join(work,'sample.noteslide');
    input.theme={surfacePreset:'dark-keynote'};
    const built=await invoke('create_deck',{input,base,output:deck});
    assert.equal(built.ok,true);assert.deepEqual(built.diagnostics,[]);
    const slide=structuredClone(input.slides[0]);
    slide.cards[0].highlightRows=[1,3];slide.cards[0].verticalAlign='middle';
    slide.citation='Synthetic data only';
    const edit=await invoke('upsert_slide',{deck,index:1,slide,base});
    assert.equal(edit.ok,true);
    const view=await invoke('inspect_deck',{deck});
    assert.equal(view.transition,'fade');assert.equal(view.surfacePreset,'dark-keynote');
    const first=view.slides[0],table=first.cards[0].blocks.find(b=>b.table);
    assert.equal(first.citation,slide.citation);
    assert.equal(first.cards[1].tinted,true);
    assert.deepEqual(table.highlightRows,[1,3]);assert.equal(table.verticalAlign,'middle');
    assert.deepEqual((await invoke('check_layout',{deck})).diagnostics,[]);
    fs.writeFileSync(path.join(work,'transcript.json'),JSON.stringify(trace,null,2));
  }else{
  const template=path.join(art,'ai_template.nstpl'),deck=path.join(work,'live.noteslide');
  const input=JSON.parse(fs.readFileSync(path.join(base,'demo_ai_deck.json')));
  const built=await invoke('create_deck',{input,template,base,output:deck});
  assert.equal(built.ok,true);assert.equal(built.slideCount,6);
  assert.deepEqual((await invoke('check_layout',{deck})).diagnostics,[]);
  const {outputs:{pngs}}=await invoke('render_slides',{deck,slides:[2],scale:2,directory:work});
  assert.equal(pngs.length,1);assert.equal(fs.readFileSync(pngs[0]).readUInt32BE(16),1920);
  const pdf=path.join(work,'full.pdf');
  await invoke('export_pdf',{deck,output:pdf,includeBackup:true});
  assert.equal(fs.readFileSync(pdf).subarray(0,4).toString(),'%PDF');
  const from=await invoke('inspect_deck',{deck}),before=images(deck);
  assert.equal(from.slides[1].cards[0].step,1);
  const slide={layout:'section-divider',title:'新增章节'};
  assert.equal((await invoke('upsert_slide',{deck,slide})).slideCount,7);
  await invoke('upsert_slide',{deck,index:7,slide:{...slide,title:'修订章节'}});
  await invoke('reorder_slides',{deck,indices:[7,1,2,3,4,5,6]});
  assert.equal((await invoke('inspect_deck',{deck})).slides[0].title,'修订章节');
  await invoke('delete_slides',{deck,indices:[1]});
  assert.deepEqual((await invoke('inspect_deck',{deck})).slides,from.slides);
  assert.deepEqual(images(deck),before);
  await invoke('replace_image',{deck,base,index:2,cardIndex:1,image:{image:'residual.svg',autoTrim:true,annotations:[{type:'arrow',x1:.2,y1:.2,x2:.4,y2:.6}]}});
  const after=(await invoke('inspect_deck',{deck})).slides;
  const b=after[1].cards[0].blocks.find(b=>b.image);
  assert(b.crop.left>0);assert.equal(b.annotations[0].type,'arrow');
  assert.deepEqual(after.slice(2),from.slides.slice(2));
  if(process.argv.includes('--open'))await invoke('open_gui',{deck:path.join(art,'ai_generated.noteslide')});
  fs.writeFileSync(path.join(art,'mcp_e2e_transcript.json'),JSON.stringify(trace,null,2)+'\n');
  }
}finally{proc.stdin.end()}
