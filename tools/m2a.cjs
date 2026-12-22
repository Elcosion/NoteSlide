
'use strict';
const {desktop,write,watch,ready,state,field,errors,external,active,profile,destination}=require('./verify.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const {join,resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const {unzipSync}=require('../src/vendor/fflate.js');
const art=resolve('artifacts/m2a'),work=resolve('output/m2a');
for(const dir of [art,work]) fs.mkdirSync(dir,{recursive:true});
const original=resolve('artifacts/m1b/m1b_edited.noteslide'),extra=join(art,'m2a_source_extra.noteslide'),edited=join(art,'m2a_edited.noteslide');
const results={},file=(name,x)=>fs.writeFileSync(join(work,name+'.json'),JSON.stringify(x,null,2));
const goto=(p,i)=>p.evaluate(i=>go(i),i);
async function shot(p,name){
  await p.mouse.move(8,8);await p.waitForTimeout(400);
  await p.screenshot({path:join(art,name+'.png'),scale:'css'});
}
const setInput=(ea,path)=>ea.evaluate((_,file)=>{globalThis.inputPath=file},path);
const raw=path=>unzipSync(fs.readFileSync(path));
const doc=path=>JSON.parse(Buffer.from(raw(path)['project.json']).toString());
async function testSyntax(p){
  await p.click(active+'.card .field');
  await p.keyboard.press('Alt+=');
  await p.waitForSelector('#mathDialog[open]');
  const stats=await p.evaluate(()=>{
    const source=$('latex'),matrix=[];
    const space=()=>source.dispatchEvent(new KeyboardEvent('keydown',{key:' ',cancelable:true,bubbles:true}));
    function test(before,expected){
      source.value=before;source.setSelectionRange(before.length,before.length);
      space();
      if(source.value!==expected) throw Error(before+' → '+source.value+' expected '+expected);
      if(before!==expected){
        source.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,cancelable:true,bubbles:true}));
        if(source.value!==before) throw Error('undo failed: '+before);
      }
      matrix.push([before,expected]);
    }
    for(const [k,v] of Object.entries(expansions))test('\\'+k,v);
    for(const [k,v] of Object.entries(operators))test(k,v);
    for(const s of ['in','sin','min','ps','cm','ndf','\\sigma','\\int','\\frac','\\sqrt{n}'])test(s,s);
    for(const [a,b] of [['a/b','\\frac{a}{b}'],['(a+b)/(c+d)','\\frac{a+b}{c+d}'],
      ['r_i/\\sigma_i','\\frac{r_i}{\\sigma_i}'],['x^(n+1)','x^{n+1}'],['x_(i+1)','x_{i+1}'],['x^2','x^{2}'],['x_i','x_{i}']])test(a,b);
    return {matrix,templates:$('templates').querySelectorAll('button .katex').length,aliases:Object.keys(expansions).length};
  });
  assert.equal(stats.templates,16);
  assert(!/[\u4e00-\u9fff]/.test(await p.locator('#templates').innerText()));
  for(const before of ['\\sigma','\\int','\\frac','in']){
    await p.fill('#latex',before);await p.press('#latex','Space');
    assert.equal(await p.inputValue('#latex'),before+' ');
  }
  await p.fill('#latex','\\fr');await p.press('#latex','Space');
  assert.deepEqual(await p.evaluate(()=>[$('latex').value,$('latex').selectionStart]),['\\frac{}{}',6]);
  await p.press('#latex','Control+z');assert.equal(await p.inputValue('#latex'),'\\fr');
  await p.press('#latex','Escape');return stats;
}
async function crop(p,dirs,screenshot=false){
  await p.click('#startCrop');
  assert.equal(await p.locator('.cropHandle').count(),8);
  for(const [dir,x,y] of dirs){
    const r=await p.locator('[data-dir="'+dir+'"]').boundingBox();
    await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
    await p.mouse.move(r.x+r.width/2+x,r.y+r.height/2+y,{steps:5});await p.mouse.up();
  }
  if(screenshot) await shot(p,'crop');
  const expected=await p.evaluate(()=>cropping.crop);
  await p.keyboard.press('Enter');
  assert.deepEqual(await p.evaluate(()=>selected.imageCrop),expected);
  return expected;
}
const notes=[
 '先介绍 CEE 径迹重建与顶点重建两条主线。',
 '指向右侧事例图，解释中央区与前向区的角度覆盖。',
 '强调四项数据是设计目标，区分测量值与目标值。',
 '按从左至右的顺序说明元胞自动机如何生成径迹种子。',
 '结合示意图说明轨迹与主顶点的位置关系。',
 '从漂移时间的提取讲到异常点处理，最后回看保留率。',
 '对照两图说明几何布局与击中点分配。',
 '比较 X–Z、Y–Z 投影中径迹的重建表现。',
 '归纳已有进展，再说明下一步探测器对齐与畸变校正。',
 '复用四步示意图，对照各阶段的输入与输出。',
 '这是一幅测试波形，仅用于说明公式输入和图幅调整。',
 '逐组检查希腊字母、运算、箭头与物理单位在投影中的显示。'
];
async function setNote(p,text){
  if(!await p.locator('#notes').isVisible()) await p.click('#notesToggle');
  await p.fill('#notes',text);
}
async function makeExtra(p,ea){
  await p.evaluate(()=>{mutate(()=>{project.slides=project.slides.slice(9).filter((_,i)=>i!==1);
    current=0;project.meta.title='方法图与公式附页';project.theme={presetId:'coast',palette:[...presets[1].palette]}})});
  await setNote(p,notes[9]);
  await crop(p,[['nw',5,3],['se',-5,-4]]);
  await goto(p,1);
  await setNote(p,notes[10]);
  await crop(p,[['w',9,0],['e',-10,0]]);
  await p.click(active+'.card .math');
  await p.fill('#latex','\\sg');await p.press('#latex','Space');
  assert.equal(await p.inputValue('#latex'),'\\sigma');
  await p.keyboard.insertText('_t');await p.press('#latex','Space');
  await p.click('#saveMath');
  await field(p,'.card [data-key=title]','测试波形与时间分辨率　');
  await p.keyboard.press('Control+m');await p.fill('#latex','\\sg');await p.press('#latex','Space');
  await p.keyboard.insertText('_t');await p.press('#latex','Space');
  await p.click('#saveMath');
  await p.click(active+'.conclusion .math');
  await p.fill('#latex','u = r_i/\\sigma_i');await p.press('#latex','Space');
  assert.equal(await p.inputValue('#latex'),'u = \\frac{r_i}{\\sigma_i}');
  await p.click('#displayMode');await shot(p,'formula');await p.click('#saveMath');
  await field(p,'.conclusion [data-key=metric]','标准化残差');
  await p.click('#newPage');await shot(p,'layouts');
  await p.click('[data-layout="summary-split"]');
  await field(p,'[data-key=title]','科研符号对照表');
  await p.click('#showThanks');
  await setNote(p,notes[11]);
  const groups=await p.evaluate(()=>symbolGroups.map(g=>g[1]));
  results.groups=groups;
  for(const [i,title] of ['希腊字母与运算关系','箭头、集合与单位'].entries()){
    await field(p,'.card [data-key=title]',title,i);
    const body=p.locator(active+'.card [data-key=body]').nth(i);
    await body.click();
    await p.click('#tools [data-list=bullet]');
    const labels=i?['箭头与集合','单位与标点']:['希腊字母','运算与关系'];
    const text=labels.map((label,j)=>label+'\n'+groups[2*i+j].split(' ').reduce((s,ch,n)=>s+(n%(i?9:12)===0?(n?'\n':''):'  ')+ch,'')).join('\n\n');
    await p.evaluate(({text})=>{setFormat('fontSizePt',16);setFormat('lineHeight',1.45);insertText(text)}, {text});
  }
  await p.click('#symbolsBtn');await shot(p,'symbols');
  assert.equal(await p.locator('#symbols button').count(),88);
  await p.fill('#symbols input','sigma');
  assert.equal(await p.locator('#symbols button').count(),2);
  await p.locator('#symbols button').first().click();await p.keyboard.press('Control+z');
  await p.click(active+'.card .field');await p.click('#symbolsBtn');
  assert.equal(await p.locator('.symbolGroup').first().locator('button').count(),1);
  await p.keyboard.press('Escape');
  await ready(p);
  assert.deepEqual(await p.locator('#deck .overflow').allTextContents(),[]);
  assert.equal(await write(p,ea,extra,true),1);
  console.log('source saved');
}
async function compose(p,ea){
  assert.equal(await write(p,ea,edited,true),1);
  results.syntax=await testSyntax(p);
  const header=await p.locator('.thumb strong').nth(1).textContent();
  await field(p,'[data-key=title]','临时标题');
  assert.equal(await p.locator('.thumb strong').nth(1).textContent(),'临时标题');
  await p.keyboard.press('Control+z');assert.equal(await p.locator('.thumb strong').nth(1).textContent(),header);
  await p.click('#layout');assert.equal(await p.locator('#newLayouts [aria-pressed=true]').count(),1);
  await shot(p,'switch');await p.click('#newDialog [data-close]');
  for(let i=0;i<9;i++){await goto(p,i);await setNote(p,notes[i])}
  await p.keyboard.press('Control+z');assert.equal(await p.inputValue('#notes'),'');
  await p.keyboard.press('Control+y');assert.equal(await p.inputValue('#notes'),notes[8]);
  await goto(p,5);
  const bar=await p.locator('#noteGrip').boundingBox();
  await p.mouse.move(bar.x+80,bar.y+6);await p.mouse.down();await p.mouse.move(bar.x+80,bar.y-30);await p.mouse.up();
  assert.equal(await p.locator('#notes').evaluate(e=>e.offsetHeight),124);
  await field(p,'.meeting','CEE 合作组会议    ·    径迹重建专题    ·    2026 年 12 月');
  assert(await p.evaluate(()=>project.footer.text.includes('专题')));
  await p.click('#footerPanel summary');await p.click('#syncFooter');
  assert(await p.evaluate(()=>project.footer.text.includes('COLLABORATION')));
  await p.click('#undo');
  await p.click('#pageNumberFormat ~ button[value=number-total]');
  await p.click('#hideFooter');assert.equal(await p.locator(active+'.meeting').count(),0);
  await p.click('#hideFooter');
  await p.click('#hideOnCover');await p.evaluate(()=>completeDeck());
  assert.equal(await p.locator('#deck .sheet').first().locator('.number').count(),1);
  await p.click('#hideOnCover');
  await p.evaluate(()=>document.querySelector('aside').scrollTop=9999);
  await shot(p,'workspace');
  await p.click('#notesToggle');
  await goto(p,4);
  const jpg=await crop(p,[['w',9,0],['e',-9,0],['n',0,5],['s',0,-2]]);
  await p.click('#resetCrop');assert(!await p.evaluate(()=>selected.imageCrop));
  await p.click('#undo');assert.deepEqual(await p.evaluate(()=>selected.imageCrop),jpg);
  await goto(p,7);
  await crop(p,[['e',-352,0]],true);
  await p.click('#undo');
  const png=await crop(p,[['nw',12,2],['ne',-4,0],['sw',0,-3],['se',0,-1]]);
  await p.click('#undo');assert(!await p.evaluate(()=>selected.imageCrop));
  await p.click('#redo');assert.deepEqual(await p.evaluate(()=>selected.imageCrop),png);
  await p.press('#zoom','ArrowLeft');
  await goto(p,8);
  await setInput(ea,extra);
  await p.click('#importQuick');await p.waitForSelector('#imports .mini');
  await p.locator('#imports button').first().click();
  await p.click('#confirmImport');await p.waitForFunction(()=>pages.length===10);
  assert.equal(await p.evaluate(()=>slide().cards[0].customColor),undefined);
  await p.click('#undo');assert.equal((await state(p)).slides.length,9);
  await p.click('#fileMenu');await p.click('#importPages');
  await p.check('#allPages');await p.click('#importTheme ~ button[value=keep]');await shot(p,'import');
  await p.click('#confirmImport');await p.waitForFunction(()=>pages.length===12);
  const merged=await state(p);
  assert.equal(merged.slides[9].cards[0].customColor,'#006EE6');
  assert.deepEqual(merged.slides.map(s=>s.notes),notes);
  assert.equal(Object.keys(merged.assets).length,13);
  assert.equal(await write(p,ea,edited),0);
  assert((await p.title()).startsWith('m2a_edited.noteslide'));
  assert.deepEqual(doc(edited),merged);
  console.log('merged notes, crops, 13 assets, id mapping, footer, syntax OK');
}

async function cross(){
  await desktop(extra,async p=>{
    await p.locator('.thumb').nth(1).click();
    await p.keyboard.press('Control+c');
    await p.waitForFunction(()=>$('status').textContent.includes('已复制整页'));
    await p.waitForTimeout(250);
    assert(await p.evaluate(()=>document.activeElement.matches('.thumb')));
    await p.keyboard.press('Control+v');
    await p.waitForFunction(()=>pages.length===4);
    assert.equal(await p.evaluate(()=>slide().notes),notes[10]);
    await p.keyboard.press('Control+z');
    assert.equal((await state(p)).slides.length,3);
    await desktop(null,async q=>{
      await q.locator('.thumb').nth(2).click();
      await q.keyboard.press('Control+v');
      await q.waitForFunction(()=>pages.length===10);
      const x=await state(q),s=x.slides[3],source=doc(extra).slides[1];
      assert.equal(s.notes,notes[10]);
      assert.notEqual(s.id,source.id);
      assert.notEqual(s.cards[0].id,source.cards[0].id);
      assert.deepEqual(s.cards[0].imageCrop,source.cards[0].imageCrop);
      assert.deepEqual(s.footerNote.body,source.footerNote.body);
      assert.equal(Object.keys(x.assets).length,13);
      await q.keyboard.press('Control+z');
      assert.equal(Object.keys((await state(q)).assets).length,12);
    });
  });
  assert(!fs.readdirSync(profile).some(n=>/^page-.*\.bin$/.test(n)));
  console.log('same window and two-process copy, undo, cleanup OK');
}
async function web(channel){
  const b=await chromium.launch({channel});
  try{
    const p=await b.newPage({offline:true,viewport:{width:1600,height:980},acceptDownloads:true});
    watch(p);
    await p.goto(pathToFileURL(resolve('dist/index.html')).href);
    await ready(p);
    await p.setInputFiles('#importFile',edited);
    await p.waitForFunction(()=>pages.length===12);
    await ready(p);
    assert.deepEqual(await state(p),doc(edited));
    await goto(p,10);
    assert.equal(await p.locator(active+'.math').count(),2);
    await p.setInputFiles('#pageFile',extra);
    await p.locator('#imports button').nth(1).click();await p.click('#confirmImport');
    await p.waitForFunction(()=>pages.length===13);
    assert.equal(Object.keys((await state(p)).assets).length,13);
    await p.keyboard.press('Control+z');
    await p.waitForFunction(()=>$('local').textContent==='已本地暂存');
    await p.reload();await ready(p);
    assert.deepEqual(await state(p),doc(edited));
    const download=p.waitForEvent('download');
    await p.click('#save');
    const target=join(work,channel+'.noteslide');
    await (await download).saveAs(target);
    const a=raw(edited),next=raw(target);
    for(const k of Object.keys(a)) if(k!=='manifest.json')assert.deepEqual(next[k],a[k]);
    await goto(p,7);
    await p.evaluate(()=>{window.print=()=>window.printed=[$('deck').querySelectorAll('.cropHandle').length,pages[7].querySelector('.picture img').naturalWidth]});
    await p.click('#startCrop');await p.keyboard.press('Control+p');
    await p.waitForFunction(()=>window.printed);
    assert(await p.evaluate(()=>!printed[0]&&printed[1]<1718));
    results[channel]=b.version();console.log(channel,'new archive, import, undo, IDB, print, roundtrip OK');
  }finally{await b.close()}
}
async function exportPDF(p,ea){
  assert.deepEqual(await state(p),doc(edited));
  const target=join(art,'m2a_edited.pdf');
  await destination(ea,target);
  await p.evaluate(async()=>{await document.fonts.ready;pages.forEach(check)});
  assert.deepEqual(await p.locator('#deck .overflow').allTextContents(),[]);
  await p.click('#preview');await p.waitForSelector('body.preview');
  await p.evaluate(()=>{Object.assign($('viewport').style,{width:'1280px',height:'720px'});fit()});
  const fields=await p.evaluate(()=>pages.map(page=>({
    fields:[...page.querySelectorAll('.field')].map(el=>el.textContent),
    assets:[...page.querySelectorAll('.picture img')].map(img=>{
      const c=byCard(img),a=project.assets[c.imageAssetId];
      return {id:a.id,rect:cropBox(a,c.imageCrop)};
    })
  })));
  file('fields',fields);
  for(let i=0;i<fields.length;i++){
    await goto(p,i);
    await p.locator('#stage').screenshot({path:join(work,'preview-'+(i+1)+'.png'),scale:'css'});
  }
  results.preview=await p.evaluate(()=>{
    const chars=symbolGroups.flatMap(g=>g[1].split(' '));
    const canvas=document.createElement('canvas');canvas.width=100;canvas.height=90;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.font='44px '+getComputedStyle(pages[current]).fontFamily;
    const glyph=str=>{ctx.clearRect(0,0,100,90);ctx.fillText(str,1,60);return canvas.toDataURL()};
    const missing=new Set(['\u{10FFFF}','�','□',''].map(glyph));
    return chars.filter(x=>!missing.has(glyph(x))&&[...x].every(c=>!missing.has(glyph(c))));
  });
  assert.equal(results.preview.length,88);
  await p.evaluate(()=>{$('viewport').removeAttribute('style');fit()});
  await p.click('#preview');
  await p.click('#export');
  await p.waitForFunction(()=>$('status').textContent==='PDF 已保存。',null,{timeout:25000});
  const rgbs=await p.evaluate(async()=>{
    const output={};
    for(const a of Object.values(project.assets)){
      if(a.mimeType==='image/svg+xml') continue;
      const img=new Image();img.src=a.src;await img.decode();
      const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      c.getContext('2d').drawImage(img,0,0);output[a.id]=c.toDataURL().split(',')[1];
    }
    return output;
  });
  for(const [id,bytes] of Object.entries(rgbs))fs.writeFileSync(join(work,id+'.png'),Buffer.from(bytes,'base64'));
  console.log('full restart, desktop 88 symbols, printToPDF OK');
  for(const name of ['chrome','msedge']){
    await setInput(ea,join(work,name+'.noteslide'));await p.keyboard.press('Control+o');
    await p.waitForFunction(n=>document.title.startsWith(n+'.noteslide'),name);
    assert.deepEqual(await state(p),doc(edited));
  }
}
async function main(){
  if(!process.argv.includes('--resume')){
    await desktop(original,makeExtra);
    const before=fs.readFileSync(extra);
    await desktop(null,compose);
    assert(before.equals(fs.readFileSync(extra)));
    file('composition',results);
  }else Object.assign(results,require(join(work,'composition.json')));
  await cross();
  for(const channel of ['chrome','msedge']) await web(channel);
  await desktop(edited,exportPDF);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  file('results',{...results,errors,external});
  console.log('M2a PASS');
}
main().catch(e=>{console.error(e);process.exitCode=1});
