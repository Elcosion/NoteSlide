'use strict';
// Inset geometry lives in original image coordinates. All distance and
// tangency calculations use isotropic pixels, never a stretched unit square.
const Inset=(()=>{
  const finite=x=>Number.isFinite(x)&&x>=0&&x<=1;
  const box=r=>r&&finite(r.x)&&finite(r.y)&&finite(r.w)&&finite(r.h)&&
    r.w>0&&r.h>0&&r.x+r.w<=1.00000001&&r.y+r.h<=1.00000001;
  function valid(list){
    const ids=new Set();
    return Array.isArray(list)&&list.every(m=>{
      if(!m||!m.id||typeof m.id!=='string'||ids.has(m.id))return false;
      ids.add(m.id);
      return ['rect','circle'].includes(m.shape)&&box(m.source)&&box(m.target)&&
        (m.lineWidthPt==null||Number.isFinite(m.lineWidthPt)&&m.lineWidthPt>0&&m.lineWidthPt<=20)&&
        (m.borderColor==null||/^#[0-9a-f]{6}$/i.test(m.borderColor))&&
        (m.showConnectors==null||typeof m.showConnectors==='boolean');
    });
  }
  const norm=(r,a)=>({x:r.x/a.width,y:r.y/a.height,w:r.w/a.width,h:r.h/a.height});
  const pixels=(r,a)=>({x:r.x*a.width,y:r.y*a.height,w:r.w*a.width,h:r.h*a.height});
  const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*
    Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  function fit(r,ratio){
    const w=Math.min(r.w,r.h*ratio),h=w/ratio;
    return {x:r.x+(r.w-w)/2,y:r.y+(r.h-h)/2,w,h};
  }
  function place(source,bounds,avoid=[],density=(_r)=>0){
    const {x,y,w,h}=bounds,p=Math.min(w,h)*.045;
    const zoom=Math.min(3.5,w*.4/source.w,h*.42/source.h);
    const width=source.w*zoom,height=source.h*zoom;
    const choices=[];
    for(const u of [x+p,x+w-width-p])for(const v of [y+p,y+h-height-p]){
      const rect={x:u,y:v,w:width,h:height};
      const dist=Math.hypot(u+width/2-source.x-source.w/2,v+height/2-source.y-source.h/2);
      const blocked=avoid.reduce((n,r)=>n+overlap(rect,r),0);
      const score=(overlap(source,rect)*100+blocked*12)/(width*height)+density(rect)-.18*dist/Math.hypot(w,h);
      choices.push({rect,score});
    }
    return choices.sort((a,b)=>a.score-b.score)[0].rect;
  }
  function tangents(a,b,circle){
    const ax=a.x+a.w/2,ay=a.y+a.h/2,bx=b.x+b.w/2,by=b.y+b.h/2;
    const dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy);
    if(circle){
      const r=a.w/2,s=b.w/2;
      if(d<=r+s)return [];
      const cos=(r-s)/d,sin=Math.sqrt(Math.max(0,1-cos*cos));
      return [-1,1].map(side=>{
        const nx=(dx*cos-side*dy*sin)/d,ny=(dy*cos+side*dx*sin)/d;
        return {x1:ax+nx*r,y1:ay+ny*r,x2:bx+nx*s,y2:by+ny*s};
      });
    }
    if(overlap(a,b))return [];
    // Connect corresponding support corners of the two rectangles. If
    // edges are collinear choose the shortest segment on each side.
    const corners=r=>[[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h]];
    const left=corners(a),right=corners(b),points=[...left,...right];
    const best=new Map();
    for(const [x1,y1] of left)for(const [x2,y2] of right){
      const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
      if(len<1e-6)continue;
      const signs=points.map(([x,y])=>dx*(y-y1)-dy*(x-x1));
      const side=Math.min(...signs)>=-1e-6?1:Math.max(...signs)<=1e-6?-1:0;
      if(side&&len<(best.get(side)?.len??Infinity))best.set(side,{len,line:{x1,y1,x2,y2}});
    }
    return [...best.values()].map(s=>s.line);
  }
  return {valid,norm,pixels,fit,place,tangents};
})();
