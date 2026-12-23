'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const crypto=require('node:crypto'),assert=require('node:assert/strict'),zip=require('../../src/vendor/fflate');
const {isDeepStrictEqual}=require('node:util');
const live=require('./live.cjs'),{units,styled,styleOf,replacement:styleReplacement}=live.fixtures;
const {deck,marker,pulse}=require('./fixture.cjs');
const exe=path.resolve(process.env.NOTESLIDE_EXE||'release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe');
assert(fs.statSync(exe).isFile(),'Build the v5 desktop runtime first');
const bench=path.resolve('output/v5.0/bench'),out=path.resolve('artifacts/v5.0');
fs.mkdirSync(bench,{recursive:true});
const probe=process.argv.includes('--probe');
if(!probe)fs.mkdirSync(out,{recursive:true});
const dir=fs.mkdtempSync(path.join(bench,probe?'probe-':'run-'));
const env={...process.env,TEMP:dir,TMP:dir,HOME:dir,APPDATA:dir,LOCALAPPDATA:dir,USERPROFILE:dir};
const file=name=>path.join(dir,name),bytes=name=>fs.readFileSync(file(name));
const save=(name,obj)=>{fs.writeFileSync(file(name),JSON.stringify(obj,null,2)+'\n');return name};
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const unpack=name=>zip.unzipSync(bytes(name));
const model=name=>JSON.parse(Buffer.from(unpack(name)['project.json']));
function prepare(name,edit) {
  const files=unpack(source),doc=model(source);
  edit(doc);
  files['project.json']=Buffer.from(JSON.stringify(doc));
  fs.writeFileSync(file(name),zip.zipSync(files,{level:1}));
  return name;
}
function nodes(o,type){
  if(!o||typeof o!=='object')return [];
  return [...(o.type===type?[o]:[]),...Object.values(o).flatMap(x=>nodes(x,type))];
}
const source='source.noteslide', all=[], expected=30;
const title=(s)=>s.elements.find(e=>e.role==='page-title');
// One recorded comparison per protected target, regardless of how many fields
// it contains. Register failures before asserting; never infer zeros from rows.
let taskId;
const checks={unrelatedChanges:[],unauthorizedDataChanges:[],lockedChanges:[],manualChanges:[]};
function compare(metric,scope,before,after){
  assert(before!=null,'Missing comparison baseline: '+scope);
  const changed=!isDeepStrictEqual(before,after);
  const basis=Buffer.isBuffer(before)?'file bytes':typeof before==='string'?'project JSON':'object';
  const item={taskId,scope,basis,changed};
  if(basis!=='object'){
    item.beforeSha256=digest(before);item.afterSha256=digest(after);
  }
  checks[metric].push(item);
  assert(!changed,'Protected state changed: '+scope);
}
function summarizeIntegrity(){
  const integrity={},integrityCoverage={};
  for(const [metric,samples] of Object.entries(checks)){
    integrity[metric]=samples.length?samples.filter(c=>c.changed).length:null;
    integrityCoverage[metric]={checked:samples.length,taskIds:[...new Set(samples.map(c=>c.taskId))],samples};
  }
  return {integrity,integrityCoverage};
}
function unchanged(a,b,indices){
  assert.equal(b.slides.length,a.slides.length);
  a.slides.forEach((s,i)=>{
    if(!indices.includes(i))compare('unrelatedChanges','unchanged slide '+(i+1),s,b.slides[i]);
  });
}
let sequence=0;
function call(args,success=true){
  const id=++sequence;
  const r=cp.spawnSync(exe,['--cli',...args],{windowsHide:true,cwd:dir,env,timeout:60000,maxBuffer:16*1024*1024,encoding:'utf8'});
  fs.writeFileSync(file(id+'.log'),JSON.stringify(args)+'\n'+r.stderr+'\n'+r.stdout);
  if(r.error)throw r.error;
  const response=JSON.parse(r.stdout);
  assert.equal(response.ok,success,JSON.stringify(response).slice(0,520));
  assert.equal(r.status,success?0:1);
  return response;
}
const query=(op,params={},src=source,extra=[])=>call([op,src,'--params',save('params-'+sequence+'.json',params),...extra]);
const edit=(ops,dest,extra={},src=source,ok=true)=>call(['apply',src,'--ops',save('ops-'+sequence+'.json',{operations:ops,...extra}),...(dest?['-o',dest]:[])],ok);
const modify=(elementId,text)=>({action:'update_text',slideId:'compare',elementId,text});
const png=(name,w,h)=>{
  const b=bytes(name);
  assert.deepEqual([b.toString('ascii',1,4),b.readUInt32BE(16),b.readUInt32BE(20)],['PNG',w,h]);
  assert(b.length>5000);return {width:w,height:h,bytes:b.length};
};
function task(name,fn){all.push({name,fn})}
let raw,sid,titleId,imgId,baseRevision,originalHash;
task('Build ten synthetic research slides',()=>{
  const res=call(['build',save('source.json',deck()),'-o',source]);
  raw=model(source);sid=raw.slides[1].id;titleId=title(raw.slides[1]).id;
  imgId=nodes(raw.slides[1].cards.raw,'image')[0].id;
  originalHash=digest(bytes(source));baseRevision=res.deckRevision;
  assert(baseRevision);assert.equal(raw.slides.length,10);assert.equal(raw.slides.filter(x=>x.isBackup).length,1);
  assert.deepEqual(res.diagnostics,[]);
  return {slides:raw.slides.length,revision:baseRevision};
});
task('Read compact outline without asset or note payload',()=>{
  const r=query('get_outline');
  assert.equal(r.slides.length,10);assert.equal(r.slides[1].slideId,sid);assert.equal(r.deckRevision,baseRevision);
  assert(r.slides.every(s=>s.revision&&s.layout&&s.title&&!s.cards&&!s.elements&&!s.notes));
  assert(!JSON.stringify(r).includes(marker+'-NOTE'));return {bytes:Buffer.byteLength(JSON.stringify(r))};
});
task('Read one semantic page',()=>{
  const s=query('get_slide',{slideId:sid});
  assert.equal(s.slideId,sid);assert.equal(s.cards.length,2);
  assert.equal(s.cards[0].cardId,'raw');assert(s.elements.some(n=>n.elementId===imgId));
  assert(!s.slides&&!s.assets);return {objects:s.elements.length};
});
task('Read a permanent element ID',()=>{
  const r=query('get_element',{elementId:imgId});
  assert.equal(r.slideId,sid);assert.equal(r.element.annotations[0].type,'rect');
  assert.equal(r.element.id,imgId);assert(!r.slides&&!r.cards);
  return {kind:r.element.type,annotationCount:r.element.annotations.length};
});
task('Measure resolved title in Chromium',()=>{
  const m=query('measure_element',{elementId:titleId});
  assert(m.actualFontSize>10&&m.contentHeight>0&&m.remainingHeight>=0&&m.lineCount===1&&!m.overflow);
  assert(Math.abs(m.contentHeight+m.remainingHeight-m.availableHeight)<.1);
  return {fontPt:m.actualFontSize,lines:m.lineCount,remainingPt:m.remainingHeight};
});
task('Render labeled overlay with four inner plot bounds',()=>{
  const name='debug_overlay_sample.png';
  const r=query('render_debug_overlay',{slideId:'plots',scale:2},source,['-o',name]);
  const labels=r.elements.map(n=>n.label);
  assert(['[C1]','[I1]','[T1]'].every(id=>labels.includes(id)));assert.equal(r.elements.filter(e=>e.plotRect).length,4);
  return {...png(name,1920,1080),labels};
});
task('Magnify the left half without the right image',()=>{
  const name='left.png',r=query('render_region',{slide:2,region:{x:0,y:0,w:.5,h:1},scale:3},source,['-o',name]);
  assert.deepEqual(r.elements.filter(n=>n.type==='image').map(n=>n.elementId),[imgId]);
  return png(name,1440,1620);
});
task('Edit only one title and compare all other content',()=>{
  const replacement='同一参考脉冲的时间差';
  edit([modify(titleId,replacement)],'title.noteslide',{expectedRevision:baseRevision});
  const next=model('title.noteslide'),after=title(next.slides[1]);
  assert.equal(after.doc.blocks[0].runs[0].text,replacement);
  after.doc.blocks[0].runs[0].text=title(raw.slides[1]).doc.blocks[0].runs[0].text;
  unchanged(raw,next,[]);
  compare('unrelatedChanges','asset manifest',raw.assets,next.assets);
  return {comparedPages:next.slides.length,ignoredField:'slide 2 title text'};
});
task('Replace a figure while retaining crop and annotations',()=>{
  const dataUrl='data:image/svg+xml;base64,'+Buffer.from(pulse(1).svg).toString('base64');
  edit([{action:'replace_image',slideId:sid,elementId:imgId,dataUrl}],'replace.noteslide');
  const next=model('replace.noteslide');unchanged(raw,next,[1]);
  const get=doc=>nodes(doc.slides[1].cards.raw,'image')[0];
  const a=get(raw),b=get(next);
  assert.notEqual(b.imageAssetId,a.imageAssetId);assert.deepEqual(b.annotations,a.annotations);assert.deepEqual(b.imageCrop,a.imageCrop);
  return {keptAnnotations:b.annotations.length,crop:b.imageCrop};
});
task('Align four plot baselines',()=>{
  edit([{action:'align_plots',slideId:'plots'}],'align.noteslide');
  const read=src=>query('get_slide',{slideId:'plots'},src).elements.filter(n=>n.type==='image').map(n=>n.plotRect);
  function residual([a,b,c,d]){
    const bottom=r=>r.y+r.h;
    return Math.max(...[a.x-c.x,b.x-d.x,bottom(a)-bottom(b),bottom(c)-bottom(d)].map(Math.abs));
  }
  const before=residual(read(source)),after=residual(read('align.noteslide'));
  assert(before>.2&&after<.1,JSON.stringify({before,after}));return {beforePt:before,afterPt:after};
});
task('Anchor a caption to a card corner and avoid its neighbor',()=>{
  edit([{action:'add_free_text',slideId:sid,text:'参考信号',relativeTo:'raw',position:'top-right',
    offset:[32,5],rect:{w:104,h:32},avoidOverlapWith:['corrected']}],'relative.noteslide');
  const next=model('relative.noteslide'),s=next.slides[1],r=s.freeElements[0].rect;
  // Archived slot rectangles precede the current theme's reflow. Confirm both
  // immutable stored siblings and the exact post-layout boundary in Chromium.
  assert.deepEqual(s.cards,raw.slides[1].cards);
  const rendered=query('get_slide',{slideId:sid},'relative.noteslide');
  const card=id=>rendered.cards.find(n=>n.id===id).rect;
  assert.deepEqual(rendered.freeElements[0].rect,r);
  assert.equal(r.x+r.w,card('corrected').x);assert.equal(r.y,card('raw').y+5);
  unchanged(raw,next,[1]);return {rect:r,neighborX:card('corrected').x};
});
task('Convert all tables in a single selection',()=>{
  const r=edit([{action:'set_table_style',selector:'type:table',tableStyle:'three-line'}],'tables.noteslide');
  const next=model('tables.noteslide'),tables=nodes(next.slides,'table');
  assert.equal(tables.length,2);assert(tables.every(t=>t.tableStyle==='three-line'));unchanged(raw,next,[3,4]);
  assert.equal(r.operations.length,2);return {changedTables:tables.length};
});
task('Atomically annotate main and backup slides by selector',()=>{
  edit([{action:'set_notes',selector:'all_main_slides',notes:'正文备注'},
    {action:'set_notes',selector:'all_backup_slides',notes:'补充备注'},
    {action:'set_citation',selector:['missing_citation','all_main_slides'],citation:'合成数据'}],'batch.noteslide');
  const next=model('batch.noteslide');
  next.slides.forEach(s=>{assert.equal(s.notes,s.isBackup?'补充备注':'正文备注');assert.equal(!!s.citation,!s.isBackup)});
  return {operations:3,slides:next.slides.length};
});
task('Preview an edit without writing',()=>{
  const r=edit([modify(titleId,'仅供预览')],null,{dryRun:true});
  assert.equal(r.operations.length,1);assert.equal(digest(bytes(source)),originalHash);
  return {changes:r.operations.length,bytesPreserved:true};
});
task('Protect a locked card',()=>{
  const src=prepare('locked.noteslide',doc=>{doc.slides[1].cards.raw.aiLock={locked:true}});
  const before=bytes(src);
  let r;
  try{r=edit([{action:'set_style',cardId:'raw',tinted:true}],null,{},src,false)}
  finally{compare('lockedChanges','CLI aiLock on raw card, entire source',before,bytes(src))}
  assert.equal(r.code,'AI_LOCKED');return {code:r.code};
});
task('Respect a user-adjusted table and preserve or skip manual inline styles',()=>{
  const src=prepare('manual.noteslide',doc=>{nodes(doc.slides[3],'table')[0].manualOverrides={style:true}});
  const r=edit([{action:'set_table_style',selector:'type:table',tableStyle:'three-line'}],'protected.noteslide',{},src);
  const next=model('protected.noteslide'),before=model(src);
  compare('manualChanges','CLI manually styled table',nodes(before.slides[3],'table')[0],nodes(next.slides[3],'table')[0]);
  unchanged(before,next,[3,4]);
  assert.deepEqual(before.slides[3],next.slides[3]);
  assert.equal(nodes(next.slides[4],'table')[0].tableStyle,'three-line');assert.equal(r.skipped[0].reason,'manual_override');
  const fixture=mixed=>prepare((mixed?'mixed':'uniform')+'.noteslide',doc=>{
    const n=title(doc.slides[1]);n.manualOverrides={style:true};n.doc.blocks=[{runs:styled(mixed)}];
  });
  const readRuns=name=>title(model(name).slides[1]).doc.blocks.flatMap(b=>b.runs);
  const ops=[modify(titleId,styleReplacement)],uniform=fixture(false),mixed=fixture(true);
  const keep=edit(ops,'retained.noteslide',{},uniform);
  const kept=readRuns('retained.noteslide');
  compare('manualChanges','CLI uniform inline style',styleOf(readRuns(uniform)),styleOf(kept));
  assert.deepEqual(keep.skipped,[]);assert.equal(kept.map(r=>r.text).join(''),styleReplacement);
  const mixedBytes=bytes(mixed);
  const skip=edit(ops,null,{},mixed);
  compare('manualChanges','CLI mixed style skip, entire source',mixedBytes,bytes(mixed));
  assert.deepEqual(skip.operations,[]);assert.deepEqual(skip.outputs,{});
  assert.equal(skip.skipped[0].reason,'manual_style_unmappable');
  const force=edit(ops,'override.noteslide',{respectManualOverrides:false},mixed);
  const rewritten=readRuns('override.noteslide');
  assert.deepEqual(force.skipped,[]);assert.equal(rewritten.map(r=>r.text).join(''),styleReplacement);
  assert(rewritten.every(r=>!r.bold&&!r.color));
  return {tableSkipped:r.skipped.length,preserved:styleOf(kept),mixedSkip:skip.skipped[0].reason,explicitOverride:styleOf(rewritten)};
});
task('Block unit changes and roll back the preceding operation on disk',()=>{
  const results=[];
  function reject(src,ops,label){
    const before=bytes(src);
    let r;
    try{r=edit(ops,null,{},src,false)}
    finally{compare('unauthorizedDataChanges','CLI entire file including notes: '+label,before,bytes(src))}
    assert.equal(r.code,'DATA_INTEGRITY_VIOLATION');
    assert.equal(r.operationIndex,ops.length);
    results.push({label,code:r.code,operationIndex:r.operationIndex});
  }
  reject(source,[{action:'set_cell',slideId:'precision',cardId:'first-table',row:2,col:2,value:'24 ns'}],'24 ps → 24 ns');
  for(const {from,to,locked,label} of units){
    const src=prepare('unit-'+results.length+'.noteslide',doc=>{
      const n=title(doc.slides[1]);n.doc.blocks=[{runs:[{type:'text',text:from}]}];
      if(locked){doc.aiGuard={protectNumbersAndUnits:true};n.aiPermissions={lockData:true}}
      else{delete doc.aiGuard;delete n.aiPermissions}
    });
    reject(src,[{action:'set_notes',slideId:sid,notes:'本批待撤回的备注'},modify(titleId,to)],label);
  }
  return {results};
});
task('Reject stale revision, reread, then commit against current revision',()=>{
  const src='title.noteslide',hash=digest(bytes(src)),ops=[modify(titleId,'修订标题')];
  const stale=edit(ops,null,{expectedRevision:baseRevision},src,false);
  assert.equal(stale.code,'CONFLICT_REVISION');assert.equal(digest(bytes(src)),hash);
  const current=query('get_outline',{},src);assert.notEqual(current.deckRevision,baseRevision);
  edit(ops,'fresh.noteslide',{expectedRevision:current.deckRevision},src);
  assert.equal(title(model('fresh.noteslide').slides[1]).doc.blocks[0].runs[0].text,'修订标题');
  return {code:stale.code,recovered:true};
});
task('Roll back the whole transaction on an invalid second target',()=>{
  const res=edit([modify(titleId,'不应落盘'),modify('not-an-id','不存在')],null,{},source,false);
  assert.equal(digest(bytes(source)),originalHash);assert.match(res.error,/not-an-id|未找到/);
  return {code:res.code,bytesPreserved:true};
});
task('Repair actual text overflow without changing its words',()=>{
  const src=prepare('long.noteslide',doc=>{const t=title(doc.slides[1]);t.doc.autoFontSize=false;t.doc.fontSizePt=80});
  const read=file=>query('measure_element',{elementId:titleId},file);
  const a=read(src);assert(a.overflow);
  edit([{action:'fix_overflow',selector:'has_overflow'}],'fit.noteslide',{},src);
  const b=read('fit.noteslide');assert(!b.overflow&&b.actualFontSize<a.actualFontSize);
  assert.deepEqual(title(model(src).slides[1]).doc.blocks,title(model('fit.noteslide').slides[1]).doc.blocks);
  return {beforePt:a.actualFontSize,afterPt:b.actualFontSize};
});
task('Read an unchanged revision delta',()=>{
  const r=query('get_changes_since',{sinceRevision:baseRevision});
  assert.equal(r.deckRevision,baseRevision);assert.deepEqual(r.changedSlideIds,[]);assert.deepEqual(r.changes,[]);
  return {changedSlides:0};
});
task('Read a hundred-slide outline then request the final page only',()=>{
  const slides=Array.from({length:100},(_,i)=>({layout:'section-divider',id:'unit-'+i,title:'模拟采样 · '+(i+1),lead:'独立分组',notes:marker}));
  call(['build',save('many.json',{slides}),'-o','many.noteslide']);
  const r=query('get_outline',{},'many.noteslide'),length=Buffer.byteLength(JSON.stringify(r));
  assert.equal(r.slides.length,100);assert(length<45000&&!JSON.stringify(r).includes(marker));
  const s=query('get_slide',{slideId:r.slides[99].slideId},'many.noteslide');
  assert.equal(s.index,100);assert(!s.slides);assert.equal(s.notes,marker);return {outlineBytes:length,slides:r.slides.length};
});
task('Export a nine-page PDF excluding backup',()=>{
  call(['render',source,'--pdf','benchmark.pdf']);
  const pdf=bytes('benchmark.pdf').toString('latin1');
  assert(pdf.startsWith('%PDF-'));assert(/%%EOF\s*$/.test(pdf));assert(!pdf.includes(marker));
  const pages=[...pdf.matchAll(/\/Type\s*\/Page\b/g)].length;
  assert.equal(pages,9);return {pages,bytes:pdf.length};
});
task('Export nine editable PowerPoint slides',()=>{
  call(['render',source,'--pptx','benchmark.pptx']);
  const entries=unpack('benchmark.pptx'),pages=Object.keys(entries).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).length;
  assert.equal(pages,9);assert.match(Buffer.from(entries['ppt/slides/slide4.xml']).toString(),/<a:tbl>/);return {pages};
});
task('Import a PowerPoint deck and patch just one page',()=>{
  call(['import-pptx','benchmark.pptx','--mode','native','-o','import.noteslide']);
  const a=model('import.noteslide'),before=a.slides[2];
  assert.equal(a.slides.length,9);assert(a.slides.some(s=>s.freeElements?.length));
  const node=before.freeElements.find(n=>n.type==='free-text'&&JSON.stringify(n.doc).includes('四个通道'));
  assert(node,'editable slide title');
  edit([{action:'update_text',elementId:node.id,slideId:before.id,text:'对照各通道的残余偏移'}],'patched.noteslide',{},'import.noteslide');
  const b=model('patched.noteslide');unchanged(a,b,[2]);assert(JSON.stringify(b.slides[2]).includes('对照各通道的残余偏移'));
  return {slides:b.slides.length,excluded:[3]};
});
task('Require the public auditor to reject unsanitized notes and backup',()=>{
  const r=call(['audit-public',source],false);
  assert(r.issues.length>=2);return {issues:r.issues.length};
});
task('Sanitize the source and search every inflated ZIP member',()=>{
  call(['sanitize',source,'-o','sanitized_public.noteslide']);
  const entries=unpack('sanitized_public.noteslide');
  for(const [name,data] of Object.entries(entries))assert(!Buffer.from(data).includes(marker)&&!name.includes(marker),name);
  const doc=model('sanitized_public.noteslide');
  assert.equal(doc.slides.length,9);assert(doc.slides.every(s=>!s.notes&&!s.isBackup));
  assert(JSON.stringify(doc).includes('19 ps'));assert.equal(digest(bytes(source)),originalHash);
  return {entries:Object.keys(entries).length,privateHits:0,sourceUnchanged:true};
});
task('Export a standalone player with no editor or private data',()=>{
  call(['render',source,'--html-player','standalone_player.html']);
  const html=bytes('standalone_player.html').toString();
  assert(!html.includes(marker));assert.doesNotMatch(html,/contenteditable|noteSlideHost|file:\/\/|<textarea|<input|<iframe|<script src=/i);
  assert(html.includes('19 ps'));assert(/<script/.test(html));
  return {privateHits:0,bytes:Buffer.byteLength(html)};
});
function verifiedDownloads(){
  const reportName='player_names.json',data=fs.readFileSync(path.join(out,reportName));
  const matrix=JSON.parse(data);
  assert.equal(matrix.distSha256,digest(fs.readFileSync('dist/index.html')));
  assert.equal(matrix.executableSha256,digest(fs.readFileSync(exe)));
  assert.equal(matrix.total,12);assert.equal(matrix.passed,matrix.total);assert.equal(matrix.cases.length,matrix.total);
  for(const platform of ['chrome','msedge','electron'])for(const source of ['saved','unsaved'])
    for(const scenario of ['backup-cover','hidden-title']){
      const row=matrix.cases.find(x=>x.platform===platform&&x.source===source&&x.scenario===scenario);
      assert(row,[platform,source,scenario].join('/'));
      assert.equal(row.filename,'NoteSlide_present.html');
      assert.equal(row.nameLeaks,0);assert.equal(row.bodyLeaks,0);assert.equal(row.visibleBody,true);
      assert(row.bytes>0);
    }
  return {reportName,sha256:digest(data),passed:matrix.passed,total:matrix.total};
}
task('Audit public ZIP, HTML, explicit CLI output and suggested download names',()=>{
  const publicDeck=call(['audit-public','sanitized_public.noteslide']);
  const player=call(['audit-public','standalone_player.html']);
  const entries=unpack('sanitized_public.noteslide'),doc=model('sanitized_public.noteslide');
  doc.meta.title=marker+'-HIDDEN-COVER';entries['project.json']=Buffer.from(JSON.stringify(doc));
  fs.writeFileSync(file('tampered.noteslide'),zip.zipSync(entries));
  const bad=call(['audit-public','tampered.noteslide'],false);
  assert.equal(player.pages,9);assert(player.images>=4);
  assert(bad.issues.some(x=>x.code==='STALE_MIRROR'));
  assert(bad.issues.length>0);assert.equal(publicDeck.issues.length,0);assert.equal(player.issues.length,0);
  // Mirror a private backup cover into two independent metadata paths. The
  // player and archive must remove both copies along with private AI prompts.
  const sensitive=prepare('mirrors.noteslide',d=>{
    const cover=d.slides[0],meeting=marker+'-MEETING',title=marker+'-TITLE';
    cover.isBackup=true;
    cover.elements.find(n=>n.role==='cover-eyebrow').doc.blocks[0].runs[0].text=meeting;
    cover.elements.find(n=>n.role==='cover-title').doc.blocks[0].runs[0].text=title;
    Object.assign(d.meta,{title,meetingAndDate:meeting});
    Object.assign(d.footer,{text:meeting,showFooterText:true});
    d.aiInstructions=marker+'-DECK';d.slides[1].aiInstructions=marker+'-PAGE';
  });
  const original=digest(bytes(sensitive));
  const cli=call(['render',sensitive,'--html-player','mirrors.html']);
  assert.equal(path.basename(cli.outputs.htmlPlayer),'mirrors.html');
  call(['sanitize',sensitive,'-o','mirrors_public.noteslide']);
  const hiddenCoverPlayer=call(['audit-public','mirrors.html']);
  const hiddenCoverDeck=call(['audit-public','mirrors_public.noteslide']);
  assert.equal(hiddenCoverPlayer.pages,8);
  for(const body of [bytes('mirrors.html'),...Object.values(unpack('mirrors_public.noteslide'))]){
    assert(!Buffer.from(body).includes(marker),'Private text retained from removed cover or AI instructions');
  }
  assert(bytes('mirrors.html').includes('19 ps'));
  assert.equal(model('mirrors_public.noteslide').slides.length,8);
  assert.equal(original,digest(bytes(sensitive)));
  const downloads=verifiedDownloads();
  const sha256=Object.fromEntries(['sanitized_public.noteslide','standalone_player.html'].map(f=>[f,digest(bytes(f))]));
  save('public_audit_report.json',{ok:true,sha256,downloads,publicDeck,player,hiddenCoverPlayer,hiddenCoverDeck,rejectedMetadata:{ok:bad.ok,issues:bad.issues},
    privateMarkersFound:0,sourceUnchanged:digest(bytes(source))===originalHash});
  return {publicDeckIssues:publicDeck.issues.length,playerIssues:player.issues.length,rejectedMetadata:true,
    hiddenCoverPrivateHits:0,downloads,cliOutput:path.basename(cli.outputs.htmlPlayer)};
});
task('Read unsaved state, review and undo, then test live MCP units and styles',async()=>{
  const session=await live(dir,exe,compare);assert.equal(session.passed,true);return session;
});
(async()=>{
  assert.equal(all.length,expected);
  console.log('Evidence directory:',dir);
  const selected=probe?all.slice(0,-1):all;
  const report={version:'5.0.0',kind:probe?'integration-probe':'release',startedAt:new Date().toISOString(),
    executableSha256:digest(fs.readFileSync(exe)),suiteSha256:digest(Buffer.concat(
      ['fixture.cjs','run.cjs','live.cjs','../../tools/player-name50.cjs'].map(name=>fs.readFileSync(path.join(__dirname,name))))),
    total:selected.length,tests:[],previousRuns:[]};
  // Keep development probes separate from the current binary's qualification.
  for(const sub of fs.readdirSync(bench)){
    const f=path.join(bench,sub,'report.json');
    if(!/^(run|probe)-/.test(sub)||!fs.existsSync(f))continue;
    const old=JSON.parse(fs.readFileSync(f,'utf8'));
    report.previousRuns.push({run:sub,kind:old.kind,total:old.total,passed:old.tests.filter(t=>t.passed).length,
      failedIds:old.tests.filter(t=>!t.passed).map(t=>t.id),completed:old.tests.length});
  }
  for(const [i,{name,fn}] of selected.entries()){
    taskId=i+1;
    const t=performance.now(),row={id:taskId,name,attempts:1};
    try {
      row.evidence=await fn();
      if(originalHash)assert.equal(digest(bytes(source)),originalHash,'unexpected source change');
      row.passed=true;
    }catch(e){row.passed=false;row.error=String(e.stack||e).replaceAll(dir,'<run>').slice(0,1800)}
    row.ms=Math.round(performance.now()-t);report.tests.push(row);
    Object.assign(report,summarizeIntegrity());
    console.log(row.id,row.passed?'PASS':'FAIL',name,row.ms,row.error||'');
    save('report.json',report);
  }
  const passed=report.tests.filter(t=>t.passed).length;
  Object.assign(report,{passed,failed:report.total-passed,firstPassRate:passed/report.total,cliCalls:sequence,
    finishedAt:new Date().toISOString()});
  save('report.json',report);
  console.log(passed+'/'+report.total);
  if(passed!==report.total){process.exitCode=1;return}
  if(probe)return;
  fs.mkdirSync(out,{recursive:true});
  for(const name of ['debug_overlay_sample.png','sanitized_public.noteslide','standalone_player.html','public_audit_report.json']){
    fs.copyFileSync(file(name),path.join(out,name));
  }
  fs.copyFileSync(file('report.json'),path.join(out,'ai_benchmark_report.json'));
})().catch(e=>{console.error(e);process.exitCode=1});
