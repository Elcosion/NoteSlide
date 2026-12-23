'use strict';
// Light table selection belongs to slide IDs. Indices are resolved only when
// applying a command, so reordering does not move selection to unrelated pages.
const Overview=(()=>{
  let root,grid,scroll,slider,scaleText,summary,observer,resize,cols;
  let activeId,anchor,session,cancelDrag;
  const chosen=new Set(),cache=new WeakMap();
  const visible=()=>root?.matches(':popover-open');
  const orderOf=()=>VariantOrder.indices(project);
  const indices=()=>orderOf().filter(i=>chosen.has(project.slides[i].id));
  const indexOf=id=>project.slides.findIndex(s=>s.id===id);
  function chooseIds(ids,focus){
    chosen.clear();
    for(const id of ids)chosen.add(id);
    activeId=focus??ids.at(-1)??slide().id;
    anchor=activeId;
  }
  function sync(){
    const selected=indices(),total=orderOf().length;
    const allBackup=selected.length&&selected.every(i=>project.slides[i].isBackup);
    const count=VariantOrder.slides(project).filter(s=>s.isBackup).length;
    summary.textContent=(total-count)+' 页正文  ·  '+count+' 页备用';
    $('overviewSelected').textContent='已选 '+selected.length+' 页';
    for(const item of grid.children){
      item.setAttribute('aria-selected',String(chosen.has(item.dataset.id)));
      item.classList.toggle('lead',item.dataset.id===activeId);
    }
    for(const id of ['overviewCopy','overviewDelete','overviewBackup'])(/** @type {HTMLButtonElement} */($(id))).disabled=!selected.length;
    $('overviewDelete').disabled=!selected.length||total===1;
    requireValue($('overviewBackup').lastElementChild).textContent=allBackup?'恢复为正文页':'设为备用页';
  }
  function thumbnail(s,i){
    const original=pages[i];
    materialize(original);
    refreshThumb(original);
    const revision=slideRevision.get(s),existing=cache.get(s);
    if(existing?.revision===revision)return existing.tile;
    // Reuse the left-hand miniature and the same decoded/downsampled bitmap
    // promises. Never clone or decode the full-size experimental images.
    const tile=element(document.createDocumentFragment(),'div','overviewItem');
    tile.dataset.id=s.id;
    tile.setAttribute('role','option');
    const head=element(tile,'div','overviewHead');
    element(head,'b');element(head,'strong');
    const pane=element(tile,'div','overviewMini');
    pane.inert=true;
    const image=thumbs[i].cloneNode(true);
    image.style.transform='';
    image.classList.remove('active');
    image.querySelectorAll('[tabindex]').forEach(el=>el.removeAttribute('tabindex'));
    pane.append(image);
    for(const img of image.querySelectorAll('img')){
      const id=img.closest('[data-node]')?.dataset.node;
      const asset=project.assets[img.dataset.compare||img.dataset.logo||allCards(s).find(b=>b.id===id)?.imageAssetId];
      if(asset)miniImage(asset).then(url=>img.src=url);
    }
    cache.set(s,{revision,tile});
    return tile;
  }
  function size(){
    if(!visible()||!grid.firstElementChild)return;
    const w=grid.firstElementChild.getBoundingClientRect().width;
    grid.style.setProperty('--overview-scale',w/1280);
  }
  function update(reveal=true){
    if(!visible())return;
    session=project;
    const order=orderOf();
    if(!order.includes(indexOf(activeId)))chooseIds([slide().id]);
    const tiles=order.map(i=>{
      const s=project.slides[i];
      const tile=thumbnail(s,i),name=slideTitle(s);
      tile.dataset.index=i;
      tile.classList.toggle('backup',!!s.isBackup);
      tile.firstElementChild.firstElementChild.textContent=pageLabel(i);
      tile.firstElementChild.lastElementChild.textContent=name;
      tile.title=name;
      return tile;
    });
    grid.replaceChildren(...tiles);
    sync();size();
    if(reveal)tiles[order.indexOf(indexOf(activeId))]?.scrollIntoView({block:'nearest'});
    root.focus({preventScroll:true});
  }
  function pick(i,mod,range){
    const id=project.slides[i].id;
    if(range){
      const order=orderOf(),start=order.indexOf(indexOf(anchor)),end=order.indexOf(i);
      if(!mod)chosen.clear();
      for(const j of order.slice(Math.max(0,Math.min(end,start)),Math.max(end,start)+1))chosen.add(project.slides[j].id);
      activeId=id;
    }else if(mod){
      if(chosen.has(id))chosen.delete(id);else chosen.add(id);
      activeId=chosen.has(id)?id:[...chosen].at(-1)??id;anchor=id;
    }else chooseIds([id]);
    sync();
  }
  function copy(){
    const list=indices();if(!list.length)return;
    const copies=list.map(i=>{const s=structuredClone(project.slides[i]);Bento.rekey(s);return s});
    mutate(()=>{
      current=list.at(-1)+1;
      project.slides.splice(current,0,...copies);
    },'复制页面');
    chooseIds(copies.map(s=>s.id),slide().id);update();
  }
  function remove(){
    const list=indices();if(!list.length||project.slides.length<2)return;
    if(VariantUI.exclude(list)){chooseIds([slide().id]);update();return}
    if(list.length===project.slides.length)list.shift();
    const toRemove=new Set(list);
    mutate(()=>{
      project.slides=project.slides.filter((_s,i)=>!toRemove.has(i));
      current=Math.min(list[0],project.slides.length-1);
    },'删除页面');
    chooseIds([slide().id]);update();
  }
  function backup(){
    const list=indices();if(!list.length)return;
    setBackup(list,!list.every(i=>project.slides[i].isBackup));update(false);
  }
  function add(){
    go(Math.max(0,indexOf(activeId)));
    $('newDialog').addEventListener('close',()=>{
      if(!visible())return;
      chooseIds([slide().id]);update();
    },{once:true});
    showLayouts(false);
  }
  function pointer(e){
    if(e.button!==0||cancelDrag)return;
    const tile=eventElement(e).closest('.overviewItem');
    const mod=e.ctrlKey||e.metaKey;
    if(tile&&(mod||e.shiftKey)){pick(Number(tile.dataset.index),mod,e.shiftKey);return}
    if(!tile&&e.clientX>=scroll.getBoundingClientRect().left+scroll.clientWidth)return;
    const visibleIndices=orderOf(),source=tile?visibleIndices.indexOf(Number(tile.dataset.index)):-1;
    const cards=[...grid.children],was=new Set(chosen);
    const origin=scroll.getBoundingClientRect(),offset=scroll.scrollTop;
    const rects=cards.map(c=>c.getBoundingClientRect());
    const startX=e.clientX,startY=e.clientY;
    let active=false,box,frame,last=e,order,targets;
    const events=new AbortController(),opts={signal:events.signal};
    function render(){
      frame=null;
      const x=last.clientX,y=last.clientY;
      const speed=y<origin.top+42?-15:y>origin.bottom-42?15:0;
      const at=scroll.scrollTop;
      scroll.scrollTop+=speed;
      if(scroll.scrollTop!==at)frame=requestAnimationFrame(render);
      const shift=scroll.scrollTop-offset;
      if(!tile){
        const left=Math.min(startX,x),right=Math.max(startX,x);
        const top=Math.min(startY,y+shift),bottom=Math.max(startY,y+shift);
        Object.assign(box.style,{left:left+'px',top:top-shift+'px',width:right-left+'px',height:bottom-top+'px'});
        chosen.clear();
        if(mod)was.forEach(id=>chosen.add(id));
        rects.forEach((r,i)=>{
          if(r.left<right&&r.right>left&&r.top<bottom&&r.bottom>top)chosen.add(cards[i].dataset.id);
        });
        activeId=anchor=[...chosen].at(-1)??slide().id;
        sync();return;
      }
      const near=rects.map((r,i)=>({i,d:Math.hypot(r.x+r.width/2-x,r.y+r.height/2-y-shift)}))
        .reduce((a,b)=>a.d<b.d?a:b).i;
      order=cards.map((_,i)=>i);
      if(!targets.includes(near)){
        const rest=order.filter(i=>!targets.includes(i));
        rest.splice(rest.indexOf(near)+(source<near?1:0),0,...targets);
        order=rest;
      }
      order.forEach((index,k)=>{
        const old=rects[index],next=rects[k];
        const transform=index===source?
          'translate('+(x-startX)+'px,'+(y-startY+shift)+'px) scale(1.03)':
          'translate('+(next.x-old.x)+'px,'+(next.y-old.y)+'px)';
        cards[index].style.transform=transform;
      });
    }
    function move(ev){
      if(ev.pointerId!==e.pointerId)return;
      last=ev;
      if(!active){
        if(Math.hypot(last.clientX-startX,last.clientY-startY)<5)return;
        active=true;
        scroll.setPointerCapture(e.pointerId);
        if(tile){
          if(!chosen.has(requireValue(tile.dataset.id)))pick(visibleIndices[source]);
          targets=indices().map(i=>visibleIndices.indexOf(i));tile.classList.add('floating');
          grid.classList.add('sorting');
        }else box=element(root,'div','overviewBox');
      }
      if(!frame)frame=requestAnimationFrame(render);
    }
    function end(ev){
      if(ev.pointerId!=null&&ev.pointerId!==e.pointerId)return;
      events.abort();cancelDrag=null;
      const commit=ev.type==='pointerup';
      cancelAnimationFrame(frame);
      if(active&&commit){last=ev;render()}
      cancelAnimationFrame(frame);box?.remove();
      if(scroll.hasPointerCapture(e.pointerId))scroll.releasePointerCapture(e.pointerId);
      if(!active){
        if(commit&&tile)pick(visibleIndices[source]);
        else if(commit&&!mod){chooseIds([]);sync()}
        return;
      }
      grid.classList.remove('sorting');
      for(const c of cards){c.classList.remove('floating');c.style.transform=''}
      if(!commit){chooseIds([...was]);sync();return}
      if(tile&&order?.some((v,i)=>v!==i)){
        mutate(()=>{
          const variant=VariantOrder.find(project);
          if(variant){
            variant.slideIds=order.map(i=>project.slides[visibleIndices[i]].id);
            current=visibleIndices[source];return;
          }
          project.slides=order.map(i=>project.slides[i]);
          current=order.indexOf(source);
        },'移动页面');
        activeId=anchor=slide().id;update(false);
      }
    }
    cancelDrag=()=>end({type:'cancel'});
    window.addEventListener('pointermove',move,opts);
    for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,end,opts);
  }
  function hide(navigate=true){
    if(!visible())return;
    cancelDrag?.();observer.disconnect();resize.disconnect();
    root.hidePopover();grid.replaceChildren();
    if(navigate){
      const index=indexOf(activeId);if(index>=0)go(index);
      $('stage').focus({preventScroll:true});
    }
  }
  function toggle(){
    if(visible())return hide();
    if(!host.idle()||preview)return;
    closeEfficiency();endAnnotations();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    document.querySelectorAll(':popover-open').forEach(el=>el.hidePopover());
    chooseIds([slide().id]);
    root.showPopover();update();
    observer.observe($('pages'),{childList:true});
    resize.observe(grid);
  }
  function key(e){
    if(e.isComposing||document.querySelector('dialog[open]')||isPresenting())return;
    const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
    if(mod&&k==='g'){e.preventDefault();e.stopImmediatePropagation();return toggle()}
    if(!visible())return;
    if(!host.idle()){e.preventDefault();e.stopImmediatePropagation();return}
    if(mod&&['k','f','h','o','t','w','tab','p'].includes(k)||k==='f5'){
      hide();return;
    }
    if(mod&&k==='s')return;
    e.stopImmediatePropagation();
    if(e.target===slider&&k.startsWith('arrow'))return;
    if(!mod&&eventElement(e).tagName==='BUTTON'&&['enter',' '].includes(k))return;
    if(k==='tab'){
      const controls=[...root.querySelectorAll('button:enabled,input')];
      const i=controls.indexOf(document.activeElement);
      e.preventDefault();
      controls[(Math.max(i,-1)+(e.shiftKey?-1:1)+controls.length)%controls.length].focus();return;
    }
    e.preventDefault();
    if(cancelDrag){if(k==='escape')cancelDrag();return}
    if(k==='escape'||k==='enter')return hide();
    if(mod&&(k==='z'||k==='y')){
      step(e.shiftKey||k==='y');chooseIds([slide().id]);update();return;
    }
    if(mod&&k==='a'){chooseIds(VariantOrder.slides(project).map(s=>s.id));return sync()}
    if(mod&&k==='d')return copy();
    if(k==='delete'||k==='backspace')return remove();
    const delta={arrowleft:-1,arrowright:1,arrowup:-cols,arrowdown:cols}[k];
    if(delta){
      const order=orderOf(),i=clamp(order.indexOf(indexOf(activeId))+delta,0,order.length-1);
      pick(order[i],false,e.shiftKey);grid.children[i].scrollIntoView({block:'nearest'});
    }
  }
  function bind(){
    root=element(document.body,'div','editOnly');
    root.id='overview';root.popover='manual';
    root.setAttribute('aria-label','看片台总览');root.tabIndex=-1;
    const top=element(root,'div','overviewBar');
    const brand=button(top,'overviewTitle','关闭总览 Ctrl+G','',()=>hide());
    brand.innerHTML='<svg><use href="#gridIcon"/></svg>看片台';
    summary=element(top,'span','overviewCount');
    const actions=element(top,'div','overviewActions');
    const make=(key,label,d,fn)=>{
      const b=button(actions,'overview'+key,label,'',fn);
      b.innerHTML='<svg viewBox="0 0 24 24"><path d="'+d+'"/></svg><span>'+label+'</span>';
    };
    make('New','新建页面','M4 4h16v16H4z M8 12h8 M12 8v8',add);
    make('Copy','复制','M8 8h12v12H8z M4 16V4h12',copy);
    make('Delete','删除','M3 6h18 M6 6l1 14h10l1-14 M9 6V3h6v3 M10 10v6 M14 10v6',remove);
    make('Backup','设为备用页','M6 4h12v16l-6-4-6 4z',backup);
    const zoom=element(top,'label','overviewZoom');
    slider=element(zoom,'input');slider.type='range';slider.min=3;slider.max=6;
    slider.setAttribute('aria-label','每行页数');slider.id='overviewColumns';
    scaleText=element(zoom,'span');
    button(top,'overviewDone','返回编辑器 Esc','完成',()=>hide());
    scroll=element(root,'div','overviewScroll');
    grid=element(scroll,'div');grid.id='overviewGrid';grid.setAttribute('role','listbox');
    grid.setAttribute('aria-multiselectable','true');
    const bottom=element(root,'div','overviewBottom');
    element(bottom,'b').id='overviewSelected';
    element(bottom,'span','','按住 Ctrl 多选或 Shift 连选，也可在空白处框选');
    element(bottom,'span','','拖动排序　·　双击回到编辑器');
    slider.value=innerWidth>=1550?5:innerWidth>=1100?4:3;
    slider.oninput=()=>{
      cols=+slider.value;
      scaleText.textContent=cols+' 列';
      grid.style.setProperty('--overview-cols',cols);
      size();
    };
    slider.oninput();
    observer=new MutationObserver(()=>{
      if(session!==project)hide(false);
      else update(false);
    });
    resize=new ResizeObserver(size);
    scroll.onpointerdown=pointer;
    grid.ondblclick=e=>{
      const tile=eventElement(e).closest('.overviewItem');
      if(tile&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){activeId=tile.dataset.id;hide()}
    };
    window.addEventListener('keydown',key,true);
    $('overviewTop').onclick=$('overviewBottom').onclick=toggle;
    document.addEventListener('pointerdown',e=>{if(visible()&&eventElement(e).closest('#tabBar'))hide()},true);
  }
  return {bind,toggle};
})();
function bindOverview(){Overview.bind()}
function toggleTableOverview(){Overview.toggle()}
