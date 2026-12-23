'use strict';
function validAnnotations(list){
  if(list==null)return true;
  const ids=new Set();
  const normalized=x=>Number.isFinite(x)&&x>=0&&x<=1;
  const size=x=>Number.isFinite(x)&&x>0;
  return Array.isArray(list)&&list.every(a=>{
    if(!a||typeof a.id!=='string'||ids.has(a.id)||!/^#[a-f0-9]{6}$/i.test(a.color))return false;
    ids.add(a.id);
    if(a.type==='label')return normalized(a.x)&&normalized(a.y)&&size(a.fontSizePt)&&typeof a.text==='string';
    if(!size(a.strokePt))return false;
    if(a.type==='arrow')return [a.x1,a.x2,a.y1,a.y2].every(normalized);
    return a.type==='rect'&&[a.x,a.y,a.w,a.h].every(normalized)&&a.x+a.w<=1.000001&&a.y+a.h<=1.000001&&
      (a.fillAlpha==null||normalized(a.fillAlpha));
  });
}
function annotationSvg(parent,tag,attrs={}){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  parent.append(el);
  return el;
}
// The overlay lives inside the same translated/scaled container as the pixels.
// Crop in original integer pixels, then use the actual contain rectangle in pt.
function drawOverlay(area,block,draft,annotating,drawAnnotation){
  if(!area)return;
  const editing=annotating?.area===area;
  const asset=area.closest('.sheet').doc.assets[block.imageAssetId];
  const list=block.annotations||[],lenses=block.magnifiers||[];
  if(!asset||!editing&&!list.length&&!lenses.length){area.querySelector('.annotationLayer')?.remove();return}
  const picture=area.querySelector('.picture');
  let frame=picture.querySelector('.framed');
  if(!frame){
    const img=picture.querySelector('img');
    frame=element(picture,'div','framed');frame.append(img);
    img.style.transform='';
    positionImage(area,block);
  }
  const crop=cropBox(asset,block.imageCrop);
  const [x,y,w,h]=fitRect(area,crop.width,crop.height);
  const svg=frame.querySelector('.annotationLayer')||annotationSvg(frame,'svg',{class:'annotationLayer',preserveAspectRatio:'none'});
  svg.replaceChildren();
  Object.assign(svg.style,{left:x+'pt',top:y+'pt',width:w+'pt',height:h+'pt'});
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const px=value=>(value*asset.width-crop.left)*w/crop.width,py=value=>(value*asset.height-crop.top)*h/crop.height;
  function draw(a){
    const selected=editing&&a.id===annotating.id;
    const group=annotationSvg(svg,'g',{'data-id':a.id,'data-shape':a.type});
    const style={stroke:a.color,'stroke-width':a.strokePt,fill:'none','stroke-linecap':'round'};
    if(a.dashed)style['stroke-dasharray']=4*a.strokePt+' '+3*a.strokePt;
    function knob(x,y,end){
      if(selected)annotationSvg(group,'circle',{cx:x,cy:y,r:5,fill:'#fff',stroke:'#007aff','stroke-width':1.5,
        class:'editOnly annoKnob','data-end':end});
    }
    if(a.type==='rect'){
      const x=px(a.x),y=py(a.y),width=px(a.x+a.w)-x,height=py(a.y+a.h)-y;
      annotationSvg(group,'rect',{x,y,width,height,rx:Math.min(7,width/4,height/4),...style,
        fill:a.color,'fill-opacity':a.fillAlpha||0});
      knob(x,y,1);knob(x+width,y+height,2);
    }else if(a.type==='arrow'){
      const x1=px(a.x1),y1=py(a.y1),x2=px(a.x2),y2=py(a.y2);
      const angle=Math.atan2(y2-y1,x2-x1),length=Math.hypot(x2-x1,y2-y1);
      const d=Math.min(length*.6,5+a.strokePt*3);
      const dx=Math.cos(angle)*d,dy=Math.sin(angle)*d;
      annotationSvg(group,'line',{x1,y1,x2:x2-.76*dx,y2:y2-.76*dy,...style});
      const u=x2-dx,v=y2-dy;
      annotationSvg(group,'polygon',{points:[x2,y2,u+.42*dy,v-.42*dx,u-.42*dy,v+.42*dx].join(' '),fill:a.color});
      if(editing)annotationSvg(group,'line',{x1,y1,x2,y2,stroke:'transparent','stroke-width':10,class:'editOnly'});
      knob(x1,y1,1);knob(x2,y2,2);
    }else{
      const x=px(a.x),y=py(a.y),size=a.fontSizePt;
      const width=[...a.text].reduce((sum,ch)=>sum+(/[\x00-\x7F]/.test(ch)?.62:1)*size,size*1.4);
      if(a.pillBg!==false)annotationSvg(group,'rect',{x:x-width/2,y:y-size*.88,width,height:size*1.76,rx:size*.7,
        fill:'#fff',stroke:'#d2d2d7','stroke-width':.5});
      annotationSvg(group,'text',{x,y:y+size*.34,'text-anchor':'middle','font-size':size,'font-weight':600,fill:a.color}).textContent=a.text;
      if(selected)annotationSvg(group,'rect',{x:x-width/2,y:y-size*.88,width,height:size*1.76,rx:size*.7,
        fill:'none',stroke:'#007aff','stroke-width':1,class:'editOnly'});
    }
  }
  for(const a of list)if(a.id!==draft?.id)draw(a);
  if(draft?.type)draw(draft);
  if(lenses.length||draft?.source)renderInsets(svg,asset,crop,w,h,lenses,draft?.source?draft:null,editing?annotating:null,area.closest('.sheet').doc.theme.palette[0]);
  svg.onpointerdown=editing?drawAnnotation:null;
}
