'use strict';
// Capture on the deck so a disappearing node never strands a gesture.
// A drag only projects a candidate into this page's DOM. Commit once on release.
function trackSheet(e,move,finish){
  const deck=$('deck'),sheet=pages[current],id=e.pointerId;
  const rect=sheet.getBoundingClientRect(),unit=960/rect.width;
  let last,frame,active=false;
  e.preventDefault();e.stopPropagation();
  deck.setPointerCapture(id);
  const controller=new AbortController(),opts={signal:controller.signal};
  function update(ev){
    last=ev;
    if(active||Math.hypot(e.clientX-ev.clientX,e.clientY-ev.clientY)>3){
      if(!active){active=dragging=true;deck.classList.add('moving')}
      if(!frame)frame=requestAnimationFrame(flush);
    }
  }
  function flush(){
    frame=null;
    if(sheet===pages[current]&&last)move((last.clientX-e.clientX)*unit,(last.clientY-e.clientY)*unit,
      (last.clientX-rect.left)*unit,(last.clientY-rect.top)*unit,last);
  }
  function end(ev){
    if(ev.pointerId!=null&&ev.pointerId!==id)return;
    controller.abort();
    if(deck.hasPointerCapture(id))deck.releasePointerCapture(id);
    if(ev.type==='pointerup')update(ev);
    cancelAnimationFrame(frame);
    if(active)flush();
    dragging=false;deck.classList.remove('moving');
    if(active)finish(ev.type==='pointerup'&&!MaterialLibrary.dropping(ev)&&sheet===pages[current],sheet===pages[current]);
  }
  deck.addEventListener('pointermove',ev=>{if(ev.pointerId===id)update(ev)},opts);
  for(const type of ['pointerup','lostpointercapture','pointercancel'])deck.addEventListener(type,end,opts);
  window.addEventListener('blur',end,opts);
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape')end(ev)},opts);
}
function movePill(el,g){
  el.style.left=g.x+'pt';el.style.top=g.y+'pt';
  if(g.banner)el.style.height=g.height+'pt';
}
// Share the geometry-only path with automatic reflow. Do not replace fields
// while a caret, IME composition or selection is live.
function projectPills(page,candidate,positions,gap,byId,pills){
  const lookup=n=>byId?byId.get(n.id):nodeEl(n);
  pills??=page.querySelectorAll(':scope > .seamHandle');
  for(const c of candidate.elements){
    const card=lookup(c);
    applyRect(card,c.rect);
    if(c.type!=='card')continue;
    const stripe=card.querySelector('.stripe');
    if(stripe){
      applyRect(stripe,c.accent.rect);
      if(gap?.banner&&c.id===gap.cardId)stripe.classList.add('seamHot');
    }
    const grips=card.querySelectorAll('.blockGrip');
    c.blocks.forEach((b,j)=>{
      const block=lookup(b);
      applyRect(block,b.rect);
      block.hidden=grips[j].hidden=!!b.detachedId||!b.rect.h||!b.rect.w;
      if(b.type==='table')projectRows(block.firstElementChild,b);
      positionHandle(grips[j],b.rect);
      if(b.imageCrop&&block.querySelector('.cropView')){
        const r=cropBox(page.doc.assets[b.imageAssetId],b.imageCrop);
        const [x,y,w,h]=fitRect(block,r.width,r.height);
        applyRect(block.querySelector('.cropView'),{x,y,w,h});
      }
      if(b.annotations?.length||b.magnifiers?.length)projectAnnotations(block,b);
      if(b.compareAssetId)FigureSuite.fit(block,b);
      if(page===pages[current]&&b.id===selected?.id&&b.imageAssetId)FigureTools.info(b,project.assets[b.imageAssetId]);
    });
  }
  for(const n of candidate.freeElements||[]){
    if(n.placement?.mode!=='anchored')continue;
    const el=lookup(n.table||n);
    if(el)applyRect(el,n.rect);
    if(page===pages[current]&&n.id===selected?.id&&n.imageAssetId)FigureTools.info(n,project.assets[n.imageAssetId]);
  }
  positions.forEach((g,j)=>pills[j]&&movePill(pills[j],g));
}
function drawPills(page,gaps){
  const s=page.doc.slides[+page.dataset.index];
  Reveal.badges(s);
  for(const c of Object.values(s.cards)){
    const grip=element(nodeEl(c),'div','cardGrab editOnly');
    grip.title='拖动整张便签，靠近边缘停靠或拖到中心互换';
    grip.onpointerdown=e=>{
      if(e.button||preview||cropping||annotating||c.layoutLocked)return;
      select(c);beginDock(e,c,null);
    };
    if(!c.syncGroupId)continue;
    const link=button(nodeEl(c),'','取消此便签同步','',()=>{
      if(preview||cropping)return;
      record('','取消便签同步');Bento.unsync(s,[c]);paint(current);select(c);
    });
    link.className='syncLink editOnly';
    link.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 15l6-6M7 11l-2 2a4 4 0 0 0 6 6l2-2M11 7l2-2a4 4 0 0 1 6 6l-2 2"/></svg>';
  }
  for(const [i,gap] of gaps.entries()){
    const cls=gap.banner?'bannerGrip':'pill '+gap.direction+(gap.inner?' inner':'')+(gap.header?' headerPill':'');
    const el=element(page,'div','editOnly seamHandle '+cls);
    movePill(el,gap);
    if(gap.banner){
      const stripe=nodeEl(s.cards[gap.cardId].accent);
      el.classList.toggle('ghostGrip',!stripe);
      el.onpointerenter=()=>stripe?.classList.add('seamHot');
      el.onpointerleave=()=>{if(!el.classList.contains('held'))stripe?.classList.remove('seamHot')};
    }
    el.title=gap.header?'拖动调整页眉高度 · 双击复位':gap.banner?'拖动调整标签宽度 · 双击复位':
      gap.inner?'拖动锁定比例 · 按 Alt 仅调整这张便签 · 双击恢复自动排版':'拖动调整比例 · 按 Alt 独立调整 · 双击均分';
    el.onpointerdown=e=>{
      if(e.button!==0||preview||cropping)return;
      // Pointer capture normally redirects dblclick to the capture target.
      const now=performance.now();
      if(now-(el.lastTap??-Infinity)<400){
        e.preventDefault();e.stopPropagation();
        record('',gap.inner?'恢复自动排版':gap.header?'复位页眉高度':'均分便签');Seams.adjust(s,Seams.capture(s,i,page.doc.theme),null,e.altKey);HumanEdits.seams(s,gap);
        Bento.enableFonts(s);paint(current);
        if(gap.inner){AutoFit.flush(page);message('已恢复自动排版')}
        return;
      }
      el.lastTap=now;
      clearEditing();activeElement().blur();
      const candidate=structuredClone(s),model=Seams.capture(candidate,i,page.doc.theme);
      const byId=new Map(allCards(s).map(n=>[n.id,nodeEl(n)]));
      const pills=page.querySelectorAll(':scope > .seamHandle');
      let delta,tip,guide,alt;
      trackSheet(e,(dx,dy,_x,_y,last)=>{
        el.lastTap=null;
        el.classList.add('held');
        delta=gap.direction==='row'?dx:dy;
        alt=last.altKey;
        if(!alt&&!gap.header&&!gap.banner){
          const span=gap.pair;
          for(const fraction of [1/3,.5,2/3]){
            const target=span*(fraction-gap.ratio);
            if(Math.abs(delta-target)<5)delta=target+(delta-target)*.12;
          }
        }
        const result=Seams.adjust(candidate,model,delta,alt);
        const {positions,active}=result;
        projectPills(page,candidate,positions,gap,byId,pills);
        if(result.guide){
          const vertical=gap.direction==='row',r=Bento.bounds(candidate,page.doc.theme);
          guide??=element(page,'div','seamGuide editOnly');
          guide.hidden=false;
          guide.style[vertical?'height':'width']=(vertical?r.h:r.w)+'pt';
          guide.style.left=(vertical?active.x:r.x+r.w/2)+'pt';
          guide.style.top=(vertical?r.y+r.h/2:active.y)+'pt';
        }else if(guide)guide.hidden=true;
        tip??=element(page,'span','editOnly ratioTip');
        const percent=Math.round(100*(active.banner?candidate.cards[gap.cardId].bannerSplitRatio:active.ratio));
        tip.textContent=active.header?Math.round(active.start)+' pt':
          (result.aligned?'已对齐 · ':'')+percent+'% : '+(100-percent)+'%';
        movePill(tip,{x:active.x,y:active.y});
      },(commit,same)=>{
        if(commit){
          const dimension=gap.direction==='row'?'宽度':'高度';
          record('',gap.header?'调整页眉高度':gap.banner?'调整结论标签宽度':'调整'+(gap.inner?'内容块':'便签')+dimension);
          Seams.adjust(s,Seams.capture(s,i,page.doc.theme),delta,alt);HumanEdits.seams(s,gap);
          Bento.enableFonts(s);
          if(alt&&gap.inner&&s.cards[gap.cardId].syncGroupId)message('仅锁定当前便签的比例，双击拖条可恢复整组同步');
        }
        if(same)paint(current);
      });
    };
  }
}
function beginDock(e,c,block){
  const s=slide(),sheet=pages[current],bounds=Bento.bounds(s,project.theme);
  let highlight,target,edge;
  function contains(r,x,y,margin=0){
    return x>=r.x-margin&&x<=r.x+r.w+margin&&y>=r.y-margin&&y<=r.y+r.h+margin;
  }
  function zone(r,x,y,pageEdge=false){
    const l=x-r.x,t=y-r.y;
    const sides={left:l,right:r.w-l,top:t,bottom:r.h-t};
    if(!pageEdge){sides.left/=r.w;sides.right/=r.w;sides.top/=r.h;sides.bottom/=r.h}
    const near=Object.keys(sides).sort((a,b)=>sides[a]-sides[b])[0];
    return sides[near]<=(pageEdge?18:.25)?near:pageEdge?null:'center';
  }
  trackSheet(e,(_,__,x,y)=>{
    if(!highlight)highlight=box(sheet,'editOnly dockPreview',[0,0,0,0]);
    highlight.hidden=true;edge=null;target=null;
    let r;
    if(block){
      target=c.blocks.find(n=>n!==block&&contains(n.rect,x-c.rect.x,y-c.rect.y));
      if(!target)return;
      r={...target.rect,x:target.rect.x+c.rect.x,y:target.rect.y+c.rect.y};
    }else{
      if(!contains(bounds,x,y,18))return;
      edge=zone(bounds,x,y,true);
      if(edge)r={...bounds};
      else{
        target=s.elements.find(n=>n!==c&&n.type==='card'&&contains(n.rect,x,y));
        if(!target)return;
        r={...target.rect};
      }
    }
    edge??=zone(r,x,y);
    if(edge!=='center'){
      const col=edge==='left'||edge==='right',size=col?'w':'h';
      r[size]*=target ? .5 : .25;
      if(edge==='right'||edge==='bottom')r[col?'x':'y']+=r[size]*(target?1:3);
    }
    highlight.hidden=false;
    highlight.textContent=({left:'插入左侧',right:'插入右侧',top:'插入上方',bottom:'插入下方',center:'交换'})[edge];
    applyRect(highlight,r);
  },commit=>{
    highlight?.remove();
    if(!commit||!edge)return;
    const draft=structuredClone(s);
    function apply(node){
      const cards=node.elements,card=cards.find(n=>n.id===c.id);
      const to=(block?card.blocks:cards).find(n=>n.id===target?.id);
      return block?Bento.reorder(card,card.blocks.find(n=>n.id===block.id),to,edge):Bento.dock(node,card,to||null,edge);
    }
    if(apply(draft)===false)return message('此处空间不足，请调整相邻块的比例。');
    record('',block?'重排内容块':'重排便签');apply(s);HumanEdits.mark(block||c,'position');paint(current);select(block||c);
  });
}
