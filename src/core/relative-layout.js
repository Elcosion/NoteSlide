'use strict';
// Solve once in page points. Subsequent GUI edits remain ordinary free-layer
// operations. No ephemeral debug label is persisted in the presentation.
const RelativeLayout=(()=>{
  const positions=['left','right','above','below','top-left','top-right','bottom-left','bottom-right','center'];
  const semantic=s=>['relativeTo','position','matchWidthOf','matchHeightOf','avoidOverlapWith','offset'].some(k=>s[k]!=null);
  function locate(s,id){
    if(typeof id!=='string'||!id)throw Error('定位目标必须为 ID');
    if(id==='page'||id===s.id)return {x:0,y:0,w:960,h:540};
    const nodes=[...s.elements,...s.elements.flatMap(n=>n.blocks||[]),...s.freeElements||[]];
    const matches=nodes.filter(n=>n.id===id||n.table?.id===id||n.cardKey===id||n.elementKey===id);
    if(matches.length!==1)throw Error('未找到唯一定位目标 '+id);
    const n=matches[0],parent=s.elements.find(c=>c.blocks?.includes(n));
    return parent?{...n.rect,x:n.rect.x+parent.rect.x,y:n.rect.y+parent.rect.y}:n.rect;
  }
  function solve(s,spec,base=spec.rect||{}){
    const position=spec.position??(spec.relativeTo?'center':null);
    const anchor=spec.relativeTo||position?locate(s,spec.relativeTo??'page'):null;
    const w=spec.matchWidthOf!=null?locate(s,spec.matchWidthOf).w:base.w;
    const h=spec.matchHeightOf!=null?locate(s,spec.matchHeightOf).h:base.h;
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>960||h>540)throw Error('无效的定位尺寸');
    let {x,y}=base;
    if(anchor){
      if(!positions.includes(position))throw Error('未知相对位置 '+position);
      x=position==='left'?anchor.x-w:position==='right'?anchor.x+anchor.w:
        position.endsWith('-left')?anchor.x:position.endsWith('-right')?anchor.x+anchor.w-w:anchor.x+(anchor.w-w)/2;
      y=position==='above'?anchor.y-h:position==='below'?anchor.y+anchor.h:
        position.startsWith('top-')?anchor.y:position.startsWith('bottom-')?anchor.y+anchor.h-h:anchor.y+(anchor.h-h)/2;
    }
    const delta=spec.offset??[0,0];
    if(!Array.isArray(delta)||delta.length!==2||![x,y,...delta].every(Number.isFinite))throw Error('无效的定位偏移');
    const avoid=spec.avoidOverlapWith??[];
    if(!Array.isArray(avoid)||avoid.length>160)throw Error('最多指定 160 个避让目标');
    const obstacles=avoid.map(id=>locate(s,id));
    const clampX=t=>Math.max(0,Math.min(t,960-w)),clampY=t=>Math.max(0,Math.min(t,540-h));
    const x0=clampX(x+delta[0]),y0=clampY(y+delta[1]);
    // The closest feasible point is the request itself, or lies on one or
    // two boundaries of the forbidden rectangles expanded by this box.
    const xs=new Set([x0]),ys=new Set([y0]);
    for(const r of obstacles){
      xs.add(clampX(r.x-w));xs.add(clampX(r.x+r.w));
      ys.add(clampY(r.y-h));ys.add(clampY(r.y+r.h));
    }
    let best,score=Infinity;
    for(const x of xs)for(const y of ys){
      const d=(x0-x)**2+(y0-y)**2;
      if(d>=score||obstacles.some(r=>x+w>r.x+1e-7&&x<r.x+r.w-1e-7&&y+h>r.y+1e-7&&y<r.y+r.h-1e-7))continue;
      best={x,y,w,h};score=d;
    }
    if(!best)throw Error('无可用空白位置，无法避让');
    return best;
  }
  function compile(s,specs){
    const entries=s.freeElements,done=new Set(),stack=new Set();
    function resolve(i){
      if(done.has(i))return;
      if(stack.has(i))throw Error('相对定位存在循环依赖');
      stack.add(i);
      const spec=specs[i],n=entries[i];
      if(semantic(spec)){
        for(const id of [spec.relativeTo,spec.matchWidthOf,spec.matchHeightOf,...spec.avoidOverlapWith||[]]){
          if(id==null)continue;
          const j=entries.findIndex(item=>item.id===id||item.elementKey===id);
          if(j>=0)resolve(j);
        }
        n.rect=solve(s,spec);
        if(n.table)n.table.rect={...n.rect};
        n.placement={mode:'free',rect:{...n.rect}};
      }
      stack.delete(i);done.add(i);
    }
    entries.forEach((_,i)=>resolve(i));
  }
  return {semantic,locate,solve,compile};
})();
