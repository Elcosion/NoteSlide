'use strict';
// The SVG viewport uses source pixels. The slot and the returned em use points.
const SvgMetrics=(()=>{
  function scale(crop,rect,zoom=1){
    return Math.min(rect.w/crop.width,rect.h/crop.height)*zoom;
  }
  function measure(asset,block,rect,minPt=13){
    if(asset?.mimeType!=='image/svg+xml'||!rect?.w||!rect.h)return null;
    const raw=new TextDecoder().decode(Uint8Array.fromBase64(storage.source(asset).split(',')[1]));
    const xml=new DOMParser().parseFromString(sanitizeSvg(raw,true),'image/svg+xml');
    const svg=/** @type {SVGSVGElement} */(/** @type {unknown} */(xml.documentElement));
    if(svg.localName!=='svg')throw Error('SVG 解析失败');
    const hostNode=document.createElement('div');
    hostNode.style.cssText='position:fixed;top:0;left:0;opacity:0;pointer-events:none;contain:strict';
    const root=hostNode.attachShadow({mode:'closed'});
    svg.style.setProperty('width',asset.width+'px','important');
    svg.style.setProperty('height',asset.height+'px','important');
    hostNode.style.font='16px serif';
    root.append(svg);document.body.append(hostNode);
    try{
      const crop=cropBox(asset,block.imageCrop),t=block.imageTransform||original(),k=scale(crop,rect,t.zoom);
      const offset=(size,delta)=>size*(.5+(t.zoom===1?0:delta||0)/100)/k;
      const left=crop.left+crop.width/2-offset(rect.w,t.offsetX),top=crop.top+crop.height/2-offset(rect.h,t.offsetY);
      const v=svg.getBoundingClientRect();
      const viewport={left:v.left+Math.max(crop.left,left),top:v.top+Math.max(crop.top,top),
        right:v.left+Math.min(crop.left+crop.width,left+rect.w/k),bottom:v.top+Math.min(crop.top+crop.height,top+rect.h/k)};
      const visible=el=>{
        if(el.closest('defs,symbol,clipPath,mask,pattern,marker'))return false;
        const s=getComputedStyle(el);
        if(s.visibility!=='visible'||s.fill==='rgba(0, 0, 0, 0)'&&s.stroke==='none'||(s.fill==='none'||+s.fillOpacity===0)&&(s.stroke==='none'||+s.strokeOpacity===0))return false;
        for(let n=el;n;n=n.parentElement){
          const css=getComputedStyle(n);
          if(!+css.opacity||css.display==='none')return false;
        }
        return true;
      };
      const unit=m=>Math.hypot(m.c,m.d);
      const scaleFactor=k*unit(requireValue(svg.getScreenCTM()));
      let min=Infinity,minTextSnippet='',clipped=false;
      const texts=/** @type {any[]} */([]);
      let x=asset.width,y=asset.height,x2=0,y2=0;
      for(const el of svg.querySelectorAll('text,tspan,textPath,rect,path,ellipse,circle,line,polyline,polygon,use')){
        if(!visible(el))continue;
        const r=el.getBoundingClientRect();
        if(!(el.localName==='rect'&&getComputedStyle(el).fill==='rgb(255, 255, 255)')){
          x=Math.min(x,r.left-v.left);y=Math.min(y,r.top-v.top);x2=Math.max(x2,r.right-v.left);y2=Math.max(y2,r.bottom-v.top);
        }
        if(!(el instanceof SVGTextContentElement))continue;
        const m=el.getScreenCTM();
        if(!m)continue;
        for(const node of el.childNodes){
          if(node.nodeType!==3||!node.textContent?.trim())continue;
          const range=document.createRange();range.selectNodeContents(node);
          const box=range.getBoundingClientRect();
          if(!box.width||!box.height||box.right<=viewport.left||box.left>=viewport.right||box.bottom<=viewport.top||box.top>=viewport.bottom)continue;
          if(box.left<viewport.left-1||box.right>viewport.right+1||box.top<viewport.top-1||box.bottom>viewport.bottom+1)clipped=true;
          const size=parseFloat(getComputedStyle(el).fontSize)*unit(m)*k;
          const snippet=node.textContent.trim().slice(0,64);
          if(size<min){min=size;minTextSnippet=snippet}
          texts.push({snippet,effectiveFontSizePt:size});
        }
      }
      const span=(a,b,n)=>Math.max(0,Math.min(n,b)-Math.max(0,a))/n;
      return {minEffectiveFontSizePt:Number.isFinite(min)?min:null,minTextSnippet,scaleFactor,
        whitespaceRatioBeforeTrim:1-span(x,x2,asset.width)*span(y,y2,asset.height),
        hasSmallTextWarning:min<minPt,clipped,texts};
    }finally{hostNode.remove()}
  }
  return {measure,scale};
})();
