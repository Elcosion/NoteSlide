'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {store}=require('../electron/feedback'),{profile,payload}=require('../electron/preflight');
const {options}=require('../electron/cli-input');
const core=['schema','svg-metrics','academic-lint','human-feedback','asset-scanner','pptx-style'].map(f=>fs.readFileSync('src/core/'+f+'.js','utf8')).join('\n');
const {SvgMetrics,AcademicLint,HumanFeedback,AssetScanner,pptxLineBudget}=vm.runInNewContext(core+'\n;({SvgMetrics,AcademicLint,HumanFeedback,AssetScanner,pptxLineBudget})',{original:()=>({zoom:1})});
test('final SVG scale uses effective crop, opposing constraint and zoom',()=>{
  const slot={w:432,h:260};
  assert.equal(SvgMetrics.scale({width:960,height:480},slot)*13.5,6.075);
  assert.equal(SvgMetrics.scale({width:480,height:240},slot)*13.5,12.15);
  assert.equal(SvgMetrics.scale({width:480,height:480},slot,1.5),260/480*1.5);
});
test('fit payload accepts numeric table cells, stable targets and exact point sizes',()=>{
  const p=payload({},options('preview-fit',['--width','430','--height','210','--table','[["x"],[4]]']));
  assert.equal(p.table[1][0],4);assert.equal(p.widthPt,430);
  assert.throws(()=>options('slot-budget',['--card','0']));
  assert.throws(()=>payload({image:'//invalid/plot.png'},{}));
});
test('asset radar groups pairs, runs and equivalent formats',()=>{
  const rows=['before.svg','after.svg','run01.pdf','run02.pdf','run02.png'].map(filename=>({filename,relativePath:filename}));
  const groups=AssetScanner.groups(rows);
  assert(groups.some(g=>g.files.length===3));assert(groups.some(g=>g.key==='run02'));
  assert(groups.some(g=>g.files.includes('before.svg')&&g.files.includes('after.svg')));
});
test('academic exceptions and profile levels',()=>{
  const codes=['L-BFGS-B','(a)','ms','CFG_DEV','PCA'];
  assert(!AcademicLint.prose('L-BFGS-B 与 PCA (a)-(f) 时间 (ms) $x;y$',codes));
  assert(AcademicLint.prose('说明；正文',codes));assert(AcademicLint.prose('CFG_DEV',codes));
  assert.equal(AcademicLint.level('MISSING_IMAGE'),'error');assert.equal(AcademicLint.level('SVG_FONT_SMALL'),'warning');
  assert.equal(AcademicLint.level('REPEATED_LAYOUT'),'info');
  assert.deepEqual(['academic','conference','defense'].map(k=>profile(k).minFontSizePt),[13,15,14]);
  assert.equal(profile('minimal').name,'minimal');assert.throws(()=>profile('unknown'));
});
test('anti-cheat threshold is strictly over 25 percent, low font crossing is separate',()=>{
  const before=[{type:'page',slideId:'s',chars:100},{type:'body',elementId:'b',slideId:'s',fontSizePt:15}];
  const next=structuredClone(before);next[0].chars=75;assert.equal(AcademicLint.regression(before,next,13).length,0);
  next[0].chars=74;next[1].fontSizePt=12;assert.equal(AcademicLint.regression(before,next,13).length,2);
});
test('manual feedback tracks properties by ID and ignores remapped assets without storing content',()=>{
  const x={theme:{hideAllAccents:false},assets:{x:{src:'SYNTHETIC_DATA'},y:{src:'SYNTHETIC_DATA'}},slides:[{id:'s',elements:[
    {id:'c',type:'card',accent:{visible:true},blocks:[{id:'i',type:'image',imageAssetId:'x',rect:{w:30,h:20}},
      {id:'step',type:'text',kind:'step',doc:{blocks:[{runs:[{text:'01'}]}]}},
      {id:'t',type:'table',rows:[],tableStyle:'apple-clean',fontSizePt:14}]}]}]};
  const before=HumanFeedback.snapshot(x);assert(!JSON.stringify(before).includes('SYNTHETIC_DATA'));
  const [image,step,table]=x.slides[0].elements[0].blocks;image.imageAssetId='y';
  assert.equal(HumanFeedback.compare(before,HumanFeedback.snapshot(x)).length,0);
  image.imageCrop={left:.2};image.rect.w=40;step.doc.blocks[0].runs=[];
  table.tableStyle='three-line';table.fontSizePt=16;x.slides[0].density='compact';
  x.theme.hideAllAccents=true;x.theme.surface={presetId:'swiss-paper'};
  const changes=HumanFeedback.compare(before,HumanFeedback.snapshot(x));
  for(const name of ['imageCrop','rect','showNumbers','tableStyle','fontSizePt','showAccents','density','surface'])assert(changes.some(c=>c.field===name),name);
});
test('suggestions need three distinct pages or decks, explicit confirmation and reversible local storage',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'noteslide-feedback-')),db=store(root);
  const edit=slideId=>({slideId,field:'tableStyle',after:'three-line'});
  for(const file of ['a','b'])db.report(file,[],[{type:'page'}]);
  for(let n=0;n<5;n++)assert.equal(db.report('a',[edit('p'),edit('q')]).suggestions.length,0);
  const r=db.report('b',[edit('p')]);assert.equal(r.suggestions[0].count,3);assert(!fs.existsSync(r.preferencesPath));
  assert.equal(db.report('b',[]).suggestions.length,0);
  assert.equal(db.report('b',[edit('p')]).suggestions.length,1);
  assert.deepEqual(db.accepted(),{});assert.throws(()=>db.confirm({field:'density',value:'compact'}));
  fs.writeFileSync(r.preferencesPath,'User prose');db.confirm(r.suggestions[0]);
  assert.equal(db.accepted().tableStyle,'three-line');assert.match(fs.readFileSync(r.preferencesPath,'utf8'),/three-line/);
  db.confirm(null);assert.deepEqual(db.accepted(),{});assert.equal(db.baseline('b'),undefined);
  assert.equal(fs.readFileSync(r.preferencesPath,'utf8').trim(),'User prose');
});
test('PPTX text width budgets preserve frame boundaries and relax cell padding first',()=>{
  for(const [width,ink,pad] of [[22,19,0],[100,93,6],[250,75,6],[120,122,0]]){
    const {inset,ratio}=pptxLineBudget(width,ink,pad);
    assert(inset>=0&&inset<=pad&&ratio<=1&&ratio>0);
    assert(ink*ratio+2*inset<width);
  }
  assert.equal(pptxLineBudget(100,93,6).ratio,1);
});

const app=path.resolve('release/NoteSlide-win32-x64-5.1.0/NoteSlide.exe');
if(fs.existsSync(app))test('packaged Chromium measures visible tspans, text and tables, and produces a real PNG asset sheet',()=>{
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'noteslide-preflight-'));
  const env={...process.env};for(const key of ['HOME','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP'])env[key]=work;
  const image=path.join(work,'preflight.svg'),sheet=path.join(work,'overview.png');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="960" height="480" viewBox="0 0 480 240"><g font-size="20" transform="scale(.5)"><text x="140" y="120">A<tspan font-size="12">B</tspan></text><text opacity="0" font-size="1">hidden</text></g></svg>';
  fs.writeFileSync(image,svg);
  const args=[
    ['slot-budget','--layout','two-figure-compare'],
    ['preview-fit','--width','432','--height','250','--svg',image],
    ['preview-fit','--width','360','--height','145','--text','合成短段落'],
    ['preview-fit','--width','360','--height','145','--table','[["x","y"],[1,2]]'],
    ['scan-assets',work,'--contact-sheet',sheet]
  ];
  const input=args.map((argv,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'execute',params:{argv}})).join('\n')+'\n';
  const raw=require('node:child_process').execFileSync(app,['--cli','--daemon'],{env,windowsHide:true,input,encoding:'utf8',timeout:45000});
  const results=raw.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  assert.equal(results.length,args.length);
  for(const [i,r] of results.entries()){assert.equal(r.id,i);assert(r.result?.ok,JSON.stringify(r))}
  const [budget,trial,body,table,index]=results.map(r=>r.result);
  assert.equal(budget.surface,'apple-light');assert(budget.availableWidthPt>300);
  assert(Math.abs(trial.minEffectiveFontSizePt-5.4)<.01);assert.equal(trial.minTextSnippet,'B');
  assert.equal(trial.texts.length,2);assert(!trial.fits);
  assert(body.fits&&body.remainingHeightPt>0);assert(table.fits&&table.actualFontSizePt>0);
  assert.equal(index.files[0].aspectRatio,2);assert.equal(fs.readFileSync(sheet).readUInt32BE(0),0x89504e47);
});
