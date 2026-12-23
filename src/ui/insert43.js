'use strict';
const Insert43=(()=>{
  let armed=false,draft,abortGesture;
  const transient=()=>draft&&slide()?.freeElements?.includes(draft)&&!plain(draft.doc).trim()?draft:null;
  const busy=()=>preview||isPresenting()||cropping||annotating||dragging||!host.idle();
  function point(ev,r){
    return {x:clamp((ev.clientX-r.left)*960/r.width,0,960),y:clamp((ev.clientY-r.top)*540/r.height,0,540)};
  }
  function arm(on=!armed){
    armed=!!on;
    if(!armed)abortGesture?.();
    $('deck').classList.toggle('writing',armed);
    $('freeText').setAttribute('aria-pressed',String(armed));
    if(armed){
      $('stage').focus({preventScroll:true});clearEditing();select(null);
      message('单击输入文字，拖动设置宽度 · Esc 取消');
    }
  }
  // A newly focused, empty box is a draft. The first actual text change
  // commits it via the normal rich-text history, including IME and formulas.
  function discard(){
    const n=draft;
    if(!n)return;
    draft=null;
    if(plain(n.doc).trim())return;
    const s=project.slides.find(s=>s.freeElements?.includes(n));
    if(!s)return;
    s.freeElements.splice(s.freeElements.indexOf(n),1);
    nodeEl(n)?.remove();
    if(s===slide()&&selected===n)select(null);
    const p=pages[project.slides.indexOf(s)];
    if(p)changed(p,0);
  }
  function textAt(rect,autoWidth,parent){
    arm(false);discard();clearEditing();select(null);
    const items=slide().freeElements??=[];
    const n={type:'free-text',id:uid(),zIndex:Math.max(0,...items.map(b=>b.zIndex))+1,rect,
      doc:{...rich(),autoFontSize:!autoWidth},defaultFontSizePt:16,paddingPt:0,verticalAlign:'top',autoWidth};
    if(parent)Placement.anchor(n,parent);else Placement.free(n);
    draft=n;items.push(n);paint(current);enterText(n);
  }
  function onText(el,n){
    if(!n.autoWidth||!el.isConnected)return;
    const page=pages[current],card=slide().cards[n.placement?.parentCardId],r=n.rect;
    const maxWidth=Math.max(24,(card?card.rect.x+card.rect.w:960)-r.x);
    const maxHeight=Math.max(22,(card?card.rect.y+card.rect.h:540)-r.y);
    // Read actual glyph and KaTeX extents in the same font context.
    const probe=el.cloneNode(true);
    probe.removeAttribute('contenteditable');
    probe.classList.remove('overflow','blank');
    Object.assign(probe.style,{visibility:'hidden',width:'max-content',maxWidth:maxWidth+'pt',height:'auto',pointerEvents:'none'});
    page.append(probe);
    const w=clamp(Math.ceil(probe.scrollWidth*.75)+3,24,maxWidth);
    const h=clamp(Math.ceil(probe.scrollHeight*.75)+2,22,maxHeight);
    probe.remove();
    Placement.position(slide(),n,{...r,w,h});
    applyRect(el,n.rect);
    if(selected===n)Free.show();
  }
  function bounds(a,b,parent){
    const rect=parent?.rect||{x:0,y:0,w:960,h:540};
    const w=Math.min(rect.w,Math.max(24,b?Math.abs(a.x-b.x):60));
    const h=Math.min(rect.h,Math.max(22,b?Math.abs(a.y-b.y):24));
    return {x:clamp(b?Math.min(a.x,b.x):a.x,rect.x,rect.x+rect.w-w),
      y:clamp(b?Math.min(a.y,b.y):a.y-10,rect.y,rect.y+rect.h-h),w,h};
  }
  function start(e){
    if(!armed||e.button!==0||busy())return;
    e.preventDefault();e.stopImmediatePropagation();
    const deck=$('deck'),page=pages[current],r=page.getBoundingClientRect(),a=point(e,r);
    const controller=new AbortController(),opts={signal:controller.signal};
    let previewBox;
    function area(ev){
      return Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)>4?point(ev,r):null;
    }
    abortGesture=()=>{
      controller.abort();previewBox?.remove();abortGesture=null;
      if(deck.hasPointerCapture(e.pointerId))deck.releasePointerCapture(e.pointerId);
    };
    deck.setPointerCapture(e.pointerId);
    deck.addEventListener('pointermove',ev=>{
      if(ev.pointerId!==e.pointerId)return;
      const b=area(ev);
      previewBox??=box(page,'typeBounds editOnly',[0,0,0,0]);
      applyRect(previewBox,bounds(a,b,null));
    },opts);
    deck.addEventListener('pointerup',ev=>{
      if(ev.pointerId!==e.pointerId)return;
      const b=area(ev);
      arm(false);
      if(page===pages[current])textAt(bounds(a,b,null),!b,null);
    },opts);
    for(const type of ['pointercancel','lostpointercapture'])deck.addEventListener(type,()=>arm(false),opts);
  }
  function bind(){
    const deck=$('deck');
    deck.addEventListener('pointerdown',start,true);
    deck.addEventListener('dblclick',e=>{
      if(e.button!==0||armed||busy()||$('viewport').classList.contains('grab'))return;
      // Docking and marquee selection capture pointers on the deck. A click
      // may be retargeted there, so hit-test once capture has ended.
      const hit=e.target===deck?document.elementFromPoint(e.clientX,e.clientY):eventElement(e);
      if(!hit||!hit.matches('.sheet.active,.card,.stripe,.emptyPaper'))return;
      const parent=hit.closest('.card')?.nodeModel;
      if(parent&&isLocked(parent))return;
      e.preventDefault();e.stopImmediatePropagation();
      textAt(bounds(point(e,pages[current].getBoundingClientRect()),null,parent),true,parent);
    },true);
    window.addEventListener('keydown',e=>{
      if(e.isComposing||e.repeat)return;
      if(armed&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();arm(false);return}
      if(e.key.toLowerCase()!=='t'||e.ctrlKey||e.metaKey||e.altKey||busy()||
        document.querySelector('dialog[open],#overview:popover-open')||
        eventElement(e).closest('input,select,textarea,[contenteditable=true]'))return;
      e.preventDefault();e.stopImmediatePropagation();arm(true);
    },true);
    window.addEventListener('blur',()=>{if(armed)arm(false)});
    document.addEventListener('pointerdown',e=>{
      const hit=eventElement(e);
      if(armed&&!hit.closest('#deck,#freeText'))arm(false);
      if(draft&&!hit.closest('#tools,#symbols,#fontMenu,#textPalette,dialog')&&!nodeEl(draft)?.contains(hit))discard();
    },true);
    deck.addEventListener('focusout',e=>{
      const n=draft;
      if(!n||byCard(e.target)!==n)return;
      queueMicrotask(()=>{
        if(n!==draft||editing===nodeEl(n)&&nodeEl(n)?.contains(document.activeElement)||
          document.querySelector('dialog[open]')||document.activeElement?.closest('#tools,#symbols,#fontMenu,#textPalette'))return;
        discard();
      });
    });
  }
  function outline(count,direction){
    const plan=structuredClone(slide()),old=new Set(Object.keys(plan.cards));
    const nodes=Array.from({length:count},()=>Placement.append(plan,Placement.free({
      id:uid(),type:'free-image',rect:{x:0,y:0,w:280,h:180}
    })));
    if(Placement.grid(plan,nodes,direction)){
      Bento.layout(plan,project.theme);
      return {flow:true,rects:Object.keys(plan.cards).filter(id=>!old.has(id)).map(id=>plan.cards[id].rect)};
    }
    // Fixed-format slides cannot take flow cards. Preview the exact fallback.
    const cols=direction==='col'?1:direction==='row'?count:Math.ceil(Math.sqrt(count));
    const rows=Math.ceil(count/cols),dx=900/cols,dy=432/rows;
    return {flow:false,rects:nodes.map((_,i)=>({x:30+(i%cols)*dx,y:65+Math.floor(i/cols)*dy,w:dx*.95,h:dy*.95}))};
  }
  function imageRect(asset,pos){
    const scale=Math.min(340/asset.width,260/asset.height);
    const w=Math.max(18,asset.width*scale),h=Math.max(18,asset.height*scale);
    return {x:clamp(pos.x-w/2,0,960-w),y:clamp(pos.y-h/2,0,540-h),w,h};
  }
  async function drop(files,pos,direction){
    const page=slide();
    try{
      const decoded=[];
      for(const f of files)decoded.push(await FigureLinks.decode(f));
      if(page!==slide()||busy())return;
      if(files.length>=4&&await FigureTools.batch(decoded,current+1))return;
      if(page!==slide()||busy())return;
      const multi=files.length>1;
      const grid=multi?outline(files.length,direction):null;
      const list=decoded.map(({asset,source,trim},i)=>{
        const n=Placement.free({id:uid(),type:'free-image',radiusPt:4,rect:grid?.rects[i]||imageRect(asset,pos)});
        FigureModel.apply(n,asset,source,trim);
        return n;
      });
      clearEditing();discard();record('',multi?'拖入多张图片':'拖入自由图片');
      for(const {asset} of decoded)project.assets[asset.id]=asset;
      for(const n of list)Placement.append(page,n);
      const arranged=grid?.flow&&Free.grid(list,direction);
      paint(current);select(arranged?null:list[0]);
      message(arranged?'已整理为 '+files.length+' 张图片便签':multi?'当前版式空间不足，已保留为自由图片':'已添加自由图片');
    }catch(e){message(e.message||'无法读取图片。')}
  }
  function bindDrops(){
    let label,previewBox,key='',slot;
    function clear(){
      label?.remove();previewBox?.remove();slot?.classList.remove('drag');
      key='';label=previewBox=slot=null;
    }
    function direction(e,p){return e.altKey?(p.y<270?'row':'col'):'grid'}
    document.addEventListener('dragover',e=>{
      e.preventDefault();
      const hit=eventElement(e),data=e.dataTransfer;
      if(!data||busy()||dragPage!=null||!hit.closest('#deck .active')||!data.types.includes('Files'))return clear();
      const items=Array.from(data.items).filter(t=>t.kind==='file'&&(!t.type||t.type.startsWith('image/')||t.type==='application/pdf'));
      const count=items.length||data.files.length;
      if(!count)return clear();
      data.dropEffect='copy';
      const area=hit.closest('.slot'),page=pages[current],pos=point(e,page.getBoundingClientRect()),dir=direction(e,pos);
      const multiple=count>1;
      const next=current+'-'+count+'-'+dir+'-'+!!e.ctrlKey;
      if(key!==next||area!==slot){
        clear();key=next;slot=area;
        label=element(document.body,'div','dropPrompt editOnly');
        if(multiple){
          const plan=outline(Math.min(count,12),dir);
          previewBox=box(page,'dropPreview editOnly',[0,0,960,540]);
          for(const r of plan.rects)applyRect(element(previewBox,'i'),r);
          label.textContent=count>=4?'松开为 '+count+' 张图选择分组，或插入当前页':(plan.flow?'便签':'自由图片')+' · '+(dir==='row'?'横排':dir==='col'?'纵排':'网格 · Alt 上半页横排，下半页纵排');
        }else if(area&&!e.ctrlKey&&!isLocked(area.nodeModel)){
          area.classList.add('drag');
          label.textContent=area.nodeModel.imageAssetId?'松开替换 · 按住 Ctrl 新建':'松开填入图片框';
        }else label.textContent='松开在此处新建自由图片';
      }
      label.style.left=clamp(e.clientX+12,6,innerWidth-label.offsetWidth-6)+'px';
      label.style.top=clamp(e.clientY+14,6,innerHeight-label.offsetHeight-6)+'px';
    });
    window.addEventListener('dragleave',e=>{
      if(!(e.relatedTarget instanceof Element)||!e.relatedTarget.closest('#deck'))clear();
    },true);
    window.addEventListener('dragend',clear);
    window.addEventListener('drop',clear,true);
    document.addEventListener('drop',e=>{
      e.preventDefault();
      const hit=eventElement(e);
      if(busy()||!hit.closest('#deck .active'))return;
      const files=Array.from(e.dataTransfer?.files||[]).filter(f=>/^(image\/(png|jpeg|svg\+xml|webp)|application\/pdf)$/.test(f.type)||/\.(png|jpe?g|svg|webp|pdf)$/i.test(f.name));
      if(!files.length)return;
      const area=hit.closest('.slot');
      if(files.length===1&&area&&!e.ctrlKey&&!isLocked(area.nodeModel)){
        select(area.nodeModel);void replaceImage(area.nodeModel,files[0]);return;
      }
      const pos=point(e,pages[current].getBoundingClientRect());
      void drop(files,pos,direction(e,pos));
    });
  }
  return {arm,discard,active:()=>armed,bind,bindDrops,transient,onText};
})();