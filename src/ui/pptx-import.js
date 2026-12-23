'use strict';
async function importedPowerPoint(bytes,mode,trim,title){
  const reader=await loadPptxImporter();
  const {input,stats,variants}=reader.parse(bytes,fflate,b=>b.toBase64(),mode,trim);
  input.meta={title,meetingAndDate:''};
  const spec=structuredClone(input);
  const doc=reader.style(await globalThis.Headless.compile(spec,null),spec);
  archive.validate(doc);
  return {doc,stats,variants};
}
async function pptxImportBytes(encoded,options){
  const {doc,stats}=await importedPowerPoint(Uint8Array.fromBase64(encoded),options.mode,options.trim,options.title);
  return {encoded:archive.pack(doc).toBase64(),stats};
}
// Source geometry is scoped to this import tab, never copied into a shared archive.
const importSessions=new WeakMap();
/** @type {()=>object|null} */
let importSession=()=>null;
function importSource(){
  const tab=importSession();
  return tab&&importSessions.get(tab)?.get(slide().id);
}
async function pptxPageVariant(source,mode){
  const spec={slides:[structuredClone(source[mode==='bitmap'?'native':mode])]};
  const reader=await loadPptxImporter();
  const doc=reader.style(await globalThis.Headless.compile(spec,null),spec);
  if(mode!=='bitmap')return doc;
  const original=document.createElement('article');
  original.className='sheet active';
  doc.slides[0].hideFooter=true;
  render(original,doc.slides[0],0,doc);
  const sheet=/** @type {HTMLElement} */ (original.cloneNode(true));
  sheet.querySelectorAll('.editOnly,.badge,.emptyImage,button').forEach(el=>el.remove());
  const css=host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n');
  const url=await asDataURL(await rasterSlide(0,2,null,{sheet,original,project:doc,host,nodeEl,css,review:true}));
  const frame={type:'free-image',rect:{x:0,y:0,w:960,h:540},image:'page.png',filename:'page.png',url,radiusPt:0};
  return globalThis.Headless.compile({slides:[{layout:'blank',hideTitle:true,freeElements:[frame]}]},null);
}
const pendingChoice=new WeakSet();
function registerPowerPoint(active,doc,variants,mode){
  const records=new Map();
  doc.slides.forEach((s,i)=>{
    s.pptxMode=mode;
    const original=variants[i],originals=new Map();
    if(mode==='native')s.freeElements?.forEach((n,j)=>originals.set(n.id,original.native.freeElements[j]));
    records.set(s.id,{...original,edits:new Map(),originals});
  });
  importSessions.set(active,records);
}
async function openPowerPoint(name,bytes,open){
  const notice=PptxSession.warning(name,bytes.byteLength);
  if(notice)return message(notice);
  const {doc,variants,stats}=await importedPowerPoint(new Uint8Array(bytes),'native',false,name.replace(/\.pptx$/i,''));
  await open(doc);
  const tab=importSession();
  registerPowerPoint(tab,doc,variants,'native');
  pendingChoice.add(tab);
  updateLayoutPanel();
  if(stats.warnings.length)message('已按原位置打开。'+stats.warnings[0]+'，请对照原稿。');
}
function syncPowerPointChoice(){
  const active=importSession(),sources=active&&importSessions.get(active);
  $('powerPointChoice').hidden=!pendingChoice.has(active);
  if($('powerPointChoice').hidden)return;
  const btn=/** @type {HTMLButtonElement} */($('organizeSlide'));
  btn.disabled=!sources?.has(slide().id)||slide().pptxMode==='bento';
  btn.title=btn.disabled?'本页已整理或为后来添加的页面':'保留页码、备注及其他页面';
}
async function arrangePowerPoint(page,source){
  const items=PptxSession.nativeItems(page,source);
  // Mixed pages already have authored card layouts. Do not discard them.
  if(page.bento||items.some(item=>!item.rich&&!item.table&&!project.assets[item.image]))return null;
  const reader=await loadPptxImporter(),arranged=reader.arrange(items,()=>{});
  if(arranged.freeElements)return null;
  const spec={slides:[arranged]},media=new Map();
  for(const card of arranged.cards)if(card.image)media.set(card,project.assets[card.image]);
  const doc=reader.style(compileAI(spec,{template:null,media,presets,makeBlock,makeTable,makePaper}),spec);
  const cards=aiCards(doc.slides[0]);
  for(const [i,item] of arranged.cards.entries()){
    if(!item.owner)continue;
    const block=cards[i]?.blocks.find(b=>b.type===(item.image?'image':'table'));
    if(!block)throw Error('未能完整保留对象，已取消整理。');
    if(item.image){
      for(const key of ['compareSplit','imageSource','compareAssetId','imageTransform','imageCrop','annotations','plotBox','axisCalibration','magnifiers']){
        if(item.owner[key]!=null)block[key]=structuredClone(item.owner[key]);
      }
      if(block.compareAssetId)doc.assets[block.compareAssetId]=project.assets[block.compareAssetId];
    }else Object.assign(block,structuredClone(item.owner),{id:block.id,rect:block.rect});
  }
  return doc;
}
function convertPowerPoint(mode,all=false){
  const active=importSession(),sources=active&&importSessions.get(active);
  if(!sources||!host.idle())return updateLayoutPanel();
  const selection=all?project.slides.slice():[slide()];
  host.run(async()=>{
    $('importMode').disabled=true;
    try{
      const pending=[];
      let skipped=0;
      for(const old of selection){
        const source=sources.get(old.id);
        if(!source||old.pptxMode===mode)continue;
        const doc=source.edits.get(mode)||(mode==='bento'&&old.pptxMode==='native'?
          await arrangePowerPoint(old,source):await pptxPageVariant(source,mode));
        if(!doc){skipped++;continue}
        pending.push({old,source,doc,fresh:PptxSession.restore(old,mode,doc)});
      }
      if(active!==importSession()||pending.some(v=>!project.slides.includes(v.old)))return;
      if(pending.length)mutate(()=>{
        for(const {old,source,doc,fresh} of pending){
          source.edits.set(old.pptxMode,PptxSession.snapshot(old,project.assets));
          Object.assign(project.assets,doc.assets);
          project.slides[project.slides.indexOf(old)]=fresh;
        }
      },all?'全稿智能重排':'切换本页导入方式');
      if(skipped)message(skipped+' 页已有混合布局、空图片或图表过多，已保留原排版。');
      else if(all||selection.length===project.slides.length)pendingChoice.delete(active);
    }finally{$('importMode').disabled=false;updateLayoutPanel()}
  });
}
function bindPptxImport(hide,open,active){
  importSession=active;
  $('importMode').onchange=()=>convertPowerPoint($('importMode').value);
  $('organizeSlide').onclick=()=>convertPowerPoint('bento');
  $('organizeDeck').onclick=()=>convertPowerPoint('bento',true);
  $('keepNative').onclick=()=>{pendingChoice.delete(active());syncPowerPointChoice()};
  const input=document.createElement('input');
  input.type='file';input.accept='.pptx';input.id='importPowerPointFile';input.hidden=true;
  document.body.append(input);
  $('importPptx').onclick=()=>{hide();input.click()};
  input.onchange=()=>{
    const file=input.files?.[0];input.value='';
    if(!file)return;
    if(!/\.pptx$/i.test(file.name)||file.size>256*1024*1024)return message('请选择不超过 256 MiB 的 .pptx 文件。');
    const dialog=element(document.body,'dialog');
    dialog.id='pptxMode';dialog.style.width='410px';
    dialog.onclose=()=>dialog.remove();
    element(dialog,'h2','','导入 PowerPoint');
    const title=element(dialog,'p','',file.name);
    title.style.cssText='margin:10px 0 16px;overflow-wrap:anywhere;color:var(--muted)';
    const options=element(dialog,'div');
    for(const [value,label,desc] of [
      ['bento','智能 Bento 重排','根据图表和正文重新组织便签，适合统一版式。'],
      ['native','原生转换','保留图文与表格的相对位置，转换为自由层对象。']
    ]){
      const row=element(options,'label');
      row.style.cssText='display:block;cursor:pointer;padding:12px;margin-bottom:8px;border-radius:12px;background:var(--soft)';
      const radio=element(row,'input');
      radio.type='radio';radio.name='mode';radio.value=value;radio.checked=value==='bento';
      element(row,'strong','',' '+label);
      const detail=element(row,'div','',desc);
      detail.style.cssText='color:var(--muted);font-size:12px;line-height:1.5;margin:5px 0 0 20px';
    }
    const line=element(dialog,'label'),trim=element(line,'input');
    trim.type='checkbox';trim.id='pptxTrim';element(line,'span','',' 自动去除图片白边');
    const actions=element(dialog,'div','dialogActions');
    button(actions,'','取消','取消',()=>dialog.close());
    button(actions,'startPptxImport','导入演示','导入',()=>{
      const mode=options.querySelector(':checked').value;
      dialog.close();
      host.run(async()=>{
        const {doc,stats,variants}=await importedPowerPoint(new Uint8Array(await file.arrayBuffer()),mode,trim.checked,file.name.replace(/\.pptx$/i,''));
        for(const page of doc.slides)page.pptxMode=mode;
        await open(doc);
        registerPowerPoint(active(),doc,variants,mode);
        updateLayoutPanel();
        const summary=stats.slides+' 页 · '+stats.textBoxes+' 个文本框 · '+stats.images+' 张图片 · '+stats.tables+' 个表格 · '+stats.notes+' 页备注。已剥离 '+stats.footers+' 处页脚、日期或页码。';
        const result=element(document.body,'dialog');
        result.id='pptxReport';result.style.width='430px';
        result.onclose=()=>result.remove();
        element(result,'h2','','导入完成 · 保真度报告');
        element(result,'p','',summary);
        const list=element(result,'div');
        list.style.cssText='margin-top:12px;color:var(--muted);line-height:1.65;max-height:38vh;overflow:auto';
        element(list,'p','','本次导入期间，可在右栏切换本页的智能 Bento、自由层或底图。底图按已解析的图文生成，复杂图形请对照原稿。');
        for(const warning of stats.warnings){
          const i=Number(warning.match(/^第 (\d+) 页/)?.[1])-1;
          if(!pages[i])element(list,'div','',warning);
          else button(list,'','查看此页',warning,()=>{result.close();go(i)});
        }
        button(element(result,'div','dialogActions'),'','知道了','知道了',()=>result.close()).className='primary';
        result.showModal();
      });
    }).className='primary';
    dialog.showModal();
  };
}
