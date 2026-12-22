'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {desktop,ready,destination,watch,errors,external}=require('./verify.cjs');
const out=resolve('output/m7'),report={};
const globalPair=p=>p.evaluate(()=>project.typography);
const select=(p,which)=>p.click('#deck .active [aria-label="'+which+'"]');
const undo=p=>p.keyboard.press('Control+z');
const doc=p=>p.evaluate(()=>docOf(editing));
const local=async(p,key)=>{
  await p.click('#fontChoice');
  await p.click('#fontMenu '+key);
};
async function shortcuts(p){
  const text=()=>p.evaluate(()=>plain(docOf(editing)));
  for(const [raw,kind] of [['- ','bullet'],['* ','bullet'],['1. ','number'],['**科研**','bold'],['$\\chi^2$ ','math']]){
    await select(p,'单位');await p.keyboard.press('Control+a');
    if(kind==='bold')await p.keyboard.insertText(raw);
    else await p.keyboard.type(raw);
    const d=await doc(p),first=d.blocks[0].runs[0];
    if(kind==='bold'){assert.equal(first.text,'科研');assert.equal(first.bold,true)}
    else if(kind==='math'){assert.equal(first.type,'math');assert.equal(first.latex,'\\chi^2');assert.equal(first.displayMode,false)}
    else assert.equal(d.listType,kind);
    await undo(p);
    assert.equal(await text(),raw);
    assert.equal(await p.evaluate(()=>$('historyToast').textContent.startsWith('已撤销：转换')),true);
    await p.keyboard.press('Control+y');assert.deepEqual(await doc(p),d);
    await undo(p);await undo(p);
  }
  await select(p,'单位');await p.keyboard.press('Control+a');
  await p.keyboard.type('**test** tail');
  const d=await doc(p);assert.equal(d.blocks[0].runs[0].text,'test');assert(!d.blocks[0].runs[1].bold);
  await p.keyboard.press('Enter');await p.keyboard.type('1. entry');
  const paragraphs=(await doc(p)).blocks;
  assert.equal(paragraphs.length,2);assert.equal(paragraphs[1].listType,'number');assert(!paragraphs[0].listType);
  await p.keyboard.press('Enter');await p.keyboard.type('- abc');
  const mixed=(await doc(p)).blocks;
  assert.equal(mixed[1].listType,'number');assert.equal(mixed[2].listType,'bullet');
  await p.keyboard.press('Control+a');await p.keyboard.insertText('$\\invalidMacro$ ');
  assert.equal(await text(),'$\\invalidMacro$ ');
}
async function fonts(p,name,ea){
  await p.evaluate(()=>go(0));
  const original=await globalPair(p);
  await p.click('#typeSettings summary');
  await p.selectOption('#cjkFont','serif');
  assert.deepEqual(await globalPair(p),{cjkFont:'serif',latinFont:'sans'});
  await undo(p);assert.deepEqual(await globalPair(p),original);
  const choices={cjkFont:['kai','round','fangsong','sans','serif'],latinFont:['georgia','calibri','mono','sans','serif']};
  const rendered={};
  for(const [id,keys] of Object.entries(choices)){
    rendered[id]=[];
    for(const key of keys){
      await p.selectOption('#'+id,key);
      assert.equal((await globalPair(p))[id],key);
      rendered[id].push(await p.evaluate(()=>getComputedStyle(pages[0].querySelector('.field')).fontFamily));
    }
    assert.equal(new Set(rendered[id]).size,5);
  }
  await select(p,'报告标题');
  await p.evaluate(()=>restore([0,3]));
  await local(p,'[data-latin-font=mono]');
  const mono=await doc(p);
  assert.equal(mono.blocks[0].runs[0].fontPreset,':mono');
  assert.equal(mono.blocks[0].runs[0].text,'CEE');
  assert(!mono.blocks[0].runs[1].fontPreset);
  await local(p,'[data-cjk-font=kai]');
  assert.equal((await doc(p)).blocks[0].runs[0].fontPreset,'kai:mono');
  await local(p,'#fontReset');
  assert((await doc(p)).blocks[0].runs.every(r=>!r.fontPreset));
  await undo(p);await undo(p);assert.deepEqual(await doc(p),mono);
  await p.keyboard.press('Control+Shift+c');
  await select(p,'单位');await p.keyboard.press('Control+Shift+v');
  assert.equal((await doc(p)).fontPreset,':mono');
  await undo(p);
  await select(p,'单位');await local(p,'[data-latin-font=mono]');
  assert.equal((await doc(p)).fontPreset,':mono');
  await p.evaluate(()=>{restore([0,3])});
  await local(p,'#fontReset');
  assert.equal((await doc(p)).blocks[0].runs[1].fontPreset,':mono');
  await undo(p);
  if(ea){
    await select(p,'报告标题');await p.evaluate(()=>restore([0,3]));
    await p.click('#fontChoice');await p.waitForTimeout(350);
    await p.screenshot({path:resolve(out,'font-menu.png'),scale:'css'});
    await p.click('#fontChoice');
    // Use only short CEE cover fields so all weight/script combinations
    // can be verified on one 16:9 desktop PDF page.
    await p.evaluate(async()=>{
      await host.hydrate();
      project.slides.splice(1);
      for(const [i,n] of project.slides[0].elements.filter(n=>n.type==='text').entries()){
        n.doc={fontSizePt:14,blocks:[{runs:[false,true].flatMap(bold=>[
          {type:'text',text:'黑体 A123 ',fontPreset:'sans:sans',bold},
          {type:'text',text:'宋体 B456 ',fontPreset:'serif:serif',bold},
          {type:'text',text:'C789 ',fontPreset:':mono',bold}
        ])}]};
      }
      redraw();project=(await archive.open(archive.pack())).doc;
      redraw();
      completeDeck();await document.fonts.ready;
    });
    const path=resolve(out,'fonts.pdf');
    await destination(ea,path);await p.evaluate(()=>printSlides());
    assert.equal(await p.evaluate(()=>$('status').textContent),'PDF 已保存。');
    const pdf=fs.readFileSync(path).toString('latin1');
    const faces=[...new Set([...pdf.matchAll(/\/FontName\s*\/([^\s/<]+)/g)].map(m=>m[1].replace(/^[A-Z]{6}\+/,'')))];
    console.log(faces);
    for(const family of ['NotoSerifSC','NotoSansSC','Inter','NotoSerif-','JetBrainsMono']){
      assert(faces.filter(x=>x.startsWith(family)).length>=2,family+' 400/700');
    }
    report.faces=faces;
    // Exercise the remaining system-preferred stacks separately from portable fonts.
    await p.evaluate(async()=>{
      for(const n of project.slides[0].elements.filter(n=>n.type==='text')){
        n.doc={fontSizePt:14,blocks:[{runs:[
          {type:'text',text:'楷体 D123 ',fontPreset:'kai:calibri'},
          {type:'text',text:'仿宋 E456 ',fontPreset:'fangsong:georgia'},
          {type:'text',text:'圆体 ',fontPreset:'round:sans'}
        ]}]};
      }
      redraw();completeDeck();await document.fonts.ready;
    });
    await destination(ea,resolve(out,'system-fonts.pdf'));await p.evaluate(()=>printSlides());
    assert.equal(await p.evaluate(()=>$('status').textContent),'PDF 已保存。');
  }
  await shortcuts(p);
  report[name]={choices:10,selection:true,painter:true,markdown:5,undo:true,mixed:true};
  console.log(name,report[name]);
}
async function run(){
  await desktop(null,(p,ea)=>fonts(p,'desktop',ea));
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true,viewport:{width:1600,height:980}});
      watch(p);await p.goto(pathToFileURL(resolve('dist/index.html')).href);
      await ready(p);await fonts(p,channel);
    }finally{await b.close()}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync(resolve(out,'type.json'),JSON.stringify({...report,errors,external},null,2));
}
run().catch(e=>{console.error(e);process.exitCode=1});
