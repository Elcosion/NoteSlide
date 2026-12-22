'use strict';
// Coordinates are frozen at pointer-down. Each candidate frame and the final
// commit use the same snapshot, even if Alt changes halfway through a drag.
const Seams=(()=>{
  function capture(s,index,theme){
    const gaps=Bento.layout(s,theme),g=gaps[index];
    const axis=g.direction==='row'?'x':'y';
    const parallel=gaps.filter(other=>!other.inner&&!other.header&&other.direction===g.direction);
    const candidates=g.inner||g.header?[]:parallel.filter(n=>n.node!==g.node);
    const linked=candidates.filter(n=>Math.abs(n[axis]-g[axis])<=1.5);
    const saved=linked.map(n=>n.node.weights.slice());
    // Capture sibling weights once. The modifier may change after the first
    // frame, so simply skipping future broadcasts would leave stale deltas.
    const followers=[];
    const source=g.inner&&s.cards[g.cardId];
    function remember(node){
      if(node?.type!=='split')return;
      const weights=node.weights.slice(),auto=node.autoLayout;
      followers.push(()=>{
        node.weights=weights.slice();
        if(auto==null)delete node.autoLayout;
        else node.autoLayout=auto;
      });
      node.children.forEach(remember);
    }
    if(source?.syncGroupId){
      for(const c of Object.values(s.cards)){
        if(c===source||c.syncGroupId!==source.syncGroupId)continue;
        remember(c.contentTree);
        const ratio=c.bannerSplitRatio;
        if(c.variant==='banner')followers.push(()=>c.bannerSplitRatio=ratio);
      }
    }
    return {g,gaps,index,theme,axis,linked,saved,candidates,followers};
  }
  function adjust(s,plan,delta,alt=false){
    const {g,axis,linked,saved,candidates}=plan;
    const linkedNow=!alt&&linked.length>0;
    let aligned=false;
    if(alt)plan.followers.forEach(restore=>restore());
    if(alt)linked.forEach((other,i)=>other.node.weights=saved[i].slice());
    const targets=linkedNow?[g,...linked]:[g];
    if(delta!==null&&!g.inner&&!g.header){
      // Intersect feasible intervals rather than allowing any follower to
      // drift away when an adjacent branch reaches its minimum size.
      const lo=Math.max(...targets.map(n=>n[axis]-n.widths[n.i]+n.mins[n.i]));
      const hi=Math.min(...targets.map(n=>n[axis]+n.widths[n.i+1]-n.mins[n.i+1]));
      let pos=clamp(g[axis]+delta,lo,hi);
      if(!alt){
        const snap=candidates.filter(n=>!linked.includes(n)&&n[axis]>=lo&&n[axis]<=hi&&Math.abs(n[axis]-pos)<=7)
          .sort((a,b)=>Math.abs(a[axis]-pos)-Math.abs(b[axis]-pos))[0];
        if(snap){aligned=true;pos=snap[axis]}
      }
      delta=pos-g[axis];
    }
    for(const n of targets){
      const diff=delta===null?null:g[axis]+delta-n[axis];
      Bento.resize(s,n,diff,true,alt);
    }
    const positions=Bento.layout(s,plan.theme);
    return {positions,active:positions[plan.index],guide:aligned||linkedNow,aligned};
  }
  return {capture,adjust};
})();
