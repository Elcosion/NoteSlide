'use strict';
// Table editing deliberately selects the table block, leaving the wrapper
// responsible only for slide coordinates, stacking and lock state.
const Free=(()=>{
  const model=n=>n.type==='free-table'?n.table:n;
  const node=target=>target&&slide()?.freeElements?.find(n=>n===target||model(n)===target);
  function render(page,s){
    for(const n of FreeGeometry.order(s.freeElements||[])){
      const parent=n.placement?.mode==='anchored'&&s.cards[n.placement.parentCardId];
      if(n.placement?.mode==='anchored'&&!parent)continue;
      const rect=coords(n.rect),target=model(n);
      let el;
      if(n.type==='free-text'){
        el=field(page,n,'doc','输入文字',rect,n.defaultFontSizePt);
        el.style.padding=(n.paddingPt??6)+'pt';
        el.style.alignContent=n.verticalAlign==='top'?'start':n.verticalAlign==='bottom'?'end':'safe center';
        el.style.backgroundColor=n.backgroundColor||'transparent';
        if(n.backgroundColor&&n.backgroundColor!=='transparent')el.style.color=ink;
      }else if(n.type==='free-image'){
        el=slot(page,n,rect);
        el.style.borderRadius=(n.radiusPt??4)+'pt';
        el.style.boxShadow=[n.border&&'0 0 0 .7pt #7c859477',n.shadow&&'0 4pt 14pt #0002'].filter(Boolean).join(',');
      }else{
        target.rect={...n.rect};
        el=tableBlock(page,target,rect);
      }
      if(n.locked){
        el.classList.add('freeLocked');
        if(el.isContentEditable)el.contentEditable='false';
        for(const child of el.querySelectorAll('[contenteditable]'))child.contentEditable='false';
      }
      if(parent)el.dataset.parentCard=parent.id;
      el.dataset.free=n.type;
      el.dataset.node=target.id;
      el.classList.add('freeElement');
      el.nodeModel=target;
      viewNodes.set(target,el);viewNodes.set(n,el);
    }
  }
  function position(n,rect){Placement.position(slide(),n,rect)}
  function grid(list,direction='grid'){return Placement.grid(slide(),list,direction)}
  function append(n){
    if(!n.placement)Placement.free(n);
    const list=slide().freeElements??=[];
    n.zIndex=Math.max(0,...list.map(b=>b.zIndex))+1;
    list.push(n);
    paint(current);
    select(model(n));
  }
  function add(type){
    if(preview||cropping||annotating)return;
    const [w,h]=type==='free-text'?[250,62]:type==='free-image'?[280,180]:[360,136];
    const offset=((slide().freeElements?.length||0)%6)*12;
    const rect={x:(960-w)/2+offset,y:(540-h)/2+offset,w,h};
    const base={id:uid(),type,rect};
    const n=type==='free-text'?{...base,doc:{...rich(),autoFontSize:true},defaultFontSizePt:16,paddingPt:6}:
      type==='free-image'?{...base,radiusPt:4}:{...base,table:makeTable({id:uid(),rect:{...rect}})};
    record('','插入自由元素');
    append(n);
    if(type==='free-text')enterText(n);
    if(type==='free-image')chooseFile(n);
    if(type==='free-table')focusTable(model(n));
  }
  function float(b=selected,c=parentOf(b),anchor=false){
    if(!c||!b||isLocked(b)||!['image','table','text'].includes(b.type)||b.detachedId)return;
    record('',anchor?'转为便签内浮动':'转为自由浮动');
    const n=Placement.detach(slide(),c,b);
    if(anchor)Placement.anchor(n,c);
    paint(current);select(model(n));restoreTip(n);
  }
  function restoreTip(n){
    const s=slide();
    document.getElementById('restoreFlow')?.remove();
    if(!Placement.origin(s,n))return;
    const el=element(document.body,'div','editOnly','已脱离自动排版');
    el.id='restoreFlow';
    button(el,'','恢复自动排版','恢复自动排版',()=>{
      el.remove();
      const target=Placement.origin(s,n);
      if(s===slide()&&target&&node(model(n))&&!n.locked)attach(n,target.c);
    });
    setTimeout(()=>el.remove(),5500);
  }
  function attach(n,c){
    if(!n||n.locked||!c||c.locked)return;
    record('','恢复自动排版');
    const block=Placement.attach(slide(),n,c);
    paint(current);select(block);
  }
  function organize(){
    const items=picked.map(node);
    if(!items.length||items.some(n=>!n||n.locked))return;
    items.sort((a,b)=>a.rect.y-b.rect.y||a.rect.x-b.rect.x);
    const s=structuredClone(slide());
    if(!Placement.grid(s,items.map(n=>s.freeElements.find(b=>b.id===n.id))))return message('当前页空间不足，请减少选中数量或解除布局锁定。');
    mutate(()=>{project.slides[current]=s},'整理为 Bento 便签网格');
  }
  function nearestCard(n){
    const {x,y,w,h}=n.rect;
    return Object.values(slide().cards).filter(c=>!c.locked&&c.variant==='standard')
      .sort((a,b)=>distance(a.rect)-distance(b.rect))[0];
    function distance(r){return Math.hypot(r.x+r.w/2-x-w/2,r.y+r.h/2-y-h/2)}
  }
  function placementMenu(container,n){
    function option(label,fn){
      button(container,'',label,label,()=>{container.hidePopover();if(node(model(n))&&!n.locked)fn()});
    }
    if(n.locked)return;
    if(multi()){option('整理为 Bento 便签网格',organize);return}
    const s=slide(),origin=Placement.origin(s,n);
    const parent=n.placement?.mode==='anchored'&&s.cards[n.placement.parentCardId];
    const c=parent||nearestCard(n);
    if(origin)option('恢复自动排版',()=>attach(n,origin.c));
    if(parent)option('解除绑定，转为页面自由对象',()=>{
      record('','解除便签绑定');Placement.free(n);paint(current);
    });
    else if(c)option('绑定到最近便签',()=>{
      record('','绑定到便签');Placement.anchor(n,c);paint(current);
    });
    if(c&&c!==origin?.c)option('并入便签自动排版',()=>attach(n,c));
    if(!origin)option('整理为 Bento 便签网格',()=>{select(model(n));organize()});
  }
  function update(props){
    const n=node(selected);
    if(!n||n.locked&&!('locked' in props))return;
    record('','设置自由元素');
    if(!('locked' in props))HumanEdits.mark(n,'style');
    Object.assign(n,props);
    paint(current);
  }
  function action(command){
    const n=node(selected);
    if(!n||n.locked&&command!=='copy')return;
    const s=slide();
    if(command==='copy'){
      const copy=structuredClone(n);
      copy.id=uid();delete copy.locked;
      if(copy.table)copy.table.id=uid();
      for(const a of copy.annotations||[])a.id=uid();
      for(const z of copy.magnifiers||[])z.id=uid();
      const {x,y,w,h}=n.rect;
      position(copy,{x:Math.min(x+14,960-w),y:Math.min(y+14,540-h),w,h});
      record('','复制自由元素');
      append(copy);return;
    }
    if(command==='delete'){
      record('','删除自由元素');
      Placement.remove(s,n);
      sweep();select(null);
    }else{
      const list=FreeGeometry.stack(s.freeElements,n,command);
      const old=FreeGeometry.order(s.freeElements);
      if(list.every((item,i)=>item===old[i]))return;
      record('','调整图层');HumanEdits.mark(n,'position');
      list.forEach((b,i)=>b.zIndex=i);
      s.freeElements=list;
    }
    paint(current);
  }
  function drag(e,n,dir){
    if(isLocked(n)||e.button!==0||preview||cropping||annotating)return;
    const s=slide(),page=pages[current],el=nodeEl(n);
    const src=node(n)?null:parentOf(n);
    if(!el||!src&&!node(n))return;
    const initial=src?Placement.absolute(src,n):n.rect;
    const copy=e.ctrlKey||e.metaKey,move=dir==='move',image=n.type.endsWith('image');
    const targets=FreeGeometry.guides([...Object.values(s.cards),...s.freeElements||[]].filter(b=>b!==n).map(b=>b.rect));
    const guides={x:null,y:null};
    function guide(key,value){
      const horizontal=key==='y';
      if(value==null){guides[key]?.remove();guides[key]=null;return}
      const line=guides[key]??=box(page,'editOnly freeGuide',horizontal?[0,0,960,1]:[0,0,1,540]);
      line.style[horizontal?'top':'left']=value+'pt';
    }
    let rect,ghost,overlay,destination,exchange,caption,swapTitles;
    const atStart=new Set(Object.values(s.cards).filter(c=>inside(c.rect,e.clientX,e.clientY,true)));
    function inside(r,x,y,pixels=false){
      if(pixels){
        const bounds=page.getBoundingClientRect();
        x=(x-bounds.left)*960/bounds.width;y=(y-bounds.top)*540/bounds.height;
      }
      return x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h;
    }
    function dropAt(x,y,ev){
      if(!move)return;
      const over=Object.values(s.cards).find(c=>!c.locked&&inside(c.rect,x,y));
      const target=src&&image&&!copy&&over?.blocks.find(b=>{
        const r=b.rect;
        return b!==n&&b.type==='image'&&b.imageAssetId&&!isLocked(b)&&
          Math.abs(x-over.rect.x-r.x-r.w/2)<r.w*.34&&Math.abs(y-over.rect.y-r.y-r.h/2)<r.h*.34;
      });
      const card=!src&&over&&over.variant!=='banner'&&!copy&&(!atStart.has(over)||
        Math.hypot(x-over.rect.x-over.rect.w/2,y-over.rect.y-over.rect.h/2)<26)&&
        !Placement.belongs(n,over)?over:null;
      swapTitles=ev.shiftKey||e.shiftKey;
      if(target===exchange&&card===destination)return;
      caption?.remove();destination=card;exchange=target;
      if(target||card){
        caption=element(nodeEl(target||card),'div','swapHint editOnly',target?(swapTitles?'⇄ 交换图片和标题':'⇄ 交换图片'):'松开并入便签');
      }
    }
    trackSheet(e,(dx,dy,x,y,ev)=>{
      if(!ghost){
        if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<=6)return;
        ghost=el.cloneNode(true);ghost.inert=true;
        ghost.classList.add('dragGhost','editOnly','freeElement');
        ghost.querySelectorAll('.editOnly').forEach(child=>child.remove());
        ghost.removeAttribute('id');page.append(ghost);
        if(!copy)el.classList.add('dragOrigin');
        overlay=page.querySelector('.freeBox')||box(page,'freeBox editOnly',coords(initial));
      }
      const snap=ev.altKey?{x:[],y:[]}:targets;
      const p=FreeGeometry.transform(initial,dir,dx,dy,snap,!ev.shiftKey);
      rect=p.rect;
      applyRect(ghost,rect);applyRect(overlay,rect);
      if(image&&!move)FigureTools.info(n,project.assets[n.imageAssetId],rect);
      const frame=ghost.querySelector('.cropView');
      if(frame&&project.assets[n.imageAssetId]){
        const crop=cropBox(project.assets[n.imageAssetId],n.imageCrop);
        const [x,y,w,h]=fitRect(ghost,crop.width,crop.height);
        applyRect(frame,{x,y,w,h});
      }
      guide('x',p.x);guide('y',p.y);dropAt(x,y,ev);
    },(commit,same)=>{
      ghost?.remove();caption?.remove();el.classList.remove('dragOrigin');
      page.querySelectorAll('.freeGuide').forEach(line=>line.remove());
      if(!same||!rect)return;
      if(!commit){show();syncMedia();return}
      if(exchange){
        record('','交换图片');
        PageTools.exchange(n,exchange,swapTitles?src:null,swapTitles?parentOf(exchange):null);
        paint(current);select(exchange);return;
      }
      if(destination){attach(n,destination);return}
      record('',copy?'复制对象':src?'脱离自动排版':move?'移动自由元素':'缩放自由元素');
      const result=src?Placement.detach(s,src,n,copy):copy?Placement.append(s,Placement.clone(n)):n;
      if(!move)delete result.autoWidth;
      HumanEdits.geometry(result,result.rect,rect);
      position(result,rect);
      paint(current);select(model(result));
      if(src&&!copy)restoreTip(result);
    });
  }
  function marquee(e){
    if(Insert43.active()||e.button||preview||cropping||annotating||!slide().freeElements?.length)return false;
    const page=pages[current],bounds=page.getBoundingClientRect();
    const x=(e.clientX-bounds.left)*960/bounds.width,y=(e.clientY-bounds.top)*540/bounds.height;
    const prior=e.shiftKey?picked.filter(node):[];
    let band,items=[];
    $('stage').focus({preventScroll:true});clearEditing();choose(prior);
    trackSheet(e,(dx,dy)=>{
      band??=box(page,'editOnly selectionBand',[0,0,0,0]);
      const left=Math.min(x,x+dx),top=Math.min(y,y+dy),w=Math.abs(dx),h=Math.abs(dy);
      applyRect(band,{x:left,y:top,w,h});
      items=slide().freeElements.filter(n=>{
        const r=n.rect;
        return nodeEl(n)&&r.x<left+w&&r.x+r.w>left&&r.y<top+h&&r.y+r.h>top;
      }).map(model);
    },commit=>{band?.remove();if(commit)choose([...new Set([...prior,...items])])});
    page.setPointerCapture(e.pointerId);
    return true;
  }
  function multi(){return picked.length>1&&picked.every(node)}
  function extend(e){
    const hit=eventElement(e).closest('.freeElement,.freeBox');
    if(!hit)return false;
    const item=byCard(hit)||selected;
    if(!node(item))return false;
    e.preventDefault();e.stopPropagation();
    const list=picked.filter(node);
    $('stage').focus({preventScroll:true});clearEditing();
    choose(list.includes(item)?list.filter(n=>n!==item):[...list,item]);
    return true;
  }
  function arrange(key){
    if(!multi()||picked.some(isLocked))return;
    const nodes=picked.map(node);
    if(key==='delete'){
      record('','删除自由元素');
      for(const item of nodes)Placement.remove(slide(),item);
      sweep();select(null);
    }else{
      const rects=FreeGeometry.arrange(nodes.map(n=>n.rect),key);
      if(!rects.some((r,i)=>['x','y','w','h'].some(k=>r[k]!==nodes[i].rect[k])))return;
      record('','对齐与分布');
      nodes.forEach((n,i)=>{HumanEdits.geometry(n,n.rect,rects[i]);position(n,rects[i])});
    }
    paint(current);
  }
  function show(){
    for(const el of $('deck').querySelectorAll('.freeBox'))el.remove();
    if(multi()&&!preview){
      for(const item of picked)box(pages[current],'freeBox editOnly',coords(node(item).rect));
      return;
    }
    const free=node(selected);
    const n=free||(owner&&['table','image'].includes(selected?.type)&&selected);
    if(!n||n.detachedId||preview||!nodeEl(n))return;
    const overlay=box(pages[current],'freeBox editOnly',coords(free?n.rect:Placement.absolute(owner,n)));
    if(isLocked(n)){overlay.classList.add('locked');return}
    for(const side of ['top','right','bottom','left','grip']){
      const edge=element(overlay,'span','freeEdge '+side);
      edge.title='拖动移动 · Alt 关闭磁吸';
      edge.onpointerdown=e=>drag(e,n,'move');
    }
    for(const dir of ['nw','n','ne','e','se','s','sw','w']){
      const h=element(overlay,'span','freeHandle');
      h.dataset.dir=dir;
      Object.assign(h.style,{left:dir.includes('w')?'0':dir.includes('e')?'100%':'50%',
        top:dir.includes('n')?'0':dir.includes('s')?'100%':'50%',cursor:dir+'-resize'});
      h.onpointerdown=e=>drag(e,n,dir);
    }
  }
  function menu(container,target){
    const n=node(target);
    if(!n)return;
    placementMenu(container,n);
    if(multi())return;
    const labels={front:'置于顶层',up:'上移',down:'下移',back:'置于底层',copy:'复制',delete:'删除'};
    for(const [key,label] of Object.entries(labels)){
      const item=button(container,'',label,label,()=>{
        container.hidePopover();
        if(!host.idle()||!node(target))return;
        select(target);action(key);
      });
      item.disabled=!!n.locked&&key!=='copy';
    }
  }
  function bind(){
    Insert43.bind();
    $('freeText').onclick=()=>Insert43.arm();
    $('freeImage').onclick=()=>add('free-image');
    $('freeTable').onclick=()=>add('free-table');
  }
  return {marquee,grid,organize,model,node,render,show,bind,action,update,float,drag,menu,extend,multi,arrange};
})();
