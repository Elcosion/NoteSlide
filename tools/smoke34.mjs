// Synthetic CLI and stdio round trip, isolated from user projects.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zip from '../src/vendor/fflate.js';
const exe=path.resolve('release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const dir=path.resolve('output/v4.0/smoke');
fs.mkdirSync(dir,{recursive:true});
const file=x=>path.join(dir,x);
const deck=file('deck.noteslide');
const run=(args,input='',expect=0,binary=exe)=>{
  const p=spawnSync(binary,args,{input,encoding:'utf8',timeout:90000,windowsHide:true,maxBuffer:8*1024*1024});
  assert.equal(p.status,expect,p.error?.message||p.stderr||p.stdout);
  return p.stdout.trim();
};
const cli=(...args)=>JSON.parse(run(['--cli',...args]));
const open=()=>zip.unzipSync(fs.readFileSync(deck));
const read=()=>JSON.parse(zip.strFromU8(open()['project.json']));
const png=f=>{const b=fs.readFileSync(f);assert.equal(b.toString('ascii',1,4),'PNG');return b.readUInt32BE(16)};
const result=cli('build','ai/examples/decay.md','-o',deck,'--include-backup','--pdf',file('talk.pdf'),'--contact-sheet',file('contact.png'));
assert.equal(result.slideCount,6);assert.deepEqual(result.diagnostics,[]);assert.equal(result.backupSlideCount,1);
assert(png(file('contact.png'))>=1440);
assert.equal(fs.readFileSync(file('talk.pdf')).toString('ascii',0,4),'%PDF');
const apply=(...args)=>assert(cli('patch',deck,...args).ok);
apply('--append-file','ai/examples/layers.json');
const orig=read();
assert(orig.slides.at(-1).freeElements.length>=3);
const target=orig.slides[1];
target.bento.children[0].weights=[415,451];
const pic=Object.values(target.cards)[0].contentTree.children[0].block;
pic.imageCrop={left:.01,right:0,top:0,bottom:.05};
pic.annotations=[{type:'rect',id:'box',x:.1,y:.2,w:.22,h:.3,strokePt:2,color:'#007AFF'}];
const zipData=open();
zipData['project.json']=zip.strToU8(JSON.stringify(orig));
fs.writeFileSync(deck,zip.zipSync(zipData,{level:0}));
const before=fs.readFileSync(deck);
assert.match(run(['--cli','patch',deck,'--slide','99','--set-notes','invalid'],'',1),/页号/);
assert.deepEqual(fs.readFileSync(deck),before);
apply('--slide','3','--set-notes','备注 • 3');
orig.slides[2].notes='备注 • 3';
assert.deepEqual(read(),orig);
fs.writeFileSync(file('page.md'),'# 物理量与单位\n### 时间\n以秒计。');
apply('--slide','3','--file',file('page.md'));
let after=read();
assert.equal(after.slides[2].id,orig.slides[2].id);
assert(JSON.stringify(after.slides[2]).includes('物理量与单位'));
after.slides[2]=orig.slides[2];
assert.deepEqual(after,orig);
apply('--slide','2','--card','2','--replace-image','ai/examples/spectrum.svg','--auto-trim');
after=read();
assert.deepEqual(Object.values(after.slides[1].cards)[0],Object.values(target.cards)[0]);
assert.deepEqual(after.slides[1].bento,target.bento);
assert(Object.values(after.assets).some(a=>a.filename==='spectrum.svg'));
fs.writeFileSync(file('backup.md'),'backup: true\n# 备用页\n### 问答\n采样间隔为 2 秒。');
apply('--append-file',file('backup.md'));
assert.deepEqual(read().slides.slice(0,-1),after.slides);
assert.equal(read().slides.at(-1).isBackup,true);
const long=file('long.md');
fs.writeFileSync(long,'# 诊断\n### 字数\n'+'示例'.repeat(1700));
const bad=cli('build',long,'-o',file('long.noteslide'),'--contact-sheet',file('issues.png'),'--pdf',file('blocked.pdf'));
assert(!bad.ok&&bad.outputs.contactSheet&&!bad.outputs.pdf);
const issue=cli('check',file('long.noteslide')).diagnostics[0];
assert.equal(issue.code,'TEXT_OVERFLOW');assert.equal(issue.currentChars,3400);assert.equal(issue.cardIndex,1);
assert(issue.overflowLines>0&&issue.maxCharsEstimate<3400&&issue.recommendedAction==='trim_text_or_split_slide');
console.log('CLI OK: four patches, preservation, invalid-page rollback, overflow',issue.overflowLines);
const output=file('mcp.noteslide'),overview=file('mcp.png');
const calls=[
  ['initialize',{protocolVersion:'2025-06-18'}],['tools/list',{}],
  ['create_deck',{markdown:'# 初稿\n### 说明\n内容',output}],
  ['patch_slide',{deck:output,slide:1,markdown:'# 修改稿\n### 说明\n内容'}],
  ['patch_slide',{deck:output,slide:1,setNotes:'演示备注'}],
  ['render_contact_sheet',{deck:output,output:overview,cols:4,thumbWidth:300}],
  ['inspect_deck',{deck:output}],['check_layout',{deck:output}]
];
const request=calls.map(([name,args],i)=>JSON.stringify({id:i+1,jsonrpc:'2.0',...(i<2?{method:name,params:args}:{method:'tools/call',params:{name:'noteslide_'+name,arguments:args}})})).join('\n')+'\n';
const rows=run(['--mcp'],request).split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
assert.equal(rows.length,calls.length);
for(const [i,r] of rows.entries())assert(r.id===i+1&&r.result&&!r.result.isError,JSON.stringify(r).slice(0,320));
assert.equal(rows[1].result.tools.length,28);
assert.equal(rows[6].result.structuredContent.slides[0].notes,'演示备注');
assert.equal(rows[6].result.structuredContent.slides[0].title,'修改稿');
assert.equal(rows[7].result.structuredContent.ok,true);
assert(png(overview)>=1200);
const nodeRows=run(['ai/mcp/server.mjs'],request,0,process.execPath).split(/\r?\n/).map(line=>JSON.parse(line));
assert.equal(nodeRows.length,calls.length);
assert(nodeRows.every(r=>r.result&&!r.result.isError));
fs.writeFileSync(file('results.json'),JSON.stringify({result,issue,patches:true,unchanged:true,native:rows.length,node:nodeRows.length},null,2));
console.log('MCP OK: native + Node, 28 tools, build / patch / sheet / inspect / check');
