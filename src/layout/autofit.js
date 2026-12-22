'use strict';
const HeightFit=(()=>{
  const sum=values=>values.reduce((a,b)=>a+b,0);
  const gap=n=>n.gap??8;
  // Compute the envelope from the leaves up, then distribute the available
  // height from the root down. A horizontal row shares its available height.
  function envelope(n,metrics){
    if(n.type==='block')return {floor:8,...(metrics.get(n.block)||{flex:true,min:8,need:8})};
    const children=n.children.map(k=>envelope(k,metrics));
    function total(key){
      if(n.direction==='col')return sum(children.map(k=>k[key]))+gap(n)*(children.length-1);
      return Math.max(...children.map((k,i)=>k[key]+sum(n.inset?.[i]||[])));
    }
    return {children,floor:total('floor'),flex:children.some(k=>k.flex),min:total('min'),need:total('need')};
  }
  function allocate(slots,span){
    const fixed=[],flex=[],out=[];
    slots.forEach((m,i)=>(m.flex?flex:fixed).push(i));
    const text=sum(fixed.map(i=>slots[i].need));
    const minima=slots.map(m=>m.min);
    if(!flex.length){
      if(text<=span)return slots.map(m=>m.need+(span-text)/slots.length);
      return Bento.sizes(slots.map(m=>m.need),minima,span);
    }
    // Mixed layouts leave >=35% for media, except when the last readable
    // line or the physical 8 pt block floors exhaust the available space.
    if(sum(minima)>=span)return Bento.sizes(minima,minima,span);
    const budget=Math.min(text,span-sum(flex.map(i=>minima[i])),
      Math.max(span*.65,sum(fixed.map(i=>minima[i]))));
    function distribute(ids,weights,height){
      const parts=Bento.sizes(weights,ids.map(i=>minima[i]),height);
      ids.forEach((i,j)=>out[i]=parts[j]);
    }
    if(fixed.length)distribute(fixed,fixed.map(i=>slots[i].need),budget);
    distribute(flex,flex.map(()=>1),span-budget);
    return out;
  }
  function solve(group){
    const n=group[0].node;
    if(n.type!=='split')return false;
    let dirty=false;
    const col=n.direction==='col',k=n.children.length;
    // A local Alt lock is an exception only at this exact path. The rest
    // of the group still shares one solution, including nested splits.
    const auto=group.filter(x=>x.node.autoLayout);
    for(const item of group){
      const h=item.h;
      item.span=h-Math.min(gap(item.node),h/(k*1.5))*(k-1);
    }
    if(col&&auto.length){
      const slots=n.children.map((_,i)=>{
        const match=auto.map(item=>item.m.children[i]);
        return {flex:match[0].flex,min:Math.max(...match.map(m=>m.min)),need:Math.max(...match.map(m=>m.need))};
      });
      const weights=allocate(slots,Math.min(...auto.map(x=>x.span)));
      for(const {node} of auto){
        if(weights.some((w,i)=>Math.abs(w-node.weights[i])>.00001)){
          node.weights=weights.slice();dirty=true;
        }
      }
    }
    for(const item of group){
      item.heights=col?Bento.sizes(item.node.weights,item.m.children.map(m=>m.floor??8),item.span):
        item.node.children.map((_,i)=>{
          const pad=sum(item.node.inset?.[i]||[]);
          return pad<item.h-2?item.h-pad:item.h;
        });
    }
    n.children.forEach((child,i)=>{
      if(child.type==='split'&&solve(group.map(x=>({
        node:x.node.children[i],h:x.heights[i],m:x.m.children[i]
      }))))dirty=true;
    });
    return dirty;
  }
  // Share the least available space so fields in the same row line up,
  // even when only one member wraps. Dimensions use logical points.
  function align(slots,mode='auto'){
    if(!slots.length||mode==='top')return 0;
    if(mode==='auto'&&slots.some(s=>s.content>=.72*s.height))return 0;
    const spare=Math.min(...slots.map(s=>Math.max(0,s.height-s.content)));
    return spare*(mode==='middle'?.5:mode==='bottom'?1:.45);
  }
  return {solve,envelope,align};
})();
