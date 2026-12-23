'use strict';
// n.rect remains in page points for v4 readers. Only the normalized attachment
// is authoritative during card reflow. No source bytes or text live in placement.
const Placement=(()=>{
  const belongs=(n,c)=>n.placement?.mode==='anchored'&&n.placement.parentCardId===c.id;
  function free(n){
    n.placement={mode:'free',rect:{...n.rect}};
    return n;
  }
  function anchor(n,c){
    const r=n.rect,b=c.rect;
    n.placement={mode:'anchored',parentCardId:c.id,
      rect:{x:(r.x-b.x)/b.w,y:(r.y-b.y)/b.h,w:r.w/b.w,h:r.h/b.h}};
    return n;
  }
  function position(s,n,r){
    n.rect={...r};if(n.table)n.table.rect={...r};
    const c=n.placement?.mode==='anchored'&&s.cards[n.placement.parentCardId];
    return c?anchor(n,c):free(n);
  }
  function project(s){
    for(const n of s.freeElements||[]){
      const p=n.placement;
      if(p?.mode!=='anchored'){free(n);continue}
      const b=s.cards[p.parentCardId]?.rect,r=p.rect;
      if(!b||!r)continue;
      n.rect={x:b.x+r.x*b.w,y:b.y+r.y*b.h,w:r.w*b.w,h:r.h*b.h};
      if(n.table)n.table.rect={...n.rect};
    }
  }
  function clone(n){
    const item=structuredClone(n);
    item.id=uid();delete item.locked;
    if(item.table)item.table.id=uid();
    for(const a of [...item.annotations||[],...item.magnifiers||[]])a.id=uid();
    return item;
  }
  function copyAnchors(source,c,dest,to){
    const items=(source.freeElements||[]).filter(n=>belongs(n,c)).map(n=>{
      const copy=clone(n);copy.placement.parentCardId=to.id;
      for(const b of to.blocks)if(b.detachedId===n.id)b.detachedId=copy.id;
      return copy;
    });
    // A page-level detached object stays on the source page. Its empty
    // reservation must never restore another card's detached object.
    for(const b of to.blocks)if(b.detachedId&&!items.some(n=>n.id===b.detachedId))delete b.detachedId;
    if(items.length)(dest.freeElements??=[]).push(...items);
    return items;
  }
  function absolute(c,b){
    return {...b.rect,x:c.rect.x+b.rect.x,y:c.rect.y+b.rect.y};
  }
  function lift(c,b){
    const rect=absolute(c,b),block=structuredClone(b);
    delete block.placement;
    if(b.type==='table'){
      block.rect={...rect};return free({id:uid(),type:'free-table',rect,table:block});
    }
    return free({...block,type:'free-'+b.type,rect,...(b.type==='text'?{paddingPt:0}: {})});
  }
  function flow(n){
    const b=structuredClone(n.table||n);
    b.type=n.type.slice(5);b.placement={mode:'flow'};
    delete b.autoWidth;delete b.locked;delete b.zIndex;
    if(b.type==='text'){b.kind??='body';b.label??='文字';b.color??=ink}
    return b;
  }
  function append(s,n){
    const list=s.freeElements??=[];
    n.zIndex=Math.max(0,...list.map(b=>b.zIndex))+1;
    list.push(n);
    return n;
  }
  function detach(s,c,b,copy=false){
    if(!c?.blocks.includes(b)||b.detachedId)return null;
    const n=lift(c,b);
    if(copy)return append(s,clone(n));
    if(c.step===b||c.title===b)Bento.removeBlock(c,b);
    else{
      // Keep the original split leaf by reference; the slot has no payload.
      const rect=b.rect;
      for(const key of Object.keys(b))delete b[key];
      Object.assign(b,{type:'image',id:uid(),rect,detachedId:n.id,placement:{mode:'flow'}});
    }
    return append(s,n);
  }
  function origin(s,n){
    for(const c of Object.values(s.cards)){
      const b=c.blocks.find(b=>b.detachedId===n.id);
      if(b)return {c,b};
    }
    return null;
  }
  function remove(s,n){
    const target=origin(s,n);
    if(target)Bento.removeBlock(target.c,target.b);
    s.freeElements=s.freeElements.filter(x=>x!==n);
  }
  function attach(s,n,c){
    const target=origin(s,n),b=flow(n);
    if(target&&target.c===c){
      const slot=target.b,r=slot.rect;
      for(const k of Object.keys(slot))delete slot[k];
      Object.assign(slot,b,{rect:r});
      s.freeElements=s.freeElements.filter(x=>x!==n);
      return slot;
    }
    remove(s,n);
    Bento.addBlock(c,b,null,'col');return b;
  }
  function grid(s,nodes,direction='grid'){
    if(!nodes.length||nodes.some(n=>n.locked||!s.freeElements?.includes(n)))return false;
    const count=nodes.length;
    const width=direction==='row'?count:direction==='col'?1:Math.min(4,count===3?3:Math.ceil(Math.sqrt(count)));
    const list=nodes.map(n=>{
      const b=flow(n);
      b.rect={x:16,y:16,w:248,h:148};
      return Bento.prepare({type:'card',id:uid(),rect:{x:0,y:0,w:280,h:180},blocks:[b],
        style:{fill:'#FFFFFF',borderColor:'#EBEBED',borderWidthPt:.5,radiusPt:17,shadow:true},
        accent:{visible:false,orientation:'h',slot:0,rect:{x:16,y:14,w:28,h:4}}});
    });
    if(!Bento.insertGrid(s,list,width))return false;
    for(const n of nodes)remove(s,n);
    return true;
  }
  return {free,anchor,position,project,clone,belongs,copyAnchors,absolute,append,detach,lift,flow,origin,remove,attach,grid};
})();
