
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
  cropping={crop,area,card};showQuick();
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
        const dx=(ev.clientX-e.clientX)/rect.width,dy=(ev.clientY-e.clientY)/rect.height;
        if(dir.includes('w')) crop.left=clamp(init.left+dx,0,.9-init.right);
        if(dir.includes('e')) crop.right=clamp(init.right-dx,0,.9-init.left);
        if(dir.includes('n')) crop.top=clamp(init.top+dy,0,.9-init.bottom);
        if(dir.includes('s')) crop.bottom=clamp(init.bottom-dy,0,.9-init.top);
        refresh();
      };
      h.onlostpointercapture=()=>h.onpointermove=null;
    };
  }
}
function finishCrop(apply){
  if(!cropping) return;
  const {card,crop,area}=cropping;
  cropping=null;
  if(!apply) host.cropPending(false);
  document.body.classList.remove('cropping');
  area.classList.remove('cutting');
  area.closest('.card')?.classList.remove('cropParent');
  if(apply){
    record('','裁切图片');
    if(Object.values(crop).some(Boolean)) card.imageCrop=crop;
    else delete card.imageCrop;
    card.imageTransform=original();
  }
  paint(current);
}
function bindCrop(){
  $('startCrop').onclick=()=>startCrop(selected);
  $('resetCrop').onclick=()=>{
    if(cropping) finishCrop(false);
    record('','裁切图片');delete selected.imageCrop;selected.imageTransform=original();paint(current);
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
