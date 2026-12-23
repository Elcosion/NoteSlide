'use strict';
// The isolated CLI window has no filesystem bridge. All payloads are data.
Object.assign(globalThis,{Headless:(()=>{
  const read=async bytes=>archive.open(Uint8Array.fromBase64(bytes));
  const replacementWarnings=new Set();
  async function mediaFor(specs){
    const media=new Map();
    for(const s of specs)for(const c of [...s.cards||[],...s.freeElements||[],...(s.cards||[]).flatMap(c=>c.extraBlocks||[])]){
      if(!c.image&&!c.svg)continue;
      if(c.imageSource?.pdfPage!=null){
        c.pdfPage=c.imageSource.pdfPage;
        const pdf=await FigureLinks.pdfImage(Uint8Array.fromBase64(c.url.split(',')[1]),c.pdfPage);
        c.url=pdf.src;c.filename=c.filename.replace(/\.pdf$/i,'')+'-p'+c.pdfPage+'.png';
      }
      const src=sanitizeSvgSource(c.svg?'data:image/svg+xml;base64,'+new TextEncoder().encode(c.svg).toBase64():c.url);
      const img=new Image();img.src=frozenGraphic(src);
      await img.decode();
      const width=img.naturalWidth,height=img.naturalHeight;
      const asset=/** @type {any} */({id:uid(),width,height,src,filename:c.filename||'figure.svg',mimeType:src.slice(5,src.indexOf(';'))});
      if(c.autoTrim??!!c.pdfPage){
        const bounds={left:width,top:height,right:0,bottom:0};
        const tile=document.createElement('canvas');
        tile.width=Math.min(width,1536);tile.height=Math.min(height,1024);
        const ctx=requireValue(tile.getContext('2d',{willReadFrequently:true}));
        for(let y=0;y<height;y+=tile.height)for(let x=0;x<width;x+=tile.width){
          const w=Math.min(tile.width,width-x),h=Math.min(tile.height,height-y);
          ctx.clearRect(0,0,w,h);ctx.drawImage(img,x,y,w,h,0,0,w,h);
          extendInkBounds(bounds,ctx.getImageData(0,0,w,h),x,y);
        }
        asset.trim=trimmedCrop(bounds,cropBox(asset),asset,null);
      }
      media.set(c,asset);
    }
    return media;
  }
  async function compile(data,template){
    const media=await mediaFor(data.slides);
    return compileAI(data,{template,media,presets,makeBlock,makeTable,makePaper});
  }
  async function modify(doc,edit){
    const {action,index,indices,cardIndex,slide:spec,image}=edit,n=doc.slides.length;
    const valid=i=>Number.isInteger(i)&&i>=1&&i<=n;
    if(edit.patch&&action!=='append'&&!valid(index))throw Error('页号超界，请选择 1 至 '+n);
    if(action==='notes')doc.slides[index-1].notes=edit.notes;
    else if(action==='append'){
      const added=await compile({slides:edit.slides},doc);
      doc.slides.push(...added.slides);Object.assign(doc.assets,added.assets);
    }else if(['delete','reorder'].includes(action)){
      if(!Array.isArray(indices)||!indices.length||!indices.every(valid)||new Set(indices).size!==indices.length)throw Error('无效页号');
      if(action==='reorder'&&indices.length!==n||action==='delete'&&indices.length>=n)throw Error('页数不符');
      doc.slides=action==='delete'?doc.slides.filter((_,i)=>!indices.includes(i+1)):indices.map(i=>doc.slides[i-1]);
    }else if(action==='upsert'){
      if(index!=null&&!valid(index)&&index!==n+1)throw Error('无效页号');
      const added=await compile({slides:[spec]},doc);
      if(valid(index)){
        const previous=doc.slides[index-1];
        added.slides[0].id=previous.id;
        added.slides[0].slideKey??=previous.slideKey;
      }
      doc.slides[(index??n+1)-1]=added.slides[0];Object.assign(doc.assets,added.assets);
    }else if(action==='image'){
      if(!valid(index)||!Number.isInteger(cardIndex))throw Error('请指定页号和便签序号');
      const target=aiCards(doc.slides[index-1])[cardIndex-1]?.blocks.find(b=>b.type==='image');
      if(!target)throw Error('便签中没有图片框');
      const media=await mediaFor([{cards:[image]}]);
      if(FigureModel.ratio(doc.assets[target.imageAssetId],media.get(image)))replacementWarnings.add(target.id);
      aiImage(target,image,media);
      const {trim,...asset}=media.get(image);
      doc.assets[asset.id]=asset;
    }else AIEdit.apply(doc,edit);
  }
  function inspect(){
    const text=n=>({elementId:n.id,role:n.role||n.kind,verticalAlign:n.verticalAlign,text:plain(n.doc),formulas:n.doc?.blocks.flatMap(b=>b.runs.filter(r=>r.type==='math'))});
    return project.slides.map((s,i)=>({
      slideId:s.id,slideKey:s.slideKey,aiLock:s.aiLock,slideIndex:i+1,citation:plain(s.citation),layout:s.sourceTemplate,title:slideTitle(s),notes:s.notes||'',isBackup:!!s.isBackup,revealEnabled:Reveal.enabled(s),
      freeElements:s.freeElements?.map(n=>({...n,elementId:n.id,...(n.doc?text(n):{})})),
      fields:s.elements.filter(n=>n.type==='text').map(text),
      cards:s.elements.filter(n=>n.type==='card').map(c=>({cardId:c.id,cardKey:c.cardKey,aiLock:c.aiLock,cardIndex:aiCards(s).indexOf(c)+1,step:c.revealStep,tinted:!!c.tinted,variant:c.variant,
        blocks:c.blocks.map((b,j)=>{
          const info={elementId:b.id,blockIndex:j+1,type:b.type};
          if(b.type==='table')return {...info,striped:!!b.striped,hasHeaderRow:b.hasHeaderRow,merges:b.merges,colAligns:b.colAligns,highlightRows:b.highlightRows||[],verticalAlign:b.verticalAlign,table:b.rows.map(r=>r.map(plain))};
          if(b.type!=='image')return {...info,...text(b)};
          const a=project.assets[b.imageAssetId];
          return {...info,image:a?.filename||null,width:a?.width,height:a?.height,crop:b.imageCrop,annotations:b.annotations,magnifiers:b.magnifiers,linked:!!b.imageSource?.linked,pdfPage:b.imageSource?.pdfPage};
        })}))
    }));
  }
  const cache=new Map();
  async function diagnostics(){
    const issues=/** @type {any[]} */([]);
    const settings=[project.theme,project.typography,project.footer,project.logo,project.identity,project.meta,project.progressBar,project.slides.length];
    const last=new Map();
    for(const [i,page] of pages.entries()){
      const s=project.slides[i],start=issues.length;
      const assets=allCards(s).map(b=>project.assets[b.imageAssetId]).filter(Boolean);
      const key=await hash(new TextEncoder().encode(JSON.stringify([i,s,settings,assets,[...replacementWarnings]])));
      const hit=cache.get(key);
      let size=hit?.size;
      if(hit)issues.push(...hit.issues);
      else {
        check(page);
        const cards=aiCards(project.slides[i]);
        function warn(el,code,detail,action=undefined){
          const b=byCard(el),cell=el.closest('[data-row][data-col]');
          const isField=el.classList.contains('field');
          const currentChars=isField?Array.from(String(b?.doc?plain(b.doc):el.innerText).trim()).length:0;
          let overflowLines=0,maxCharsEstimate=currentChars;
          const actions={ASPECT_CHANGED:'review_crop_and_annotations',OVERFLOW:'move_inside_canvas',FONT_AT_MIN_LIMIT:'shorten_group_text',MISSING_IMAGE:'supply_image',IMAGE_TOO_SMALL:'enlarge_or_trim_image',TEXT_OVERFLOW:'trim_text_or_split_slide'};
          if(code==='TEXT_OVERFLOW'){
            const style=getComputedStyle(el),font=parseFloat(style.fontSize);
            const line=parseFloat(style.lineHeight)||font*1.25;
            overflowLines=Math.max(1,Math.ceil((el.scrollHeight-el.clientHeight-1)/line));
            const capacity=Math.min(el.clientHeight/Math.max(1,el.scrollHeight),el.clientWidth/Math.max(1,el.scrollWidth));
            maxCharsEstimate=Math.max(0,Math.floor(currentChars*capacity));
            detail+='（'+Number((font*.75).toFixed(1))+' pt）溢出约 '+overflowLines+' 行，建议精简至约 '+maxCharsEstimate+' 字以内或拆页';
          }
          issues.push({slideIndex:i+1,slideId:s.id,cardId:el.closest('.card')?.dataset.card??null,slideTitle:slideTitle(project.slides[i]),cardIndex:1+cards.findIndex(c=>c.id===el.closest('.card')?.dataset.card),
            elementId:b?.id,...(cell?{row:+cell.dataset.row+1,column:+cell.dataset.col+1}:{}),
            severity:'warning',code,overflowLines,currentChars,maxCharsEstimate,recommendedAction:action||actions[code],detail});
        }
        for(const el of page.querySelectorAll('.field.overflow'))warn(el,'TEXT_OVERFLOW',el.getAttribute('aria-label')||'正文');
        for(const el of page.querySelectorAll('.outside'))warn(el,'OVERFLOW','元素超出画布，请调小或移回页面');
        for(const el of page.querySelectorAll('.field:not(.blank)')){
          const b=byCard(el),base=el.binding?.size;
          const min=FontFit.minimum(b?.role||b?.kind);
          if(!el.classList.contains('overflow')&&base>min&&parseFloat(el.style.fontSize)<=min)warn(el,'FONT_AT_MIN_LIMIT','自动字号已达 '+min+' pt，请精简文字');
        }
        for(const el of page.querySelectorAll('.slot')){
          if(replacementWarnings.has(byCard(el).id))warn(el,'ASPECT_CHANGED',FigureModel.warning);
          if(!project.assets[byCard(el).imageAssetId])warn(el,'MISSING_IMAGE','缺少实验图');
          else if(+el.dataset.short<56)warn(el,'IMAGE_TOO_SMALL','图幅短边仅 '+el.dataset.short+' pt');
        }
        size=VisualCheck.checkPage(page,project,warn);
        if(cache.size>=256)cache.delete(cache.keys().next().value);
        cache.set(key,{size,issues:issues.slice(start)});
      }
      if(size){
        const prev=last.get(s.sourceTemplate);
        if(prev&&Math.abs(size-prev)>=3)issues.push({slideIndex:i+1,slideId:s.id,cardId:null,slideTitle:slideTitle(s),severity:'warning',code:'FONT_JUMP',recommendedAction:'match_body_font_size',detail:'同类页面正文字号从 '+prev.toFixed(1)+' pt 变为 '+size.toFixed(1)+' pt'});
        last.set(s.sourceTemplate,size);
      }
    }
    return issues;
  }
  async function measure(doc){
    project=doc;current=0;
    redraw();completeDeck();
    await host.hydrate();
    await Promise.all([...$('deck').querySelectorAll('img')].map(img=>img.decode()));
    await document.fonts.ready;AutoFit.flush();await document.fonts.ready;
    return diagnostics();
  }
  const hash=async data=>new Uint8Array(await crypto.subtle.digest('SHA-256',data)).toHex().slice(0,24);
  async function revision(raw){
    if(raw[0]!==80)return hash(raw);
    const files=archive.unzip(raw);
    const keys=Object.keys(files).filter(k=>k!=='manifest.json').sort();
    const sums=await Promise.all(keys.map(async k=>[k,await hash(files[k])]));
    return hash(new TextEncoder().encode(JSON.stringify(sums)));
  }
  let templateCache;
  async function readTemplate(bytes){
    if(!bytes)return null;
    if(templateCache?.bytes!==bytes)templateCache={bytes,doc:(await read(bytes)).doc};
    return structuredClone(templateCache.doc);
  }
  async function load({bytes,input,template,edit,inspectOnly,other,expected,dryRun,overwrite,allowDataChange,variant,renderMode}){
    replacementWarnings.clear();
    const raw=bytes?Uint8Array.fromBase64(bytes):null;
    const original=raw?await archive.open(raw):null;
    const prior=raw?await revision(raw):null;
    AIEdit.checkRevision(expected,prior);
    if(edit&&original?.kind==='template')throw Error('请先从模板新建文稿');
    let doc=original?original.doc:await compile(input,await readTemplate(template));
    const changed=edit&&!['snapshot','diff'].includes(edit.action);
    if(changed&&doc.slides.flatMap(allCards).some(b=>b.imageAssetId&&!doc.assets[b.imageAssetId]))throw Error('原稿含损坏或缺失的图片，请先在桌面版修复');
    if(overwrite)AIEdit.guard((await read(overwrite)).doc,doc,allowDataChange);
    // Resolve relative coordinates against the exact pre-edit Chromium layout.
    // Take the baseline afterwards so archive.patch ignores display-only reflow.
    if(edit?.action==='operations')await measure(structuredClone(doc));
    if(edit?.action==='operations'){
      // Rendering can migrate a title into contentTree. Preserve the author's
      // tree and aliases, borrowing only the geometry from the measured clone.
      const fields=s=>[...s.elements,...s.elements.flatMap(n=>n.blocks||[]),...(s.freeElements||[])];
      for(const [i,s] of doc.slides.entries()){
        const rects=new Map(fields(project.slides[i]).map(n=>[n.id,n.rect]));
        for(const n of fields(s))if(rects.has(n.id))n.rect=structuredClone(rects.get(n.id));
      }
    }
    const before=edit?structuredClone(doc):null;
    const extra=/** @type {any} */({});
    if(other){
      const comparison=await read(other);
      if(comparison.kind==='template')throw Error('需要文稿');
      if(edit.action==='restore')doc=comparison.doc;
      else extra.changes=DeckDiff.compare(before,comparison.doc);
    }else if(edit?.action==='operations'){
      const req=edit.request;
      const tx=await AITransactions.apply(doc,req,LiveEditor.measurementContext(req.operations));
      doc=tx.doc;extra.operations=tx.changes;extra.skipped=tx.skipped;
    }else if(edit?.action==='fix'){
      extra.beforeDiagnostics=await measure(structuredClone(doc));
      extra.repairs=await repairLayout(doc,scanMargins);
    }else if(changed){
      AIEdit.resolve(doc,edit);
      await modify(doc,edit);
    }
    archive.validate(doc);
    if(changed){
      AIEdit.guard(before,doc,allowDataChange,edit.request?.respectManualOverrides!==false);
      extra.changes=DeckDiff.compare(before,doc);
    }
    if(input&&dryRun)extra.changes=doc.slides.map((s,i)=>({slideIndex:i+1,slideId:s.id,kind:'added'}));
    // Serialize before layout, which computes transient rects and weights.
    const packed=input?archive.pack(doc):!changed?null:edit.action==='restore'?archive.pack(doc):
      edit.patch?await archive.patch(raw,doc,edit):await archive.patch(raw,doc,{action:'atomic',before});
    const deckRevision=packed?await revision(packed):prior;
    if(variant!=null||renderMode&&doc.activeVariantId){
      const view=VariantOrder.projectDeck(doc,variant??doc.activeVariantId);
      doc={...view,footer:Privacy.subset(doc,view.slides).footer};
    }
    const issues=await measure(doc);
    const slideCount=pages.length,backupSlideCount=doc.slides.filter(s=>s.isBackup).length;
    return {ok:!issues.some(x=>x.code.endsWith('OVERFLOW')),slideCount,mainSlideCount:slideCount-backupSlideCount,backupSlideCount,
      deckRevision,...(changed?{previousRevision:prior}:{}),...extra,
      backups:doc.slides.map(s=>!!s.isBackup),diagnostics:issues,...(inspectOnly?{variants:doc.variants||[],activeVariantId:doc.activeVariantId??null,aiGuard:doc.aiGuard,meta:doc.meta,surfacePreset:doc.theme.surface?.presetId||'apple-light',transition:doc.transition||'none',slides:inspect()}:{}),
      ...(packed&&!dryRun?{encoded:packed.toBase64()}:{})};
  }
  async function contact({indices,cols,width,warnings}){
    const h=Math.round(width*9/16),gap=Math.max(14,Math.round(width*.045)),stripe=Math.max(26,Math.round(width*.076));
    const stride=h+stripe+gap,canvas=document.createElement('canvas');
    const w=(width+gap)*cols+gap,height=stride*Math.ceil(indices.length/cols)+gap;
    if(height>30000||w*height>64000000)throw Error('拼图过大，请减小 --thumb-width 或使用 --slides 分段');
    canvas.width=w;canvas.height=height;
    const ctx=requireValue(canvas.getContext('2d',{alpha:false}));
    ctx.fillStyle='#F2F2F5';ctx.fillRect(0,0,w,height);
    ctx.imageSmoothingQuality='high';
    let backup=0;
    const labels=project.slides.map((s,i)=>s.isBackup?'B'+(++backup):String(i+1).padStart(2,'0'));
    for(const [pos,i] of indices.entries()){
      const x=gap+pos%cols*(width+gap),y=gap+Math.floor(pos/cols)*stride;
      const blob=await rasterSlide(i,Math.max(.75,width/960),null,{sheet:cleanSheet(i),original:pages[i],project,host,nodeEl,css:globalThis.cliStyleSheet,review:true});
      const bitmap=await createImageBitmap(blob);
      ctx.save();ctx.shadowColor='rgba(18,24,42,.17)';ctx.shadowBlur=gap*.6;ctx.shadowOffsetY=gap*.18;
      ctx.drawImage(bitmap,x,y+stripe,width,h);
      bitmap.close();ctx.restore();
      const label=labels[i],issue=warnings.includes(i);
      ctx.font='bold '+Math.round(stripe*.53)+'px Arial';
      ctx.fillStyle=issue?'#BA3B26':label.startsWith('B')?'#5856A6':'#20232B';
      const badge=Math.ceil(ctx.measureText(label).width+stripe*.75);
      ctx.beginPath();ctx.roundRect(x,y,badge,stripe*.8,stripe*.24);ctx.fill();
      ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,x+badge/2,y+stripe*.42);
      if(issue){ctx.fillStyle='#BA3B26';ctx.fillText('!',x+badge+stripe*.4,y+stripe*.42)}
    }
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    canvas.width=canvas.height=0;
    if(!blob)throw Error('拼图失败，请减小 --thumb-width');
    return new Uint8Array(await blob.arrayBuffer()).toBase64();
  }
  async function png(index,scale){
    return new Uint8Array(await (await PNGExport.raster(index,scale,null)).arrayBuffer()).toBase64();
  }
  let undo=/** @type {Array<()=>void>} */([]);
  async function prepare(indices,notes){
    activeElement().blur();clearEditing();
    for(const i of indices)for(const img of pages[i].querySelectorAll('.picture img,.pageLogo img'))await prepareImage(img,undo,project,byCard);
    if(notes)await buildHandout(undo,{...project,slides:indices.map(i=>project.slides[i])},i=>cleanSheet(indices[i]));
    await document.fonts.ready;
  }
  function reset(){for(const fn of undo)fn();undo=[]}
  return {markdown:dir=>MarkdownExport.files(project,dir,storage.source),compile,load,contact,png,prepare,reset};
})()});
