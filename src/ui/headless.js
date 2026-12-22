'use strict';
// The isolated CLI window has no filesystem bridge. All payloads are data.
Object.assign(globalThis,{Headless:(()=>{
  const read=async bytes=>archive.open(Uint8Array.fromBase64(bytes));
  async function mediaFor(specs){
    const media=new Map();
    for(const s of specs)for(const c of s.cards||[]){
      if(!c.image&&!c.svg)continue;
      const src=sanitizeSvgSource(c.svg?'data:image/svg+xml;base64,'+new TextEncoder().encode(c.svg).toBase64():c.url);
      const img=new Image();img.src=frozenGraphic(src);
      await img.decode();
      const width=img.naturalWidth,height=img.naturalHeight;
      const asset=/** @type {any} */({id:uid(),width,height,src,filename:c.filename||'figure.svg',mimeType:src.slice(5,src.indexOf(';'))});
      if(c.autoTrim){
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
    if(['delete','reorder'].includes(action)){
      if(!Array.isArray(indices)||!indices.length||!indices.every(valid)||new Set(indices).size!==indices.length)throw Error('无效页号');
      if(action==='reorder'&&indices.length!==n||action==='delete'&&indices.length>=n)throw Error('页数不符');
      doc.slides=action==='delete'?doc.slides.filter((_,i)=>!indices.includes(i+1)):indices.map(i=>doc.slides[i-1]);
    }else if(action==='upsert'){
      if(index!=null&&!valid(index)&&index!==n+1)throw Error('无效页号');
      const added=await compile({slides:[spec]},doc);
      doc.slides[(index??n+1)-1]=added.slides[0];Object.assign(doc.assets,added.assets);
    }else if(action==='image'){
      if(!valid(index)||!Number.isInteger(cardIndex))throw Error('请指定页号和便签序号');
      const target=aiCards(doc.slides[index-1])[cardIndex-1]?.blocks.find(b=>b.type==='image');
      if(!target)throw Error('便签中没有图片框');
      const media=await mediaFor([{cards:[image]}]);
      aiImage(target,image,media);
      const {trim,...asset}=media.get(image);
      doc.assets[asset.id]=asset;
    }else throw Error('未知编辑操作');
  }
  function inspect(){
    const text=n=>({role:n.role||n.kind,verticalAlign:n.verticalAlign,text:plain(n.doc),formulas:n.doc?.blocks.flatMap(b=>b.runs.filter(r=>r.type==='math'))});
    return project.slides.map((s,i)=>({
      slideIndex:i+1,citation:plain(s.citation),layout:s.sourceTemplate,title:slideTitle(s),notes:s.notes||'',isBackup:!!s.isBackup,revealEnabled:!!s.revealEnabled,
      fields:s.elements.filter(n=>n.type==='text').map(text),
      cards:s.elements.filter(n=>n.type==='card').map(c=>({cardIndex:aiCards(s).indexOf(c)+1,step:c.revealStep,tinted:!!c.tinted,variant:c.variant,
        blocks:c.blocks.map(b=>{
          if(b.type==='table')return {highlightRows:b.highlightRows||[],verticalAlign:b.verticalAlign,table:b.rows.map(r=>r.map(plain))};
          if(b.type!=='image')return text(b);
          const a=project.assets[b.imageAssetId];
          return {image:a?.filename||null,width:a?.width,height:a?.height,crop:b.imageCrop,annotations:b.annotations};
        })}))
    }));
  }
  function diagnostics(){
    const issues=/** @type {any[]} */([]);
    pages.forEach((page,i)=>{
      check(page);
      const cards=[...page.querySelectorAll('.card')];
      const warn=(el,code,detail)=>issues.push({slideIndex:i+1,slideTitle:slideTitle(project.slides[i]),cardIndex:1+cards.indexOf(el.closest('.card')),
        severity:'warning',code,detail});
      for(const el of page.querySelectorAll('.overflow,.outside'))warn(el,'OVERFLOW',(el.getAttribute('aria-label')||'元素')+'超界，请缩短文字或拆页');
      for(const el of page.querySelectorAll('.field:not(.blank)')){
        const b=byCard(el),base=el.binding?.size;
        const min=FontFit.minimum(b?.role||b?.kind);
        if(base>min&&parseFloat(el.style.fontSize)<=min)warn(el,'FONT_AT_MIN_LIMIT','自动字号已达 '+min+' pt，请精简文字');
      }
      for(const el of page.querySelectorAll('.slot')){
        if(!project.assets[byCard(el).imageAssetId])warn(el,'MISSING_IMAGE','缺少实验图');
        else if(+el.dataset.short<56)warn(el,'IMAGE_TOO_SMALL','图幅短边仅 '+el.dataset.short+' pt');
      }
    });
    return issues;
  }
  async function load({bytes,input,template,edit,inspectOnly}){
    const original=bytes?await read(bytes):null;
    if(edit&&original?.kind==='template')throw Error('请先从模板新建文稿');
    const doc=original?original.doc:await compile(input,template?(await read(template)).doc:null);
    if(edit&&doc.slides.flatMap(allCards).some(b=>b.imageAssetId&&!doc.assets[b.imageAssetId]))throw Error('原稿含损坏或缺失的图片，请先在桌面版修复');
    if(edit)await modify(doc,edit);
    archive.validate(doc);
    project=doc;current=0;
    redraw();completeDeck();
    await host.hydrate();
    await Promise.all([...$('deck').querySelectorAll('img')].map(img=>img.decode()));
    await document.fonts.ready;AutoFit.flush();await document.fonts.ready;
    const slideCount=pages.length,backupSlideCount=doc.slides.filter(s=>s.isBackup).length;
    const issues=diagnostics();
    return {ok:!issues.some(x=>x.code==='OVERFLOW'),slideCount,mainSlideCount:slideCount-backupSlideCount,backupSlideCount,
      backups:doc.slides.map(s=>!!s.isBackup),diagnostics:issues,...(inspectOnly?{meta:doc.meta,surfacePreset:doc.theme.surface?.presetId||'apple-light',transition:doc.transition||'none',slides:inspect()}:{}),
      ...(input||edit?{encoded:archive.pack(doc).toBase64()}:{})};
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
  return {load,png,prepare,reset};
})()});
