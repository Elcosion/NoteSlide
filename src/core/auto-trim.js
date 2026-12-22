'use strict';
// Use exclusive right/bottom edges in source pixels. Tiles share one bounding
// box so a long, narrow plot never needs a full-resolution RGBA copy in memory.
function extendInkBounds(bounds,{width,height,data},left,top){
  for(let y=0,i=0;y<height;y++){
    let first=width,last=-1;
    for(let x=0;x<width;x++,i+=4){
      if(data[i+3]<=10||data[i]>=245&&data[i+1]>=245&&data[i+2]>=245)continue;
      if(first===width)first=x;
      last=x;
    }
    if(last<0)continue;
    bounds.left=Math.min(bounds.left,left+first);
    bounds.right=Math.max(bounds.right,left+last+1);
    bounds.top=Math.min(bounds.top,top+y);
    bounds.bottom=Math.max(bounds.bottom,top+y+1);
  }
}
function trimmedCrop(bounds,rect,asset,prior){
  if(bounds.right<=bounds.left||bounds.bottom<=bounds.top)return null;
  function axis(start,size,total,first,end){
    if(size<=Math.ceil(total/10))return [0,0];
    let before=Math.max(0,first-start-4);
    let after=Math.max(0,start+size-end-4);
    // The v4 archive requires at least 10% of each original dimension.
    // Expand evenly if needed. Never reveal an earlier manual crop.
    const excess=Math.ceil(total/10)-size+before+after;
    if(excess>0){
      const head=Math.max(excess-after,Math.min(before,Math.floor(excess/2)));
      before-=head;
      after-=excess-head;
    }
    return [Math.max(0,before),Math.max(0,after)];
  }
  const {width,height}=asset;
  const [l,r]=axis(rect.left,rect.width,width,bounds.left,bounds.right);
  const [t,b]=axis(rect.top,rect.height,height,bounds.top,bounds.bottom);
  if(!l&&!r&&!t&&!b)return null;
  return {
    left:prior&&!l&&!r?prior.left:(rect.left+l)/width,
    right:prior&&!l&&!r?prior.right:(width-rect.left-rect.width+r)/width,
    top:prior&&!t&&!b?prior.top:(rect.top+t)/height,
    bottom:prior&&!t&&!b?prior.bottom:(height-rect.top-rect.height+b)/height
  };
}
