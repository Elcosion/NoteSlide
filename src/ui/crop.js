
'use strict';
let cropping;
function startCrop(card){
  if(!card||isLocked(card)||preview||cropping) return;
  const a=project.assets[card.imageAssetId],area=[...pages[current].querySelectorAll('.slot')].find(el=>byCard(el)===card);
  if(!a||!area) return;
  select(card);clearEditing();activeElement().blur();
  const crop={...(card.imageCrop||fullCrop())};
  const layer=box(area,'cropLayer editOnly',fitRect(area,a.width,a.height));
  const img=element(layer,'img');img.src=a.src;img.draggable=false;
  const mask=element(layer,'div','cropMask'),edge=element(layer,'div','cropEdge');
  const bar=element(area,'div','cropBar editOnly');
  button(bar,'stopCrop','取消裁切','取消',()=>finishCrop(false));
  button(bar,'applyCrop','完成裁切','完成裁切',()=>finishCrop(true));
  const view={...(card.imageTransform||original())};
  cropping={crop,area,card,view};showQuick();
  document.body.classList.add('cropping');
  area.classList.add('cutting');
  area.closest('.card')?.classList.add('cropParent');
  layer.style.setProperty('--crop-hit',Math.max(15,16*960/pages[current].getBoundingClientRect().width)+'pt');
  function refresh(){
    for(const side in crop) edge.style[side]=100*crop[side]+'%';
    mask.style.clipPath='polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+
      [[crop.left,crop.top],[1-crop.right,crop.top],[1-crop.right,1-crop.bottom],[crop.left,1-crop.bottom],[crop.left,crop.top]]
        .map(([x,y])=>100*x+'% '+100*y+'%').join(',')+')';
  }
  refresh();
  edge.title='拖动平移取景范围，拖动边角裁切';
  edge.onpointerdown=e=>{
    if(e.button||e.target!==edge)return;
    e.preventDefault();e.stopPropagation();
    const start={...crop},t={...view},r=layer.getBoundingClientRect();
    edge.setPointerCapture(e.pointerId);
    edge.onpointermove=ev=>{
      if(ev.pointerId!==e.pointerId)return;
      host.cropPending(true);
      if(t.zoom>1){
        const limit=(t.zoom-1)*50,box=area.getBoundingClientRect();
        view.offsetX=clamp(t.offsetX+(ev.clientX-e.clientX)*100/box.width,-limit,limit);
        view.offsetY=clamp(t.offsetY+(ev.clientY-e.clientY)*100/box.height,-limit,limit);
        img.style.transform='translate('+view.offsetX+'%,'+view.offsetY+'%) scale('+view.zoom+')';
        layer.style.overflow='hidden';
      }else{
        const dx=clamp((ev.clientX-e.clientX)/r.width,-start.left,start.right);
        const dy=clamp((ev.clientY-e.clientY)/r.height,-start.top,start.bottom);
        crop.left=start.left+dx;crop.right=start.right-dx;
        crop.top=start.top+dy;crop.bottom=start.bottom-dy;
        refresh();FigureSuite.previewCrop(card,crop);
      }
    };
    edge.onlostpointercapture=()=>edge.onpointermove=null;
  };
  for(const dir of ['nw','n','ne','e','se','s','sw','w']){
    const h=element(edge,'div','cropHandle');
    h.dataset.dir=dir;
    Object.assign(h.style,{left:dir.includes('w')?'0':dir.includes('e')?'100%':'50%',
      top:dir.includes('n')?'0':dir.includes('s')?'100%':'50%',cursor:dir+'-resize'});
    h.onpointerdown=e=>{
      e.preventDefault();e.stopPropagation();
      const rect=layer.getBoundingClientRect(),init={...crop};
      h.setPointerCapture(e.pointerId);
      h.onpointermove=ev=>{
        host.cropPending(true);
        Object.assign(view,original());img.style.transform='';layer.style.overflow='';
        const dx=(ev.clientX-e.clientX)/rect.width,dy=(ev.clientY-e.clientY)/rect.height;
        if(dir.includes('w')) crop.left=clamp(init.left+dx,0,.9-init.right);
        if(dir.includes('e')) crop.right=clamp(init.right-dx,0,.9-init.left);
        if(dir.includes('n')) crop.top=clamp(init.top+dy,0,.9-init.bottom);
        if(dir.includes('s')) crop.bottom=clamp(init.bottom-dy,0,.9-init.top);
        refresh();
        FigureSuite.previewCrop(card,crop);
      };
      h.onlostpointercapture=()=>h.onpointermove=null;
    };
  }
}
function finishCrop(apply){
  if(!cropping) return;
  const {card,crop,area,view}=cropping;
  cropping=null;
  if(!apply) host.cropPending(false);
  document.body.classList.remove('cropping');
  area.classList.remove('cutting');
  area.closest('.card')?.classList.remove('cropParent');
  if(apply){
    record('','裁切图片');
    if(Object.values(crop).some(Boolean)) card.imageCrop=crop;
    else delete card.imageCrop;
    card.imageTransform=view;
    FigureSuite.crop(card);
    if(view.zoom!==1)FigureSuite.zoom(card,true);
  }
  paint(current);
}
// Read the source at native resolution. Scan in bounded tiles and yield
// between expensive reads, including on very large single-panel figures.
async function scanMargins(asset,crop=undefined){
  const rect=cropBox(asset,crop),img=new Image();
  img.src=host.source(asset);
  await img.decode();
  const canvas=document.createElement('canvas');
  const bounds={left:asset.width,top:asset.height,right:0,bottom:0};
  canvas.width=Math.min(rect.width,2048);
  canvas.height=Math.min(rect.height,1024);
  try{
    const ctx=requireValue(canvas.getContext('2d',{willReadFrequently:true}));
    const right=rect.left+rect.width,bottom=rect.top+rect.height;
    let start=performance.now();
    for(let y=rect.top;y<bottom;y+=canvas.height){
      for(let x=rect.left;x<right;x+=canvas.width){
        const w=Math.min(canvas.width,right-x),h=Math.min(canvas.height,bottom-y);
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(img,x,y,w,h,0,0,w,h);
        extendInkBounds(bounds,ctx.getImageData(0,0,w,h),x,y);
        if(performance.now()-start>12){
          await new Promise(ok=>setTimeout(ok,0));
          start=performance.now();
        }
      }
    }
    return trimmedCrop(bounds,rect,asset,crop);
  }finally{canvas.width=0}
}
async function autoTrim(card){
  const asset=project.assets[card?.imageAssetId];
  if(!asset||isLocked(card)||!host.idle()||cropping||preview)return;
  const crop=card.imageCrop,token=uid();
  pending.set(card,token);
  try{
    await host.hydrate();
    const next=await scanMargins(asset,crop);
    if(selected!==card||pending.get(card)!==token||card.imageCrop!==crop||cropping||
       asset!==project.assets[card.imageAssetId]||isLocked(card)||annotating||preview||dragging||isPresenting())return;
    if(!next)return message('当前图片已无多余白边');
    record('','去除图片白边');
    card.imageCrop=next;
    card.imageTransform=original();
    FigureSuite.crop(card);
    paint(current);
    message('已自动裁除多余白边');
  }catch{message('无法读取原图像素，请尝试手动裁切。')}
  finally{
    if(pending.get(card)===token)pending.delete(card);
  }
}
function trimDeck(){
  $('filePanel').hidePopover();
  if(preview||!host.idle())return message('请退出预览或等待当前操作完成。');
  endAnnotations();
  // Lock editing while decoding. Stage results first, then record one snapshot
  // only if at least one image actually changes. Never edit the asset bytes.
  return host.run(async()=>{
    const doc=project;
    const targets=new Map();
    for(const page of doc.slides)for(const card of [...allElements(page),...(page.freeElements||[])]){
      if(card.locked)continue;
      for(const block of card.type==='card'?card.blocks:[card]){
        if(!['image','free-image'].includes(block.type)||block.locked||block.imageCrop)continue;
        const asset=doc.assets[block.imageAssetId];
        if(!asset||asset.mimeType==='image/svg+xml')continue;
        if(!targets.has(asset))targets.set(asset,[]);
        targets.get(asset).push(block);
      }
    }
    if(!targets.size)return message('全稿没有需要处理的未裁切位图。');
    message('正在检查全稿图片…');
    await host.hydrate(doc);
    const changes=[];
    let failed=0;
    for(const [asset,blocks] of targets){
      try{
        const crop=await scanMargins(asset);
        if(crop)for(const block of blocks)changes.push({block,crop});
      }catch{failed+=blocks.length}
    }
    if(doc!==project)return;
    const suffix=failed?'，'+failed+' 张无法读取':'';
    if(!changes.length)return message('未裁切任何图片'+suffix);
    record('','全稿图片去白边');
    for(const {block,crop} of changes){
      HumanEdits.mark(block,'crop');block.imageCrop={...crop};
      block.imageTransform=original();
    }
    redraw(selected?.id);
    message('已为 '+changes.length+' 张图片自动裁除多余白边'+suffix+'（Ctrl+Z 可一键撤回）');
  });
}
function bindCrop(){
  $('trimDeck').onclick=$('trimGlobal').onclick=trimDeck;
  $('startCrop').onclick=()=>startCrop(selected);
  $('autoTrim').onclick=()=>autoTrim(selected);
  $('resetCrop').onclick=()=>{
    if(cropping) finishCrop(false);
    record('','裁切图片');delete selected.imageCrop;selected.imageTransform=original();FigureSuite.crop(selected);paint(current);
  };
  document.addEventListener('keydown',e=>{
    if(!cropping) return;
    if(['Delete','Backspace'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();message('按 Enter 完成裁切，按 Esc 取消');return}
    if(e.key==='Enter'||e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();finishCrop(e.key==='Enter');
    }
  },true);
  document.addEventListener('pointerdown',e=>{
    if(cropping&&!cropping.area.contains(e.target)&&!eventElement(e).closest('#resetCrop')) finishCrop(true);
  },true);
}
