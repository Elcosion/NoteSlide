'use strict';
// Use only the synthetic example library. Run after package.mjs.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {unzipSync,zipSync}=require('../src/vendor/fflate.js');
const exe=path.resolve('release/NoteSlide-win32-x64-5.1.0/NoteSlide.exe');
const out=path.resolve('output/v5.1'),samples=path.resolve('artifacts/v5.1');
for(const dir of [out,samples])fs.mkdirSync(dir,{recursive:true});
const work=fs.mkdtempSync(path.join(out,'smoke-')),env={...process.env};
for(const name of ['USERPROFILE','HOME','APPDATA','TEMP','TMP','LOCALAPPDATA'])env[name]=work;
const file=name=>path.join(work,name);
const deck=file('synthetic.noteslide'),gallery=file('figures');
const save=(name,data)=>fs.writeFileSync(name,JSON.stringify(data,null,2));
const read=name=>JSON.parse(fs.readFileSync(name,'utf8'));
const trace={work,cli:[],mcp:[]};
function cli(...args){
  const data=cp.spawnSync(exe,['--cli',...args],{windowsHide:true,env,encoding:'utf8',timeout:65000,maxBuffer:10e6});
  const result=JSON.parse(data.stdout.trim()||'{}');
  assert.equal(data.status,0,JSON.stringify([args,result,data.stderr]).slice(0,800));
  trace.cli.push(args[0]);return result;
}
const approx=(v,expected)=>assert(Math.abs(v-expected)<.01,v+' != '+expected);
async function run(){
  console.log(work);
  const golden=path.resolve('ai/examples/golden'),get=k=>read(path.join(golden,k+'.json')).slides[0];
  const slides=['cover','method','wave','compare','table','finding'].map(get);
  fs.mkdirSync(gallery);
  for(const n of ['before.svg','after.svg'])fs.copyFileSync(path.join(golden,n),path.join(gallery,n));
  save(file('input.json'),{slides});
  const built=cli('build',file('input.json'),'--base',golden,'-o',deck,'--contact-sheet',file('review.png'),'--pptx',file('golden.pptx'),'--pdf',path.join(gallery,'wave.pdf'),'--png-dir',gallery);
  assert(built.ok,JSON.stringify(built.diagnostics));assert(built.outputs.pptx);
  const checked=cli('check',deck,'--profile','academic');
  save(path.join(samples,'academic.json'),checked);assert(checked.ok,JSON.stringify(checked.diagnostics));
  console.log('golden',checked.diagnostics.map(d=>d.code));
  const feedback=()=>cli('human-feedback',deck);
  assert.deepEqual(feedback().changes,[]);
  const info=cli('inspect',deck),s=info.slides[3],c=s.cards[0],image=c.blocks.find(n=>n.type==='image');
  const budget=cli('slot-budget',deck,'--slide-id',s.slideId,'--card-id',c.cardId,'--element-id',image.elementId);
  assert(budget.availableWidthPt>300&&budget.surface==='apple-light');
  const bytes=fs.readFileSync(deck);
  const trial=cli('preview-fit',deck,'--slide','4','--card','1','--svg',path.join(golden,'before.svg'));
  assert.equal(trial.fits,true);approx(trial.minEffectiveFontSizePt,checked.svgMetrics.find(m=>m.elementId===image.elementId).minEffectiveFontSizePt);
  assert(fs.readFileSync(deck).equals(bytes));
  const scan=cli('scan-assets',gallery,'--recursive','--json',file('index.json'),'--contact-sheet',path.join(samples,'assets.png'));
  assert(scan.ok,JSON.stringify(scan.errors));assert.equal(scan.files.length,9);
  assert(scan.groups.some(g=>g.files.includes('before.svg')&&g.files.includes('after.svg')));
  approx(scan.files.find(f=>f.format==='pdf').aspectRatio,16/9);
  assert.equal(fs.readFileSync(path.join(samples,'assets.png')).readUInt32BE(0),0x89504e47);
  const rpc=cp.spawn(exe,['--mcp'],{env,windowsHide:true,stdio:['pipe','pipe','inherit']});
  const lines=require('node:readline').createInterface({input:rpc.stdout})[Symbol.asyncIterator]();
  let id=0;
  async function tool(key,args){
    rpc.stdin.write(JSON.stringify({id:++id,method:'tools/call',jsonrpc:'2.0',params:{name:'noteslide_'+key,arguments:args}})+'\n');
    let row;do{row=await lines.next()}while(!row.done&&!row.value.trim());
    const response=JSON.parse(row.value);assert.equal(response.id,id);
    assert(!response.error&&!response.result.isError,JSON.stringify(response).slice(0,600));
    trace.mcp.push(key);return response.result.structuredContent;
  }
  try{
    approx((await tool('get_slot_budget',{deck,slide:4,card:1,elementId:image.elementId})).availableWidthPt,budget.availableWidthPt);
    const measured=await tool('measure_element',{deck,elementId:image.elementId});
    approx(measured.minEffectiveFontSizePt,trial.minEffectiveFontSizePt);
    const target={widthPt:432,heightPt:260};
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="960" height="480" viewBox="0 0 960 480"><g font-size="27" transform="scale(.5)"><text x="400" y="300">Test<tspan> A</tspan></text></g><text display="none" font-size="1">hidden</text><path stroke="black" d="M200 200H700"/></svg>';
    const tiny=await tool('preview_fit',{...target,svg});
    approx(tiny.minEffectiveFontSizePt,6.075);approx(tiny.scaleFactor,.45);assert(!tiny.fits);
    assert((await tool('preview_fit',{...target,svg,autoTrim:true})).minEffectiveFontSizePt>tiny.minEffectiveFontSizePt);
    const text=await tool('preview_fit',{...target,text:'合成段落'});assert(text.fits&&text.remainingHeightPt>0);
    const long=await tool('preview_fit',{widthPt:80,heightPt:24,text:'长段落'.repeat(80)});assert(!long.fits&&long.overflowLines>0);
    const table=await tool('preview_fit',{...target,table:[['幅度','单位'],[2,'V']]});assert(table.fits&&table.actualFontSizePt>0,JSON.stringify(table));
    assert((await tool('preview_fit',{...target,image:path.join(gallery,'01.png')})).fits);
    assert.equal((await tool('scan_assets',{directory:gallery,contactSheet:file('grid.png')})).files.length,9);
    for(const profile of ['minimal','defense','conference','academic']){
      const r=await tool('check_layout',{deck,profile});assert.equal(r.profile,profile);assert(r.ok);
    }
    save(file('custom.json'),{minFontSizePt:30});
    assert((await tool('check_layout',{deck,profile:file('custom.json')})).diagnostics.some(d=>d.code==='SVG_FONT_SMALL'));
    assert.equal((await tool('get_human_feedback',{deck})).changes.length,0);
    const patch=cli('patch',deck,'--slide','2','--set-notes','合成更新');
    assert(patch.ok);assert.deepEqual(feedback().changes,[]);
    const apply=await tool('apply_operations',{deck,expectedRevision:patch.deckRevision,operations:[{action:'set_notes',slideId:s.slideId,notes:'合成提案'}]});
    assert(apply.ok);assert.deepEqual((await tool('get_human_feedback',{deck})).changes,[]);
    const files=unzipSync(fs.readFileSync(deck)),doc=JSON.parse(Buffer.from(files['project.json']));
    const variant=structuredClone(doc);
    const targetBody=Object.values(variant.slides[1].cards)[0].contentTree.children[1].block.doc;
    targetBody.fontSizePt=11;
    targetBody.blocks=[{runs:[{type:'text',text:'合成'}]}];
    const edited=file('comparison.noteslide');
    fs.writeFileSync(edited,zipSync({...files,'project.json':Buffer.from(JSON.stringify(variant))}));
    const compared=await tool('check_layout',{deck:edited,profile:'academic',before:deck});
    assert(compared.diagnostics.some(d=>d.code==='ANTI_CHEAT_WARNING'));
    assert(compared.diagnostics.some(d=>d.code==='DATA_INTEGRITY_VIOLATION')&&!compared.ok);
    const missing={...files};
    delete missing[Object.keys(missing).find(k=>k.endsWith('.svg'))];
    fs.writeFileSync(file('missing.noteslide'),zipSync(missing));
    const damaged=await tool('check_layout',{deck:file('missing.noteslide'),profile:'minimal'});
    assert(!damaged.ok&&damaged.diagnostics.some(d=>d.code==='MISSING_IMAGE'));
    targetBody.blocks=[{runs:[{type:'math',latex:'\\invalidFormula{',displayMode:false}]}];
    fs.writeFileSync(file('invalid.noteslide'),zipSync({...files,'project.json':Buffer.from(JSON.stringify(variant))}));
    const invalid=await tool('check_layout',{deck:file('invalid.noteslide')});
    assert(!invalid.ok&&invalid.diagnostics[0].code==='FORMULA_INVALID',JSON.stringify(invalid));
    for(const page of doc.slides.slice(1,4))page.density='compact';
    const card=Object.values(doc.slides[1].cards)[0];
    card.headerRow.stepLabel.blocks[0].runs=[];
    doc.theme.hideAllAccents=false;
    files['project.json']=Buffer.from(JSON.stringify(doc));fs.writeFileSync(deck,zipSync(files));
    const human=await tool('get_human_feedback',{deck});
    assert(human.changes.some(c=>c.field==='showNumbers'&&!c.after),JSON.stringify(human.changes));
    assert(human.suggestions.some(c=>c.field==='density'&&c.count===3));assert.deepEqual(human.stylePreference,{});
    assert.deepEqual(human.suggestions,feedback().suggestions);
    const clean=await tool('sanitize',{deck,output:file('clean.noteslide')});assert(clean.ok);
    const publicDoc=Buffer.from(unzipSync(fs.readFileSync(file('clean.noteslide')))['project.json']).toString();
    assert(!/stylePreference|DESIGN_PREFERENCES|feedback|history\.json/.test(publicDoc));
    for(const key of ['nested','dense','tiny','unaligned']){
      const result=await tool('create_deck',{source:path.resolve('ai/examples/anti-patterns/'+key+'.json'),output:file(key+'.noteslide')});
      assert(result.outputs.noteslide);
      const lint=await tool('check_layout',{deck:result.outputs.noteslide,profile:'academic'});
      if(key==='dense')assert(!lint.ok&&lint.diagnostics.some(d=>d.code==='ACADEMIC_FORMAT'));
      if(key==='tiny')assert(lint.diagnostics.some(d=>d.code==='SVG_FONT_SMALL'));
    }
    const repeated=await tool('create_deck',{input:{slides:Array.from({length:3},()=>get('method'))},output:file('same.noteslide')});
    const repeatCheck=await tool('check_layout',{deck:repeated.outputs.noteslide,profile:'academic'});
    assert(repeatCheck.diagnostics.some(d=>d.code==='REPEATED_LAYOUT'&&d.severity==='info'));
    Object.assign(trace,{minPt:tiny.minEffectiveFontSizePt,changes:human.changes.map(c=>c.field),suggestions:human.suggestions,assetCount:scan.files.length});
  }finally{rpc.stdin.end()}
  save(path.join(out,'smoke.json'),trace);console.log(trace);
}
run().catch(e=>{console.error(e);process.exitCode=1});
