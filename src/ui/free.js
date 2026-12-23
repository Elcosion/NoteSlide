'use strict';
// Table editing deliberately selects the table block, leaving the wrapper
// responsible only for slide coordinates, stacking and lock state.
const Free=(()=>{
  const model=n=>n.type==='free-table'?n.table:n;
  const node=target=>target&&slide()?.freeElements?.find(n=>n===target||model(n)===target);
  function render(page,s){
    for(const n of FreeGeometry.order(s.freeElements||[])){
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
      el.dataset.free=n.type;
      el.dataset.node=target.id;
      el.classList.add('freeElement');
      el.nodeModel=target;
      viewNodes.set(target,el);viewNodes.set(n,el);
    }
  }
  function position(n,rect){
    n.rect=rect;
    if(n.table)n.table.rect={...rect};
  }
  function append(n){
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
  function float(){
    const b=selected,c=owner;
    if(!c||!b||isLocked(b)||!['image','table'].includes(b.type))return;
    const rect={...b.rect,x:c.rect.x+b.rect.x,y:c.rect.y+b.rect.y};
    record('','转为自由浮动');
    Bento.removeBlock(c,b);
    append(b.type==='image'?{...b,type:'free-image',rect}:
      {id:uid(),type:'free-table',table:b,rect});
  }
  function update(props){
    const n=node(selected);
    if(!n||n.locked&&!('locked' in props))return;
    record('','设置自由元素');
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
      s.freeElements.splice(s.freeElements.indexOf(n),1);
      sweep();select(null);
    }else{
      const list=FreeGeometry.stack(s.freeElements,n,command);
      const old=FreeGeometry.order(s.freeElements);
      if(list.every((item,i)=>item===old[i]))return;
      record('','调整图层');
      list.forEach((b,i)=>b.zIndex=i);
      s.freeElements=list;
    }
    paint(current);
  }
  function drag(e,n,dir){
    if(n.locked||e.button!==0||preview||cropping||annotating)return;
    const page=pages[current],el=nodeEl(n),overlay=page.querySelector('.freeBox');
    if(!el||!overlay)return;
    $('stage').focus({preventScroll:true});clearEditing();
    const s=slide();
    const targets=FreeGeometry.guides([...Object.values(s.cards),...s.freeElements].filter(b=>b!==n).map(b=>b.rect));
    const guides={x:null,y:null};
    function guide(key,value){
      const horizontal=key==='y';
      if(value==null){guides[key]?.remove();guides[key]=null;return}
      const line=guides[key]??=box(page,'editOnly freeGuide',horizontal?[0,0,960,1]:[0,0,1,540]);
      line.style[horizontal?'top':'left']=value+'pt';
    }
    let rect;
    trackSheet(e,(dx,dy,_x,_y,ev)=>{
      const snap=ev.altKey?{x:[],y:[]}:targets;
      const p=FreeGeometry.transform(n.rect,dir,dx,dy,snap,n.type==='free-image'&&!ev.shiftKey);
      rect=p.rect;
      applyRect(el,rect);applyRect(overlay,rect);
      const frame=el.querySelector('.cropView');
      if(frame){
        const crop=cropBox(project.assets[n.imageAssetId],n.imageCrop);
        const [x,y,w,h]=fitRect(el,crop.width,crop.height);
        applyRect(frame,{x,y,w,h});
      }
      guide('x',p.x);guide('y',p.y);
    },(commit,same)=>{
      if(commit&&rect){record('',dir==='move'?'移动自由元素':'缩放自由元素');position(n,rect)}
      if(same)paint(current);
    });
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
      slide().freeElements=slide().freeElements.filter(n=>!nodes.includes(n));
      sweep();select(null);
    }else{
      const rects=FreeGeometry.arrange(nodes.map(n=>n.rect),key);
      if(!rects.some((r,i)=>['x','y','w','h'].some(k=>r[k]!==nodes[i].rect[k])))return;
      record('','对齐与分布');
      nodes.forEach((n,i)=>position(n,rects[i]));
    }
    paint(current);
  }
  function show(){
    for(const el of $('deck').querySelectorAll('.freeBox'))el.remove();
    if(multi()&&!preview){
      for(const item of picked)box(pages[current],'freeBox editOnly',coords(node(item).rect));
      return;
    }
    const n=node(selected);
    if(!n||preview||!nodeEl(n))return;
    const overlay=box(pages[current],'freeBox editOnly',coords(n.rect));
    if(n.locked){overlay.classList.add('locked');return}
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
    $('freeText').onclick=()=>add('free-text');
    $('freeImage').onclick=()=>add('free-image');
    $('freeTable').onclick=()=>add('free-table');
  }
  return {node,render,show,bind,action,update,float,drag,menu,extend,multi,arrange};
})();
