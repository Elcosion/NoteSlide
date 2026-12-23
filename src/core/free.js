'use strict';
// All coordinates are slide points. A resize keeps the opposite edge stationary.
const FreeGeometry=(()=>{
  const limit=(x,min,max)=>Math.max(min,Math.min(max,x));
  const order=elements=>elements.slice().sort((a,b)=>a.zIndex-b.zIndex);
  function stack(elements,target,command){
    const list=order(elements),from=list.indexOf(target);
    if(from<0)return list;
    const to=limit(({front:list.length-1,back:0,up:from+1,down:from-1})[command]??from,0,list.length-1);
    list.splice(from,1);list.splice(to,0,target);
    return list;
  }
  function guides(others){
    const x=[39.5,480,920.5],y=[24,270,492];
    for(const r of others){
      x.push(r.x,r.x+r.w/2,r.x+r.w);
      y.push(r.y,r.y+r.h/2,r.y+r.h);
    }
    return {x,y};
  }
  function nearest(values,targets){
    let delta=Infinity;
    for(const value of values)for(const pos of targets)if(Math.abs(pos-value)<Math.abs(delta))delta=pos-value;
    return Math.abs(delta)<=5?delta:0;
  }
  function transform(rect,dir,dx,dy,targets,lock=false){
    const west=dir.includes('w'),north=dir.includes('n');
    const horizontal=west||dir.includes('e'),vertical=north||dir.includes('s');
    const x=rect.x+(west?rect.w:0),y=rect.y+(north?rect.h:0);
    const maxW=west?x:960-x,maxH=north?y:540-y;
    let r={...rect};
    if(dir==='move'){
      r.x+=dx;r.y+=dy;
      r.x=limit(r.x+nearest([r.x,r.x+r.w/2,r.x+r.w],targets.x),0,960-r.w);
      r.y=limit(r.y+nearest([r.y,r.y+r.h/2,r.y+r.h],targets.y),0,540-r.h);
    }else{
      const sx=west?-1:1,sy=north?-1:1;
      const w=r.w+sx*dx,h=r.h+sy*dy;
      const dw=nearest([x+sx*w],targets.x)*sx,dh=nearest([y+sy*h],targets.y)*sy;
      if(horizontal&&vertical&&lock){
        const ratio=r.w/r.h;
        const width=dw?w+dw:dh?(h+dh)*ratio:Math.abs(dx)>Math.abs(dy)?w:h*ratio;
        const max=Math.min(maxW,maxH*ratio);
        r.w=limit(width,Math.min(max,Math.max(18,18*ratio)),max);
        r.h=r.w/ratio;
      }else{
        if(horizontal)r.w=limit(w+dw,Math.min(24,maxW),maxW);
        if(vertical)r.h=limit(h+dh,Math.min(18,maxH),maxH);
      }
      if(west)r.x=x-r.w;
      if(north)r.y=y-r.h;
    }
    const on=(pts,refs)=>pts.find(p=>refs.some(t=>Math.abs(t-p)<.01));
    return {rect:r,x:on([r.x,r.x+r.w/2,r.x+r.w],targets.x),y:on([r.y,r.y+r.h/2,r.y+r.h],targets.y)};
  }
  // Keep both outer edges for distribution, use the first pick for sizing.
  function arrange(rects,action){
    const vertical=['top','middle','bottom','spreadY','height'].includes(action);
    const p=vertical?'y':'x',size=vertical?'h':'w',extent=vertical?540:960;
    const list=rects.map(r=>({...r}));
    const start=Math.min(...list.map(r=>r[p]));
    const end=Math.max(...list.map(r=>r[p]+r[size]));
    if(action.startsWith('spread')){
      if(list.length<3)return list;
      const sorted=[...list].sort((a,b)=>a[p]-b[p]);
      const gap=(end-start-list.reduce((sum,r)=>sum+r[size],0))/(list.length-1);
      if(gap<0){
        const step=(end-start)/(list.length-1);
        sorted.forEach((r,i)=>r[p]=start+i*(step-r[size]/(list.length-1)));
      }else{
        let cursor=start;
        for(const r of sorted){r[p]=cursor;cursor+=r[size]+gap}
      }
    }else for(const r of list){
      if(action==='width'||action==='height'){
        r[size]=list[0][size];r[p]=Math.min(r[p],extent-r[size]);
      }else if(['left','top'].includes(action))r[p]=start;
      else if(['right','bottom'].includes(action))r[p]=end-r[size];
      else r[p]=(start+end-r[size])/2;
    }
    return list;
  }
  return {order,stack,guides,transform,arrange};
})();
