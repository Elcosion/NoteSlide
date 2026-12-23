'use strict';
// The annotation SVG is shared by slideshow, print, PNG and PowerPoint.
// The nested viewport samples the full embedded original, not a screen capture.
const renderInsets=(()=>{
  const stills=new WeakMap(),samples=new WeakMap();
  function originalData(asset){
    if(stills.has(asset))return stills.get(asset);
    const data=frozenGraphic(asset.src);
    stills.set(asset,data);
    return data;
  }
  function shape(parent,rect,circle,attrs){
    return circle?annotationSvg(parent,'circle',{cx:rect.x+rect.w/2,cy:rect.y+rect.h/2,r:rect.w/2,...attrs}):
      annotationSvg(parent,'rect',{x:rect.x,y:rect.y,width:rect.w,height:rect.h,...attrs});
  }
  return function(svg,asset,crop,w,h,list,draft,session,accent){
    const project=r=>({x:(r.x-crop.left)*w/crop.width,y:(r.y-crop.top)*h/crop.height,w:r.w*w/crop.width,h:r.h*h/crop.height});
    function draw(m,index){
      const sheet=svg.closest('.sheet');
      const remote=m.targetCardId&&sheet.doc.slides[+sheet.dataset.index].cards[m.targetCardId]?.blocks.some(n=>n.type==='image'&&!n.imageAssetId);
      const circle=m.shape==='circle',selected=session?.tool==='lens'&&session.id===m.id;
      const sample=Inset.pixels(m.source,asset),roi=circle?Inset.fit(sample,1):sample;
      const source=project(roi),target=project(Inset.fit(Inset.pixels(m.target,asset),roi.w/roi.h));
      const group=annotationSvg(svg,'g',{'data-lens':m.id});
      const stroke=m.borderColor||accent,weight=m.lineWidthPt??1.25;
      const badge=rect=>{
        const radius=Math.min(7,Math.max(4,Math.min(rect.w,rect.h)*.2));
        const cx=Math.min(w-radius,rect.x+radius),cy=Math.min(h-radius,rect.y+radius);
        annotationSvg(group,'circle',{cx,cy,r:radius,fill:'#ffffff','pointer-events':'none'});
        annotationSvg(group,'text',{x:cx,y:cy,'text-anchor':'middle','dominant-baseline':'central',
          'font-size':radius*1.78,'font-weight':650,'pointer-events':'none',fill:stroke}).textContent=FigureSuite.lensNumber(index);
      };
      if(!remote){
        if(m.showConnectors!==false)for(const line of Inset.tangents(source,target,circle))
          annotationSvg(group,'line',{...line,stroke,'stroke-width':weight*.65,'pointer-events':'none'});
        const window=annotationSvg(group,'g',{'pointer-events':'none'});
        if(circle){
          // Unique per projection, including simultaneous thumbnails and live pages.
          const id='lens-'+uid();
          const clip=annotationSvg(annotationSvg(window,'defs'),'clipPath',{id});
          shape(clip,target,true,{});
          window.setAttribute('clip-path','url(#'+id+')');
        }
        const {x,y,w:width,h:height}=target;
        const viewport=annotationSvg(window,'svg',{x,y,width,height,overflow:'hidden',
          viewBox:[roi.x,roi.y,roi.w,roi.h].join(' '),preserveAspectRatio:'none'});
        annotationSvg(viewport,'rect',{x:roi.x,y:roi.y,width:roi.w,height:roi.h,fill:'#ffffff'});
        // Reuse the image on pointer moves instead of reparsing large data URLs.
        const cached=samples.get(svg);
        if(cached?.asset===asset&&cached.id===m.id)viewport.append(cached.image);
        else{
          const image=annotationSvg(viewport,'image',{width:asset.width,height:asset.height,href:originalData(asset),preserveAspectRatio:'none'});
          samples.set(svg,{asset,id:m.id,image});
        }
      }
      for(const [part,rect] of Object.entries({source,target})){
        if(remote&&part==='target')continue;
        shape(group,rect,circle,{stroke,'stroke-width':weight,fill:'transparent','data-part':part});
        if(list.length>1||remote||draft&&list.length)badge(rect);
        if(!selected)continue;
        const r=Math.max(2.2,Math.min(4.5,rect.w/6,rect.h/6));
        for(const corner of ['nw','ne','sw','se']){
          const cx=rect.x+(corner[1]==='w'?0:rect.w),cy=rect.y+(corner[0]==='n'?0:rect.h);
          annotationSvg(group,'circle',{cx,cy,r,stroke:'#007AFF','stroke-width':1.5,fill:'white',
            class:'editOnly annoKnob','data-part':part,'data-corner':corner});
        }
      }
    }
    let next=list.length;
    for(const [index,m] of list.entries()){
      if(m.id!==draft?.id)draw(m,index);
      else next=index;
    }
    if(draft)draw(draft,next);
  };
})();
