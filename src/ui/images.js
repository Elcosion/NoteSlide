'use strict';
const pending=new Map();
let fileTarget,dragPage;
function slot(el,card,rect){
  const area=box(el,'slot',rect);
  area.tabIndex=0;
  area.setAttribute('aria-label','图片槽 · '+plain(card.title));
  const asset=el.closest('.sheet').doc.assets[card.imageAssetId];
  if(asset){
    const img=element(element(area,'div','picture'),'img');
    img.alt=asset.filename;
    img.decoding='async';
    img.draggable=false;
    img.onerror=()=>{
      if(!area.isConnected) return;
      area.classList.add('failed');
      element(area,'div','emptyImage editOnly','图片解码失败，请替换原图');
    };
    img.src=asset.src;
    frameImage(area,card,asset);
    if(card.annotations?.length||card.magnifiers?.length)projectAnnotations(area,card);
    positionImage(area,card);
    const bar=element(area,'div','photoBar editOnly');
    // The contextual toolbar already exposes these actions. Do not let a
    // wrapping duplicate toolbar intercept center drags on small figures.
    if(rect[2]<320||rect[3]<160)bar.classList.add('compactFigure');
    element(bar,'span','',asset.width+' × '+asset.height);
    /** @type {Array<[string,string,()=>void]>} */
    const actions=[
      ['替换图片','替换',()=>chooseFile(card)],
      ['放大图片','＋',()=>setZoom(card,(card.imageTransform?.zoom||1)+.1)],
      ['缩放复位','100%',()=>setZoom(card,1)],
      ['裁切图片','裁切',()=>startCrop(card)],
      ['标注图片','标注',()=>startAnnotations(card)],
      ['清空图片','清空',()=>clearImage(card)]
    ];
    for(const [label,text,fn] of actions)button(bar,'',label,text,()=>{if(!isLocked(card)){select(card);fn()}});
  }else element(area,'div','emptyImage editOnly',card.imageAssetId?'图片文件缺失，点击重新置入':'点击上传、拖入图片，或按 Ctrl+V 直接粘贴');
  area.onkeydown=e=>{if(e.key==='Enter' && e.target===area) chooseFile(card)};
  area.onclick=e=>{
    if(eventElement(e).closest('button')||preview||isLocked(card)||e.detail>1||cropping)return;
    if(!asset&&selected===card)chooseFile(card);
  };
  area.onpointerdown=e=>{
    if(e.button!==0||preview||cropping||annotating||isLocked(card)||!asset||
       eventElement(e).closest('.photoBar,.addCaption,.compareGrip'))return;
    if((e.ctrlKey||e.metaKey)&&Free.node(card))return;
    $('stage').focus({preventScroll:true});clearEditing();select(card);
    Free.drag(e,card,'move');
    area.setPointerCapture(e.pointerId);
  };
  return area;
}
function chooseFile(c){
  fileTarget=c;
  $('file').click();
}
function clearImage(c){
  if(isLocked(c)||!c?.imageAssetId) return;
  pending.delete(c);
  mutate(()=>{delete c.axisCalibration;delete c.annotations;delete c.magnifiers;delete c.imageSource;delete c.plotBox;delete c.imageAssetId;delete c.compareAssetId;delete c.compareSplit;delete c.imageCrop;delete c.imageTransform;return c.id},'清空图片');
}
function setZoom(card,amount,key=''){
  if(isLocked(card)||!card?.imageAssetId) return;
  const zoom=clamp(Math.round(amount*100)/100,FigureSuite.minZoom(card),1.6);
  if(zoom===(card.imageTransform?.zoom??1)&&!(zoom===1&&(card.imageTransform?.offsetX||card.imageTransform?.offsetY)))return;
  record(key,'缩放实验图');
  const t=card.imageTransform||original(), max=Math.max(0,(zoom-1)*50);
  card.imageTransform={zoom,offsetX:clamp(t.offsetX,-max,max),offsetY:clamp(t.offsetY,-max,max)};
  FigureSuite.zoom(card,true);
  syncMedia();
  changed(pages[current]);
}
function syncMedia(){
  const card=selected;
  $('images').hidden=!['image','free-image'].includes(card?.type)||isLocked(card);
  if($('images').hidden) return;
  FigureLinks.sync(card);
  FigureSuite.sync(card);
  const asset=project.assets[card.imageAssetId];
  $('detailImage').toggleAttribute('disabled',!asset);
  $('annotate').disabled=$('startCrop').disabled=$('autoTrim').disabled=!asset;
  $('resetCrop').hidden=!asset||!Object.values(card.imageCrop||{}).some(Boolean);
  $('ratio').textContent=asset?asset.width+' × '+asset.height:'空图槽';
  $('ratio').title=asset?.filename||'';
  FigureTools.info(card,asset);
  const zoom=card.imageTransform?.zoom||1;
  $('zoom').min=String(FigureSuite.minZoom(card)*100);
  $('plotEdit').toggleAttribute('disabled',!asset);
  $('zoom').value=String(Math.round(zoom*100));
  $('percent').textContent=$('zoom').value+'%';
  $('percent').setAttribute('aria-disabled',String(!asset));
  $('zoom').disabled=$('resetZoom').disabled=$('clear').disabled=!asset;
}
async function replaceImage(card,file,source='已替换图片'){
  if(!file||preview||cropping||isLocked(card))return;
  const fresh=!card;
  const target=slide();
  const paper=owner||(selected?.type==='card'?selected:null);
  if(fresh&&(!paper||!target.elements.includes(paper)))return message('请先选择一张便签，再粘贴图片。');
  if(fresh)card=makeBlock('image',320,200);
  const id=uid();
  pending.set(card,id);
  try{
    const {asset,source:link,trim}=await FigureLinks.decode(file);
    const previous=project.assets[card.imageAssetId];
    const keep=previous&&!source.includes('粘贴')?await FigureLinks.options():{crop:true,zoom:true,annotations:true};
    if(!keep)return;
    const index=fresh?project.slides.indexOf(target):project.slides.findIndex(s=>allCards(s).includes(card));
    if((fresh&&!target.elements.includes(paper))||index<0||pending.get(card)!==id||isLocked(card))return;
    record('',fresh?'添加图片':'替换实验图');
    if(fresh){
      card.rect.h=clamp(card.rect.w*asset.height/asset.width,48,360);
      Bento.addBlock(paper,card,paper.blocks.findLast(n=>n.type==='image'),'row');
    }
    if(card.type==='free-image'&&!card.imageAssetId){
      const r=card.rect,scale=Math.min(r.w/asset.width,r.h/asset.height);
      const w=Math.max(18,asset.width*scale),h=Math.max(18,asset.height*scale);
      card.rect={x:r.x+(r.w-w)/2,y:r.y+(r.h-h)/2,w,h};
    }
    project.assets[asset.id]=asset;
    FigureModel.apply(card,asset,link,trim,keep);
    sweep();
    paint(index);
    if(current===index) select(card);
    message(source+'（'+asset.width+' × '+asset.height+'）');
    if(FigureModel.ratio(previous,asset))FigureLinks.warn(card);
  }catch(e){
    message(e.message||'图片读取失败，请检查文件是否完整。');
  }finally{
    if(pending.get(card)===id) pending.delete(card);
  }
}
function bindMedia(){
  FigureSuite.bind();
  PlotTools.bind();
  FigureLinks.bind();
  $('replace').onclick=()=>chooseFile(selected);
  $('file').onchange=e=>{replaceImage(fileTarget,eventFile(e)); eventInput(e).value=''};
  $('clear').onclick=()=>clearImage(selected);
  $('zoom').oninput=e=>setZoom(selected,Number(eventInput(e).value)/100,'zoom-'+selected.id);
  $('zoom').onchange=()=>{group=''};
  $('resetZoom').onclick=$('zoom').ondblclick=()=>setZoom(selected,1);
  Insert43.bindDrops();
  $('pasteImage').onclick=()=>host.clipboard(selected);
  bindSmartPaste();
}
