'use strict';
const Identity=(()=>{
  // Cluster near-identical colors. Ignore background, anti-aliased alpha and
  // neutral extremes; preserve the dominant sampled RGB as palette slot one.
  function palette(rgba){
    const buckets=new Map();
    for(let i=0;i<rgba.length;i+=4){
      const r=rgba[i],g=rgba[i+1],b=rgba[i+2],a=rgba[i+3];
      const hi=Math.max(r,g,b),lo=Math.min(r,g,b);
      if(a<160||hi<30||lo>230)continue;
      const key=(r>>4)*256+(g>>4)*16+(b>>4);
      const v=buckets.get(key)||[0,0,0,0,0];
      v[0]+=r;v[1]+=g;v[2]+=b;v[3]++;v[4]+=1+(hi-lo)/80;
      buckets.set(key,v);
    }
    if(!buckets.size)return null;
    const [r,g,b,n]=[...buckets.values()].sort((a,b)=>b[4]-a[4])[0];
    const color=[r/n,g/n,b/n],hex=rgb=>'#'+rgb.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('').toUpperCase();
    const hi=Math.max(...color),lo=Math.min(...color),delta=hi-lo||1;
    const hue=hi===color[0]?(g-b)/n/delta:hi===color[1]?2+(b-r)/n/delta:4+(r-g)/n/delta;
    const rest=[1.2,3.1,4.9,2.2,4].map((offset,i)=>{
      const h=hue+offset+6,l=i%2?.51:.43,s=.68;
      return hex([0,8,4].map(k=>{
        const t=(k+2*h)%12;
        return 255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(t-3,9-t,1)));
      }));
    });
    return [hex(color),...rest];
  }
  function pair(r,mode){
    const h=r.h;
    if(mode!=='joint'){
      const w=Math.min(r.w,160);
      return {primary:r,secondary:{x:r.x+r.w/2>480?40:920-w,y:18,w,h:Math.min(h,42)}};
    }
    const w=Math.min(r.w,440),gap=16;
    const right=r.x+r.w/2>480;
    const x=Math.max(0,Math.min(960-w*2-gap,right?r.x-w-gap:r.x));
    return {primary:{...r,x:right?x+w+gap:x,w},secondary:{...r,x:right?x:x+w+gap,w},divider:{x:x+w+gap/2,y:r.y+h*.16,w:.65,h:h*.68}};
  }
  function header(rect,logos){
    let left=rect.x,right=left+rect.w;
    for(const r of [logos.primary,logos.secondary]){
      if(r.y+r.h<=rect.y||r.y>=rect.y+rect.h)continue;
      if(r.x+r.w/2<480)left=Math.max(left,r.x+r.w+12);
      else right=Math.min(right,r.x-12);
    }
    return right-left>=100?{...rect,x:left,w:right-left}:rect;
  }
  return {palette,pair,header};
})();
