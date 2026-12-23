// Synthetic CLI and native MCP integration, including the worker's EOF path.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import zip from '../src/vendor/fflate.js';

const exe=path.resolve('release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const root=path.resolve('output/v4.0/coedit');
fs.mkdirSync(root,{recursive:true});
const dir=fs.mkdtempSync(root+'/run-'),file=name=>path.join(dir,name);
const env={...process.env,TEMP:dir,TMP:dir,APPDATA:dir,LOCALAPPDATA:dir,USERPROFILE:dir};
const deck=file('deck.noteslide'),bytes=()=>fs.readFileSync(deck);
function cli(...args){
  const r=spawnSync(exe,['--cli',...args],{encoding:'utf8',timeout:90000,windowsHide:true,env});
  assert.equal(r.status,0,r.stdout||r.stderr);
  return JSON.parse(r.stdout);
}
const init=cli('build','ai/examples/decay.md','-o',deck);
assert.equal(init.slideCount,6);
const base=bytes();
const server=spawn(exe,['--mcp'],{env,stdio:['pipe','pipe','inherit'],windowsHide:true});
const closed=once(server,'exit');
const lines=createInterface({input:server.stdout})[Symbol.asyncIterator]();
let seq=0;
async function call(name,args={},code=''){
  const msg={jsonrpc:'2.0',method:'tools/call',id:++seq,params:{name:'noteslide_'+name,arguments:{deck,...args}}};
  server.stdin.write(JSON.stringify(msg)+'\n');
  let line;
  do{line=await lines.next();assert(!line.done,'Unexpected MCP EOF')}while(!line.value.trim());
  const {result,id}=JSON.parse(line.value);
  assert.equal(id,seq);
  const value=result.structuredContent;
  if(code)assert.equal(value.code,code,JSON.stringify(value).slice(0,400));
  else assert(!result.isError,name+': '+JSON.stringify(value).slice(0,400));
  return value;
}
async function time(fn){
  const start=performance.now();const x=await fn();assert(x.ok);
  return Math.round(performance.now()-start);
}
try{
  const {slides,deckRevision}=await call('inspect_deck');
  assert.equal(deckRevision,init.deckRevision);
  const page=slides[2],slideId=page.slideId,cardId=page.cards[0].cardId,elementId=page.cards[0].blocks[1].elementId;
  assert(slideId&&cardId&&elementId);
  const tab={slideId:slides[3].slideId,cardId:slides[3].cards[0].cardId};
  const change={slideId,cardId,elementId,text:'新内容 $x^2$',expectedRevision:deckRevision};
  const preview=await call('update_text',{...change,dryRun:true});
  assert(preview.changes.some(c=>c.cardId===cardId));
  assert(fs.statSync(preview.outputs.previews[0]).size>5000);
  assert.deepEqual(bytes(),base);
  await call('snapshot',{name:'初稿'});
  const update=await call('update_text',change);
  assert.notEqual(update.deckRevision,deckRevision);
  const saved=bytes();
  await call('patch_slide',{slideId,setNotes:'should fail',expectedRevision:deckRevision},'CONFLICT_REVISION');
  assert.deepEqual(bytes(),saved);
  const current=await call('inspect_deck');
  assert.equal(current.deckRevision,update.deckRevision);
  assert(current.slides[2].cards[0].blocks[1].text.includes('新内容'));
  await call('set_cell',{...tab,row:2,col:2,value:'1.23'});
  assert.equal((await call('inspect_deck')).slides[3].cards[0].blocks[1].table[1][1],'1.23');
  await call('update_table',{...tab,table:[['time','rate'],['0','42']],highlightRows:[1],colAligns:['left','right']});
  await call('add_annotation',{slideId:slides[1].slideId,cardId:slides[1].cards[0].cardId,annotation:{type:'rect',x:.1,y:.1,w:.3,h:.4}});
  await call('set_layout',{slideId,weights:[1,2]});
  await call('move_card',{slideId,cardId,targetCardId:page.cards[1].cardId});
  await call('change_theme',{surfacePreset:'dark-keynote'});
  await call('patch_slide',{slideId,setNotes:'按 ID 改备注'});
  const after=await call('inspect_deck');
  assert.equal(after.surfacePreset,'dark-keynote');
  assert.equal(after.slides[2].notes,'按 ID 改备注');
  assert(after.slides[1].cards[0].blocks[1].annotations.length);
  const copy=file('copy.noteslide');
  fs.writeFileSync(copy,base);
  const diff=await call('diff',{other:copy});assert(diff.changes.length>=4);
  await call('restore',{name:'初稿'});assert.deepEqual(bytes(),base);
  const md=file('round trip.md');
  const exp=await call('export_markdown',{output:md});
  assert(exp.outputs.assets.length);
  const rebuilt=file('rebuilt.noteslide');
  cli('build',md,'-o',rebuilt);
  const rebuiltDoc=await call('inspect_deck',{deck:rebuilt});
  assert.deepEqual(rebuiltDoc.slides.map(s=>s.slideId),slides.map(s=>s.slideId));
  const fix=await call('fix_layout');
  assert(fix.beforeDiagnostics&&fix.diagnostics);
  assert.deepEqual((await call('inspect_deck')).slides[3].cards[0].blocks[1].table,slides[3].cards[0].blocks[1].table);
  const archive=zip.unzipSync(base),project=JSON.parse(zip.strFromU8(archive['project.json']));
  project.slides[2].cards[cardId].aiLock={locked:true};
  archive['project.json']=zip.strToU8(JSON.stringify(project));
  fs.writeFileSync(deck,zip.zipSync(archive));
  const locked=bytes();
  await call('update_text',{slideId,cardId,elementId,text:'locked'},'AI_LOCKED');
  await call('restore',{name:'初稿'},'AI_LOCKED');assert.deepEqual(locked,bytes());
  fs.writeFileSync(deck,base);
  console.log('MCP edits, rollback, preview, revision, locks, diff, Markdown, fix OK',dir);
  const cold=[],warm=[];
  await call('check_layout');
  for(let i=0;i<10;i++)warm.push(await time(()=>call('check_layout')));
  for(let i=0;i<10;i++)cold.push(await time(()=>cli('check',deck)));
  const mean=a=>a.reduce((s,t)=>s+t,0)/a.length;
  assert(mean(warm)<mean(cold));
  const stats={cold,warm,coldMean:mean(cold),warmMean:mean(warm),speedup:mean(cold)/mean(warm)};
  console.log(stats);fs.writeFileSync(root+'/times.json',JSON.stringify(stats));
}finally{
  server.stdin.end();
  const [code]=await closed;
  assert.equal(code,0);
}
