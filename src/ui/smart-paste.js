'use strict';
function pastedCell(value,tabular=false){
  if(!tabular)return {blocks:value.split('\n').map(line=>rich(line).blocks[0])};
  const runs=tabularRuns(value);
  for(const r of runs){
    if(r.type!=='math')continue;
    try{renderMath(document.createElement('span'),r.latex)}
    catch{return rich(value)}
  }
  return {blocks:[{runs}]};
}
function paperFromPaste(data){
  const {kind}=data;
  const paper=makePaper(({table:10,math:7,list:4,text:5,images:1})[kind]);
  const block=k=>paper.blocks.find(b=>b.kind===k||b.type===k);
  const title=block('title');
  if(kind==='images'){
    const asset=data.asset;
    FigureModel.apply(block('image'),asset,data.source,data.trim);
    // A source filename is not an authored heading. Leave the full area for the image.
  }else if(kind==='table'){
    title.doc=rich('实验数据');
    const grid=block('table');
    Object.assign(grid,makeTable(grid,data.rows.length,data.aligns.length));
    grid.colAligns=data.aligns;
    grid.rows=data.rows.map(row=>row.map(value=>pastedCell(value,data.tabular)));
    TableLayout.fit(grid);
  }else if(kind==='math'){
    renderMath(document.createElement('span'),data.latex,true);
    title.doc=rich('公式推导');
    block('body').doc={blocks:[{runs:[{type:'math',displayMode:true,latex:data.latex}]},{runs:[]}],align:'center'};
  }else{
    if(!title&&data.title)paper.blocks.unshift({...makeBlock('title',220,28),doc:rich(data.title)});
    if(title)title.doc=rich(data.title||(kind==='list'?'要点':'说明'));
    block('body').doc={blocks:data.lines.map(t=>rich(t).blocks[0])};
    if(kind==='list')block('body').doc.listType=data.ordered?'number':'bullet';
  }
  return paper;
}
async function smartPaste(data){
  const page=slide(),before=selected,context=owner,field=editing;
  const key=uid();
  pending.set(key,true);
  try{
    const incoming=await data;
    if(page!==slide()||selected!==before||editing!==field||cropping||preview||isPresenting())return;
    if(field&&before?.type==='table'&&pasteTable(incoming.text||'',incoming.html))return;
    if(field&&(incoming.text||incoming.html)&&!/^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(incoming.text)){
      const value=incoming.text||decodeCell(incoming.html.replace(/<\/(?:div|p)>/gi,'<br>'));
      if(value){remember();insertText(value);return}
    
    }
    const parsed=parseClipboard(incoming);
    if(parsed.kind==='empty'||field&&parsed.kind!=='svg'&&parsed.kind!=='images')return;
    const images=parsed.kind==='svg'?[new File([requireValue(parsed.value)],'clipboard.svg',{type:'image/svg+xml'})]:incoming.files||[];
    if(images.length){
      if(['image','free-image'].includes(before?.type))return await replaceImage(before,images[0],'已粘贴替换图片');
      if(field){
        if(!context||context.type!=='card'||isLocked(context))return message('请先选中可编辑便签再插入图片。');
        return await replaceImage(context.blocks.find(b=>b.type==='image'),images[0],'图片已粘贴');
      }
    }
    if(fixedPage(page))return message('请在内容页粘贴便签。');
    const decoded=await Promise.all(images.map(file=>FigureLinks.decode(file)));
    const assets=decoded.map(x=>x.asset);
    if(page!==slide()||selected!==before||editing!==field)return;
    // Stage the whole batch, including all layout constraints, before history is updated.
    const copy=structuredClone(page);
    let last;
    const inputs=assets.length?decoded.map(x=>({kind:'images',...x})):[parsed];
    for(const input of inputs){
      const paper=paperFromPaste(input);
      paper.accent.slot=Object.keys(copy.cards).length%6;
      if(!Bento.insert(copy,paper,last||context||before))return message('当前页容纳不下，请分批粘贴或新建页面。');
      last=paper;
    }
    if(assets.length){
      await host.hydrate();
      if(page!==slide()||selected!==before||editing!==field)return;
      const all={...project.assets};
      for(const asset of assets)all[asset.id]=asset;
      archive.pack({...project,assets:all,slides:project.slides.map(s=>s===page?copy:s)});
    }
    clearEditing();
    record('','粘贴便签');
    for(const asset of assets)project.assets[asset.id]=asset;
    project.slides[current]=copy;
    paint(current);select(last);$('stage').focus({preventScroll:true});
    const what=assets.length?assets.length+' 张图片':parsed.kind==='table'?'表格（'+parsed.rows.length+'×'+parsed.aligns.length+'）':
      parsed.kind==='math'?'公式':parsed.kind==='list'?'列表':'文本';
    message('已自动识别'+what+'并创建便签',1200);
  }catch(err){message('未能粘贴，请检查剪贴板内容。'+(err instanceof Error?err.message:''))}
  finally{pending.delete(key)}
}
function bindSmartPaste(){
  let timer;
  const blocked=t=>cropping||preview||printing||dragging||isPresenting()||document.querySelector('dialog[open]')||
    t.closest?.('.meeting,#pages,input,select,textarea,[contenteditable=true]:not(.field)');
  document.addEventListener('keydown',e=>{
    if(!host.desktop||e.defaultPrevented||e.isComposing||e.shiftKey||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='v'||blocked(e.target))return;
    clearTimeout(timer);
    if(!editing){
      e.preventDefault();smartPaste(host.readClipboard());
    }else{
      const field=editing;
      timer=setTimeout(()=>{if(field===editing&&document.activeElement===field)smartPaste(host.readClipboard())},220);
    }
  });
  document.addEventListener('paste',e=>{
    clearTimeout(timer);
    if(e.defaultPrevented||blocked(e.target)||!e.clipboardData)return;
    const dt=e.clipboardData,text=dt.getData('text/plain'),html=dt.getData('text/html');
    const files=Array.from(dt.files).filter(f=>/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type));
    e.preventDefault();
    smartPaste({files,text,html});
  });
}
