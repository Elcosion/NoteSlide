'use strict';
const fullCrop=()=>({left:0,top:0,right:0,bottom:0});
function cropBox(asset,crop=fullCrop()){
  const {width:w,height:h}=asset;
  const left=Math.min(w-1,Math.round(crop.left*w)),top=Math.min(h-1,Math.round(crop.top*h));
  return {left,top,width:Math.max(1,w-Math.round(crop.right*w)-left),height:Math.max(1,h-Math.round(crop.bottom*h)-top)};
}
function fitRect(area,w,h){
  const [,,width,height]=area.dataset.box.split(',').map(Number);
  const scale=Math.min(width/w,height/h);
  return [(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale];
}
function frameImage(area,card,a){
  if(!card.imageCrop) return;
  const img=area.querySelector('img'),r=cropBox(a,card.imageCrop);
  const wrapper=element(img.parentElement,'div','framed');
  const inner=box(wrapper,'cropView',fitRect(area,r.width,r.height));
  inner.append(img);
  Object.assign(img.style,{position:'absolute',width:100*a.width/r.width+'%',height:100*a.height/r.height+'%',
    left:-100*r.left/r.width+'%',top:-100*r.top/r.height+'%',objectFit:'fill'});
}
const original=()=>({zoom:1,offsetX:0,offsetY:0});
function positionImage(area,card){
  const t=card.imageTransform||original(), img=area.querySelector('img');
  if(!img) return;
  (area.querySelector('.framed')||img).style.transform=t.zoom===1?'none':'translate('+t.offsetX+'%,'+t.offsetY+'%) scale('+t.zoom+')';
  area.classList.toggle('enlarged',t.zoom>1);
}
