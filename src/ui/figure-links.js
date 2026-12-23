'use strict';
/** @type {any} */
const pdfLibrary=async()=>(await loadLocalModule('pdf-read'))();
const FigureLinks=(()=>{
  const api=window.noteSlideHost;
  let timer,revision=0,bar,documentSeen;
  function dialog(title){
    const d=document.createElement('dialog');d.className='figureDialog editOnly';
    const head=element(d,'header');element(head,'strong','',title);
    button(head,'','取消','取消',()=>d.close());
    document.body.append(d);
    d.addEventListener('close',()=>d.remove(),{once:true});
    return d;
  }
  // Choose the sample grid from the ink, not just the PDF's paper size.
  // A small plot on a large sheet may occupy almost the entire slide after trim.
  async function printScale(page,base,placement){
    const {width:w,height:h}=base;
    let inkW=w,inkH=h;
    if(placement){
      inkW*=placement.fractionX;inkH*=placement.fractionY;
    }else{
      const probe=page.getViewport({scale:768/Math.max(w,h)});
      const c=document.createElement('canvas');
      c.width=Math.ceil(probe.width);c.height=Math.ceil(probe.height);
      const ctx=requireValue(c.getContext('2d',{willReadFrequently:true}));
      try{
        await page.render({canvasContext:ctx,viewport:probe,background:'#fff'}).promise;
        const bounds={left:c.width,top:c.height,right:0,bottom:0};
        extendInkBounds(bounds,ctx.getImageData(0,0,c.width,c.height),0,0);
        if(bounds.right>bounds.left&&bounds.bottom>bounds.top){
          inkW=(bounds.right-bounds.left)/probe.scale;
          inkH=(bounds.bottom-bounds.top)/probe.scale;
        }
      }finally{c.width=c.height=0}
    }
    const fill=Math.min((placement?.width||960)/inkW,(placement?.height||540)/inkH);
    // A little headroom for device pixel rounding and the four-pixel trim margin.
    const desired=Math.max(450,fill*465)/72;
    return Math.min(desired,Math.sqrt(47900000/(w*h)),16383/Math.max(w,h));
  }
  /** @typedef {{width:number,height:number,fractionX:number,fractionY:number}} PdfPlacement */
  /** @param {PdfPlacement|null} [placement] */
  async function renderPage(doc,index,thumbnail=false,placement=null){
    const page=await doc.getPage(index);
    const base=page.getViewport({scale:1});
    const viewport=page.getViewport({scale:thumbnail?180/base.width:await printScale(page,base,placement)});
    if(viewport.width*viewport.height>48000000||Math.max(viewport.width,viewport.height)>16384)throw Error('PDF 图幅过大，请先缩小纸张尺寸');
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(viewport.width-1e-7);canvas.height=Math.ceil(viewport.height-1e-7);
    try{
      await page.render({canvasContext:canvas.getContext('2d'),viewport,background:'#fff'}).promise;
      return canvas.toDataURL('image/png');
    }finally{canvas.width=canvas.height=0;page.cleanup()}
  }
  async function pickPage(doc){
    const d=dialog('选择科研图所在页');
    const grid=element(d,'div','figurePages');
    let chosen=0,task;
    function choose(i){chosen=i;d.close()}
    const done=new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));
    d.showModal();
    const pageButtons=Array.from({length:doc.numPages},(_,i)=>{
      const b=button(grid,'','第 '+(i+1)+' 页',String(i+1),()=>choose(i+1));
      return b;
    });
    async function fill(){
      for(const [i,b] of pageButtons.entries()){
        if(!d.open)return;
        const img=document.createElement('img');img.alt='';
        try{img.src=await renderPage(doc,i+1,true);b.prepend(img)}catch{b.disabled=true}
      }
    }
    task=fill();await done;await task;
    if(!chosen)throw Error('已取消 PDF 导入');
    return chosen;
  }
  /** @param {PdfPlacement|null} [placement] */
  async function pdfImage(bytes,pageNumber=0,placement=null){
    const job=(await pdfLibrary()).getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,
      useSystemFonts:true,disableAutoFetch:true,disableStream:true,disableRange:true,verbosity:0});
    job.onPassword=()=>{void job.destroy()};
    try{
      const doc=await job.promise;
      const page=pageNumber===0?(doc.numPages===1?1:await pickPage(doc)):pageNumber;
      if(!Number.isSafeInteger(page)||page<1||page>doc.numPages)throw Error('PDF 仅有 '+doc.numPages+' 页，请检查页码');
      return {src:await renderPage(doc,page,false,placement),page};
    }finally{await job.destroy()}
  }
  // Re-render old or heavily zoomed linked plots only when the source still
  // matches the saved digest. Never store the entire external PDF in a deck.
  async function printSource(img,card,asset){
    const src=card.imageSource,slot=img.closest('.slot');
    if(!api?.figureFile||!src?.linked||!src.pdfPage||!src.localPath||!src.fileHash||
        !slot?.dataset.box||img.dataset.compare||asset.mimeType!=='image/png')return img;
    const [,,w,h]=slot.dataset.box.split(',').map(Number),z=card.imageTransform?.zoom||1;
    const crop=cropBox(asset,card.imageCrop);
    if(Math.max(crop.width/w,crop.height/h)*72/z>=450)return img;
    try{
      const {localPath,fileHash,pdfPage}=src;
      const check=await api.figureFile('check',localPath,fileHash);
      if(!check||check.changed)return img;
      const read=await api.figureFile('read',localPath,fileHash);
      if(read?.source.fileHash!==fileHash||read.type!=='application/pdf')return img;
      const rendered=await pdfImage(new Uint8Array(read.bytes),pdfPage,{width:w*z,height:h*z,
        fractionX:crop.width/asset.width,fractionY:crop.height/asset.height});
      const hi=new Image();hi.src=rendered.src;await hi.decode();
      return hi.naturalWidth>asset.width&&hi.naturalHeight>asset.height?hi:img;
    }catch{return img}
  }
  async function decode(file,known=null){
    const source=known||await api?.figureSource?.(file);
    const pdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
    const type=pdf?'image/png':file.type||({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml'})[file.name.split('.').at(-1).toLowerCase()];
    if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(type))throw Error('请选择 PNG、JPG、WebP、SVG 或 PDF 文件');
    let src,sourcePdfPage,filename=file.name;
    if(pdf){
      const result=await pdfImage(new Uint8Array(await file.arrayBuffer()),source?.pdfPage);
      sourcePdfPage=result.page;
      if(source)source.pdfPage=result.page;
      filename=file.name.replace(/\.pdf$/i,'')+'-p'+result.page+'.png';
      src=result.src;
    }else src=sanitizeSvgSource(await asDataURL(file.type?file:new Blob([file],{type})));
    const img=new Image();img.src=frozenGraphic(src);await img.decode();
    const asset={id:uid(),src,filename,sourcePdfPage,mimeType:type,width:img.naturalWidth,height:img.naturalHeight};
    return {asset,source,trim:pdf?await scanMargins(asset):null};
  }
  function options(){
    const d=dialog('替换实验图'),row=element(d,'div','keepFigure');
    const inputs=['保留裁切','保留缩放','保留标注'].map(t=>{
      const label=element(row,'label'),el=document.createElement('input');el.type='checkbox';el.checked=true;
      label.append(el,t);return el;
    });
    button(d,'','替换原图','替换原图',()=>d.close('ok')).className='figureConfirm';
    d.showModal();
    return new Promise(resolve=>d.addEventListener('close',()=>resolve(d.returnValue==='ok'?
      {crop:inputs[0].checked,zoom:inputs[1].checked,annotations:inputs[2].checked}:null),{once:true}));
  }
  function dismiss(){bar?.remove();bar=null}
  function banner(text){
    dismiss();bar=element(document.body,'aside','figureToast editOnly');
    element(bar,'span','',text);return bar;
  }
  function warn(block){
    const b=banner(FigureModel.warning);
    button(b,'','重置裁切','重置裁切',()=>{
      const index=project.slides.findIndex(s=>allCards(s).includes(block));
      if(index>=0&&!isLocked(block)){
        record('','重置裁切');delete block.imageCrop;paint(index);
      }
      dismiss();
    });
    button(b,'','关闭提示','知道了',dismiss);
  }
  function linked(doc){
    return doc.slides.flatMap((s,i)=>[...allElements(s),...(s.freeElements||[])].flatMap(n=>
      n.locked?[]:(n.type==='card'?n.blocks:[n]).filter(b=>!b.locked&&b.imageSource?.linked&&b.imageSource.localPath)
        .map(block=>({block,i,source:block.imageSource}))));
  }
  async function update(list,data=[]){
    dismiss();if(!host.idle()||preview)return;
    const doc=project;
    const result=await host.run(async()=>{
      const staged=/** @type {any[]} */([]),cache=new Map(),decoded=new Map();
      for(const item of list){
        const {source,block}=item,key=source.localPath;
        if(block.imageSource!==source||!allCards(doc.slides[item.i]).includes(block)||isLocked(block))continue;
        if(!cache.has(key))cache.set(key,await api?.figureFile('read',key,source.fileHash));
        const read=cache.get(key);
        if(!read||!FigureModel.changed(source,read.source))continue;
        const slot=key+'#'+(source.pdfPage||1);
        if(!decoded.has(slot))decoded.set(slot,await decode(new File([read.bytes],read.name,{type:read.type}),{...read.source,pdfPage:source.pdfPage}));
        staged.push({...item,next:decoded.get(slot)});
      }
      if(doc!==project||!staged.length&&!data.length)return false;
      const assets=new Map(Object.values(doc.assets).map(a=>[a.id,a]));
      for(const {next} of staged)assets.set(next.asset.id,next.asset);
      if([...assets.values()].reduce((sum,a)=>sum+a.src.length*.75,0)>256*1024*1024){
        const replacing=new Set(staged.map(({block})=>block));
        const ids=new Set(doc.slides.flatMap(allCards).flatMap(n=>[!replacing.has(n)&&n.imageAssetId,n.compareAssetId]).filter(Boolean));
        ids.add(doc.logo?.assetId);ids.add(doc.identity?.secondaryAssetId);for(const {next} of staged)ids.add(next.asset.id);
        if([...ids].reduce((sum,id)=>sum+(assets.get(id)?.src.length||0)*.75,0)>256*1024*1024)throw Error('刷新后的图片总量超过 256 MiB，请分批处理');
      }
      const diff=staged.filter(({block,next})=>FigureModel.ratio(doc.assets[block.imageAssetId],next.asset));
      record('','刷新关联素材');
      DataLinks.apply(data);
      for(const {block,next} of staged){
        doc.assets[next.asset.id]=next.asset;
        FigureModel.apply(block,next.asset,next.source,next.trim);
      }
      sweep();redraw(selected?.id);
      message(data.length?DataLinks.notice(data):'已刷新 '+staged.length+' 张实验图'+(staged.length<list.length?'，其余沿用嵌入副本':''));
      if(diff.length)warn(diff[0].block);
      return true;
    });
    if(result===false)message('未刷新，原图未变化或不可用。已保留嵌入副本。');
  }
  async function check(manual=false){
    if(!api?.figureFile||!project||preview||isPresenting())return;
    const doc=project,id=++revision,list=linked(doc),seen=new Map(),updates=/** @type {any[]} */([]);
    for(const item of list){
      const s=item.source,k=s.localPath+'|'+s.fileHash;
      if(!seen.has(k))seen.set(k,await api.figureFile('check',s.localPath,s.fileHash).catch(()=>null));
      if(id!==revision||doc!==project)return;
      if(seen.get(k)?.changed)updates.push(item);
    }
    const changed=await DataLinks.changes(doc);
    if(id!==revision||doc!==project)return;
    if(!updates.length&&!changed.length){
      if(bar?.dataset.updates)dismiss();
      if(manual)message('没有可用的更新，缺失文件继续使用嵌入副本');
      return;
    }
    const b=banner('关联素材已更新 · '+updates.length+' 张图 / '+changed.length+' 项数据');
    b.dataset.updates='true';
    const review=async()=>{
      if(doc!==project||!host.idle())return;
      const d=dialog('关联素材已更新');
      const status=element(d,'p','','正在核对外部数据…');
      d.showModal();
      for(const {source,i} of updates)element(d,'p','','第 '+(i+1)+' 页 · '+source.localPath+(source.pdfPage?' · PDF 第 '+source.pdfPage+' 页':''));
      const data=await DataLinks.stage(changed,d);
      status.textContent=data.length?'确认后仅更新数据，保留已有表格样式。':'';
      button(d,'','全部刷新','全部刷新',()=>{d.close();if(doc===project)void update(updates,data)}).className='figureConfirm';
    };
    button(b,'','查看列表','查看差异',review);
    button(b,'','全部刷新','全部刷新',()=>changed.length?review():update(updates));
    button(b,'','忽略','忽略',dismiss);
  }
  function schedule(){
    if(!api?.figureFile)return;
    if(documentSeen!==project){documentSeen=project;dismiss();revision++}
    clearTimeout(timer);timer=setTimeout(()=>check(),400);
  }
  function bind(){
    DataLinks.bind();
    $('checkFigures').hidden=!api?.figureFile;
    $('checkFigures').onclick=()=>check(true);
    window.addEventListener('focus',schedule);
    const toggle=button($('images'),'figureSource','原图链接','',()=>{
      if(!selected?.imageSource||isLocked(selected))return;
      record('','原图链接');selected.imageSource.linked=!selected.imageSource.linked;paint(current);
    });
    toggle.hidden=true;
  }
  function sync(block){
    const el=$('figureSource');if(!el)return;
    el.hidden=!api?.figureFile||!block?.imageSource?.localPath;
    if(!el.hidden){el.textContent=block.imageSource.linked?'已链接原图 · 暂停':'恢复原图链接';el.title=block.imageSource.localPath}
  }
  return {warn,bind,sync,check,schedule,decode,pdfImage,printSource,options,refresh:block=>update(linked(project).filter(n=>n.block===block))};
})();
