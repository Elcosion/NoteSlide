'use strict';
let annotating;
function projectAnnotations(area,block,draft){drawOverlay(area,block,draft,annotating,drawAnnotation)}
function refreshAnnotations(page){
  for(const area of page.querySelectorAll('.slot'))if(byCard(area)?.annotations?.length||byCard(area)?.magnifiers?.length)projectAnnotations(area,byCard(area));
}
function annotationState(){
  const s=annotating;
  return s?.card.annotations?.find(a=>a.id===s.id);
}
function annoRepaint(draft){
  const s=annotating;
  if(s){
    projectAnnotations(s.area,s.card,draft);
    if(s.tool==='lens')FigureSuite.details(pages[current],slide(),project,draft);
  }
}
function endAnnotations(){
  if(!annotating)return;
  const {area,card}=annotating;
  annotating=null;
  $('annoTools').hidden=true;
  document.body.classList.remove('annotationMode');
  area.classList.remove('annotating');
  if(area.isConnected)projectAnnotations(area,card);
}
function syncAnnotationTools(){
  const s=annotating,bar=$('annoTools'),a=annotationState();
  if(a){
    s.color=a.color;s.tool=a.type;
    if(a.type==='label'){
      s.pillBg=a.pillBg!==false;
      $('annoLabel').value=a.text;
    }else{
      s.strokePt=a.strokePt;
      if(a.type==='rect')s.fill=!!a.fillAlpha;
    }
  }
  $('annoColor').value=s.color;
  $('annoLabel').hidden=s.tool!=='label';
  $('annoFill').hidden=s.tool==='arrow';
  $('annoFill').textContent=s.tool==='label'?'白底':'填充';
  $('annoFill').setAttribute('aria-pressed',String(s.tool==='label'?s.pillBg:s.fill));
  $('annoDelete').disabled=!a;
  for(const b of bar.querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',String(s.tool===b.dataset.tool));
  for(const b of bar.querySelectorAll('[data-stroke]')){
    b.setAttribute('aria-pressed',String(s.strokePt===Number(b.dataset.stroke)));
    b.hidden=s.tool==='label';
  }
  for(const b of bar.querySelectorAll('[data-ink]'))b.setAttribute('aria-pressed',String(s.color===b.dataset.ink));
  Magnifiers.sync(s);
  const r=s.area.getBoundingClientRect();
  const top=Math.min(r.top,$('stage').getBoundingClientRect().top)-bar.offsetHeight-8;
  bar.style.top=clamp(top<4?r.bottom+8:top,4,innerHeight-bar.offsetHeight-4)+'px';
  bar.style.left=clamp((r.left+r.right-bar.offsetWidth)/2,6,innerWidth-bar.offsetWidth-6)+'px';
}
function startAnnotations(card){
  if(!card?.imageAssetId||preview||cropping||isLocked(card))return;
  endAnnotations();
  const area=nodeEl(card);
  if(!area||!project.assets[card.imageAssetId])return;
  clearEditing();select(card);area.focus({preventScroll:true});
  const color=getComputedStyle(area).getPropertyValue('--accent').trim()||project.theme.palette[0];
  annotating={card,area,tool:'rect',color,strokePt:2.2,fill:false,pillBg:true};
  area.classList.add('annotating');
  document.body.classList.add('annotationMode');
  $('annoTools').hidden=false;
  $('annoLabel').value='Signal';
  const palette=$('annoPalette');palette.replaceChildren();
  for(const hex of [...project.theme.palette,'#1D1D1F','#FFFFFF','#C62828','#005DCF','#1B7A43']){
    const b=button(palette,'',hex,'',()=>{
      annotating.color=hex;
      changeAnnotation({color:hex});
    });
    b.dataset.ink=hex;b.style.background=hex;
  }
  annoRepaint();syncAnnotationTools();
}
function changeAnnotation(props,key=''){
  const a=annotationState();
  if(a){
    record(key,'调整标注');HumanEdits.mark(annotating?.card,'annotations');Object.assign(a,props);
    annoRepaint();changed(pages[current]);
  }
  if(!key)syncAnnotationTools();
}
function deleteAnnotation(){
  if(annotating?.tool==='lens')return Magnifiers.remove();
  if(!annotationState())return;
  const s=annotating;
  record('','编辑标注');HumanEdits.mark(annotating?.card,'annotations');
  s.card.annotations=s.card.annotations.filter(a=>a.id!==s.id);
  s.id=null;
  annoRepaint();syncAnnotationTools();changed(pages[current]);
}
function drawAnnotation(e){
  if(e.button||!annotating||dragging)return;
  e.preventDefault();e.stopPropagation();
  const s=annotating,svg=e.currentTarget,card=s.card;
  if(s.tool!=='lens'&&e.target.closest('[data-lens]'))s.tool='lens';
  if(s.tool==='lens')return Magnifiers.drag(e);
  s.area.focus({preventScroll:true});
  const asset=project.assets[card.imageAssetId],crop=cropBox(asset,card.imageCrop);
  const r=svg.getBoundingClientRect();
  const x=clamp((crop.left+(e.clientX-r.left)*crop.width/r.width)/asset.width,0,1);
  const y=clamp((crop.top+(e.clientY-r.top)*crop.height/r.height)/asset.height,0,1);
  const scale=pages[current].getBoundingClientRect().width/960;
  const end=e.target.dataset.end;
  s.id=e.target.closest('[data-id]')?.dataset.id;
  const existing=annotationState();
  const item=existing?{...existing}:{type:s.tool,id:uid(),color:s.color};
  s.id=item.id;
  if(!existing&&item.type==='label'){
    record('','编辑标注');HumanEdits.mark(annotating?.card,'annotations');
    Object.assign(item,{x,y,fontSizePt:13,text:$('annoLabel').value||'Signal',pillBg:s.pillBg});
    (card.annotations??=[]).push(item);changed(pages[current]);annoRepaint();syncAnnotationTools();return;
  }
  if(!existing)item.strokePt=s.strokePt;
  annoRepaint();syncAnnotationTools();
  trackSheet(e,(du,dv)=>{
    if(annotating!==s)return;
    const dx=du*scale*crop.width/r.width/asset.width,dy=dv*scale*crop.height/r.height/asset.height;
    const nx=clamp(x+dx,0,1),ny=clamp(y+dy,0,1);
    if(item.type==='label'){
      item.x=clamp(existing.x+dx,0,1);item.y=clamp(existing.y+dy,0,1);
    }else if(item.type==='rect'){
      if(!existing||end){
        const ox=!existing?x:end==='1'?existing.x+existing.w:existing.x;
        const oy=!existing?y:end==='1'?existing.y+existing.h:existing.y;
        Object.assign(item,{x:Math.min(nx,ox),y:Math.min(ny,oy),w:Math.abs(nx-ox),h:Math.abs(ny-oy),fillAlpha:s.fill?.12:0});
      }else{
        item.x=clamp(existing.x+dx,0,1-item.w);item.y=clamp(existing.y+dy,0,1-item.h);
      }
    }else if(!existing)Object.assign(item,{x1:x,y1:y,x2:nx,y2:ny});
    else if(end){item['x'+end]=nx;item['y'+end]=ny}
    else{
      const move=(a,b,d)=>clamp(d,-Math.min(a,b),1-Math.max(a,b));
      const tx=move(existing.x1,existing.x2,dx),ty=move(existing.y1,existing.y2,dy);
      for(const k of [1,2]){item['x'+k]=existing['x'+k]+tx;item['y'+k]=existing['y'+k]+ty}
    }
    annoRepaint(item);
  },ok=>{
    if(annotating!==s)return;
    if(ok&&(item.type!=='rect'||item.w>0&&item.h>0)){
      record('','编辑标注');HumanEdits.mark(annotating?.card,'annotations');
      if(existing)Object.assign(existing,item);
      else (card.annotations??=[]).push(item);
      changed(pages[current]);
    }
    annoRepaint();syncAnnotationTools();
  });
}
function bindAnnotations(){
  const btn=button($('startCrop').parentElement,'annotate','标注图片','标注',()=>startAnnotations(selected));
  $('startCrop').before(btn);
  const detail=button(btn.parentElement,'detailImage','在图中拖出局部放大区域','局部放大图',()=>Magnifiers.start(selected));
  btn.after(detail);
  const bar=element(document.body,'div','editOnly');
  bar.id='annoTools';bar.hidden=true;
  for(const [tool,name] of [['rect','圆角框'],['arrow','箭头'],['label','标签']]){
    button(bar,'',name,name,()=>{
      annotating.id=null;annotating.tool=tool;
      annoRepaint();syncAnnotationTools();
      if(tool==='label')$('annoLabel').select();
    }).dataset.tool=tool;
  }
  Magnifiers.bind(bar);
  button(bar,'axisCalibrate','指定两个已知刻度，放映时悬停估读坐标','标定坐标轴',()=>FigureTools.calibrate(annotating?.card));
  const text=element(bar,'input');
  text.id='annoLabel';text.type='text';text.maxLength=80;text.placeholder='标签文字';
  text.oninput=()=>{if(annotationState()?.type==='label')changeAnnotation({text:text.value},'label-'+annotating.id)};
  text.onkeydown=e=>{if(e.key==='Enter')text.blur()};
  element(bar,'div').id='annoPalette';
  const picker=element(bar,'input');
  picker.type='color';picker.id='annoColor';picker.title='自定义标注颜色';
  picker.onchange=()=>{
    annotating.color=picker.value.toUpperCase();
    changeAnnotation({color:annotating.color});
  };
  for(const [name,strokePt] of [['细',1.2],['中',2.2],['粗',3.5]]){
    button(bar,'',name,name,()=>{annotating.strokePt=strokePt;changeAnnotation({strokePt})}).dataset.stroke=strokePt;
  }
  button(bar,'annoFill','切换底色','填充',()=>{
    if(annotating.tool==='label'){
      annotating.pillBg=!annotating.pillBg;changeAnnotation({pillBg:annotating.pillBg});
    }else{
      annotating.fill=!annotating.fill;changeAnnotation({fillAlpha:annotating.fill?.12:0});
    }
  });
  button(bar,'annoDelete','删除选中标注','删除',deleteAnnotation);
  button(bar,'finishAnnotations','完成标注','完成',endAnnotations);
  document.addEventListener('pointerdown',e=>{
    if(annotating&&!eventElement(e).closest('.annotating,#annoTools'))endAnnotations();
  },true);
  document.addEventListener('keydown',e=>{
    if(!annotating||e.isComposing||dragging)return;
    if(e.target===text&&e.key!=='Escape')return;
    if(['Delete','Backspace','Escape','Enter'].includes(e.key)){
      e.preventDefault();e.stopImmediatePropagation();
      if(e.key==='Delete'||e.key==='Backspace')deleteAnnotation();
      else endAnnotations();
    }
  },true);
  window.addEventListener('resize',()=>{if(annotating)syncAnnotationTools()});
}
