'use strict';
function createSlide(layout,subtitle=false){return Bento.createSlide(layout,subtitle,project)}
// Template application places existing content into the new geometry. Never
// discard unmatched payloads: custom blocks reflow and surplus cards wait in
// the slide stash until a larger template or explicit recovery is requested.
function switchLayout(s,layout,doc=project){
  // Template inference consumes geometry. Restore the uncollapsed caption
  // slots first so a projected 0 pt caption never becomes a stored zero weight.
  function expandCaptions(slide){
    const hidden=allCards(slide).filter(b=>Bento.isCaption(b)&&!b.rect.h);
    if(!hidden.length)return;
    for(const b of hidden)Bento.openCaption(b,true);
    try{Bento.layout(slide,doc.theme)}
    finally{for(const b of hidden)Bento.openCaption(b,false)}
  }
  expandCaptions(s);
  const pool=allElements(s),surplus=[];
  for(const key of ['hiddenHeader','stashedFooterCard','stashedFooterWeight','headerConfig'])delete s[key];
  const target=Bento.createSlide(layout,pool.some(n=>n.role==='page-subtitle'&&plain(n.doc)),doc);
  expandCaptions(target);
  const take=predicate=>{
    const i=pool.findIndex(predicate);
    if(i>=0) return pool.splice(i,1)[0];
  };
  const title=n=>['cover-title','page-title','thanks-title','section-title'].includes(n.role);
  const content=n=>n.type==='text'?!!plain(n.doc):n.type==='image'?!!n.imageAssetId:true;
  const caption=n=>['caption','body'].includes(n.kind);
  for(const t of target.elements){
    if(t.type==='text'){
      const from=take(n=>n.type==='text'&&(n.role===t.role||(title(n)&&title(t))))||
        (title(t)&&take(n=>n.type==='text'&&!n.role&&content(n)));
      if(from){
        t.id=from.id;
        if(from.tinted!=null)t.tinted=from.tinted;
        t.doc=from.doc;
        for(const key of ['accentSlot']) if(key in from)t[key]=from[key];
      }
      continue;
    }
    // A wide-figure template has two note roles, a normal grid has none.
    // Prefer the same role, then reuse an unassigned card for spare slots.
    const from=take(n=>n.type==='card'&&n.role===t.role)||
      take(n=>n.type==='card'&&!n.blocks.some(b=>b.type==='image'))||
      take(n=>n.type==='card');
    const pending=from?.blocks.slice()||[];
    if(from){
      t.id=from.id;
      for(const key of ['aiLock','cardKey','tinted','revealStep','paperLook','paperSize','hiddenParts'])if(from[key]!=null)t[key]=from[key];
      if(from.accent){
        for(const k of ['slot','customColor','visible']) if(k in from.accent)t.accent[k]=from.accent[k];
      }else t.accent.visible=false;
    }
    for(const [index,b] of t.blocks.entries()){
      const i=pending.findIndex(node=>node.type===b.type&&
        (b.type!=='text'||node.kind===b.kind||(caption(node)&&caption(b))));
      const old=i>=0?pending.splice(i,1)[0]:(!from&&take(n=>!n.role&&n.type===b.type));
      if(!old) continue;
      if(old.type==='text'){
        b.id=old.id;
        b.doc=old.doc;
        b.verticalAlign=old.verticalAlign||b.verticalAlign;
        if(old.verticalAlign)b.manualAlign=true;
      }else t.blocks[index]={...old,rect:b.rect};
    }
    if(!pending.length) continue;
    if(!pending.some(content)){
      // Keep custom empty placeholders available without forcing them on a
      // destination layout that has no matching slots.
      const extra={...from,id:uid(),blocks:pending};
      delete extra.cardKey;
      surplus.push(extra);
      continue;
    }
    // Custom V3 cards may have more blocks than the template. Preserve their
    // order and use the new card's body area with proportional row heights.
    t.blocks=from.blocks;
    const room=t.rect.h-32, gap=Math.min(6,room/(2*t.blocks.length));
    const available=room-gap*(t.blocks.length-1);
    const total=t.blocks.reduce((h,b)=>h+Math.max(1,b.rect.h),0);
    let y=24;
    t.accent.rect={x:16,y:12,w:32,h:4};t.accent.orientation='h';
    for(const b of t.blocks){
      const h=available*Math.max(1,b.rect.h)/total;
      b.rect={x:16,y,w:t.rect.w-32,h};
      y+=h+gap;
    }
  }
  s.sourceTemplate=layout;
  if(s.sectionAccent){delete s.sectionAccent;delete s.hideFooter}
  if(layout==='thank-you-minimal'){s.thankAccent=target.thankAccent;s.hideFooter=true}
  else if(s.thankAccent){delete s.thankAccent;delete s.hideFooter}
  if(layout==='section-divider'){s.sectionAccent=target.sectionAccent;s.hideFooter=true}
  s.elements=target.elements;
  s.stash=surplus;
  for(const n of pool){
    if(layout!=='blank'&&!n.role&&n.type!=='card'){
      n.zIndex=s.elements.length;
      s.elements.push(n);
    }else if(n.type==='card'||content(n)) s.stash.push(n);
  }
  if(!s.stash.length) delete s.stash;
  Bento.upgrade(s,false,true);
}
