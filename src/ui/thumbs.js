'use strict';
const ThumbSet=(()=>{
  function mark(indices){
    const order=VariantOrder.indices(project);
    pageSet=indices.slice().sort((a,b)=>order.indexOf(a)-order.indexOf(b));
    for(const [i,index] of pageSet.entries()){
      const row=thumbs[index].closest('.thumb');
      row.classList.add('multi');
      if(pageSet.length>1)row.dataset.order=String(i+1);
    }
    thumbs[current].closest('.thumb').focus({preventScroll:true});
  }
  function copy(){
    const indices=pageSet.slice(),at=indices.at(-1)+1;
    const group=indices.map(i=>{const s=structuredClone(project.slides[i]);Bento.rekey(s);return s});
    mutate(()=>{project.slides.splice(at,0,...group);current=at},'批量复制页面');
    pageAnchor=at;
    mark(group.map((_,i)=>at+i));
  }
  function menu(context,backup){
    const clean=button(context,'copyLayout','复制版式并清空内容','复制版式并清空内容',()=>{});
    const favorite=button(context,'pageFavorite','收藏到个人素材库','收藏到个人素材库',()=>{});
    const ai=button(context,'pageAILock','','',()=>{});
    const duplicate=button(context,'bulkCopy','','',()=>{context.hidePopover();copy()});
    const remove=button(context,'bulkRemove','','',()=>{context.hidePopover();deletePages()});
    return target=>{
      if(!pageSet.includes(target))pickPage({},target);
      const indices=pageSet.slice(),many=indices.length>1;
      clean.hidden=favorite.hidden=many;
      clean.onclick=()=>{
        context.hidePopover();
        const copy=PageTools.blankCopy(project.slides[target]);
        mutate(()=>{current=target+1;project.slides.splice(current,0,copy)},'复制空白版式');
      };
      favorite.onclick=()=>{context.hidePopover();MaterialLibrary.save('page',project.slides[target])};
      const n=many?' ('+indices.length+')':'';
      const enable=!indices.every(i=>project.slides[i].isBackup);
      backup.textContent=(enable?'设为备用页':'恢复为正文页')+n;
      backup.onclick=()=>{context.hidePopover();setBackup(indices,enable)};
      const lock=!indices.every(i=>project.slides[i].aiLock?.locked);
      ai.textContent=(lock?'AI 只读锁定':'解除 AI 只读锁定')+n;
      ai.onclick=()=>{context.hidePopover();toggleAILock(indices.map(i=>project.slides[i]),lock)};
      duplicate.textContent='批量复制'+n;
      remove.textContent='批量删除'+n;
      for(const btn of [ai,backup,duplicate,remove])btn.setAttribute('aria-label',btn.textContent);
      duplicate.hidden=remove.hidden=!many;
      for(const btn of context.querySelectorAll('[data-png]'))btn.hidden=many;
    };
  }
  let badge,insertion;
  function clear(){
    insertion?.classList.remove('dropBefore','dropAfter');
    insertion=null;
  }
  function end(){
    clear();badge?.remove();badge=null;dragPage=null;
  }
  function drag(b,i){
    b.draggable=true;
    b.ondragstart=e=>{
      if(!pageSet.includes(i))pickPage({},i);
      dragPage=i;
      e.dataTransfer.setData('text/plain',String(i));
      e.dataTransfer.effectAllowed='move';
      if(pageSet.length>1){
        badge=element(document.body,'div','movingSet editOnly','移动 '+pageSet.length+' 页');
        badge.style.left=e.clientX+15+'px';badge.style.top=e.clientY+12+'px';
        e.dataTransfer.setDragImage(badge,0,0);
      }
    };
    const after=e=>e.clientY>b.getBoundingClientRect().top+b.offsetHeight/2;
    b.ondragover=e=>{
      if(dragPage==null)return;
      e.preventDefault();
      if(badge){badge.style.left=e.clientX+15+'px';badge.style.top=e.clientY+12+'px'}
      clear();insertion=b;
      b.classList.add(after(e)?'dropAfter':'dropBefore');
    };
    b.ondragleave=e=>{if(!b.contains(e.relatedTarget))clear()};
    b.ondragend=end;
    b.ondrop=e=>{
      if(dragPage==null)return;
      e.preventDefault();
      const from=dragPage,indices=pageSet.slice(),marker=i+Number(after(e));
      const at=marker-indices.filter(k=>k<marker).length;
      end();
      if(VariantUI.drop(indices,i,marker>i))return;
      if(indices.length<=1){movePage(from,at);return}
      const moved=indices.map(k=>project.slides[k]),others=project.slides.filter((_,k)=>!indices.includes(k));
      others.splice(at,0,...moved);
      if(others.every((s,k)=>s===project.slides[k]))return;
      mutate(()=>{project.slides=others;current=at+indices.indexOf(from)},'移动多页');
      pageAnchor=current;
      mark(moved.map((_,k)=>at+k));
    };
  }
  return {mark,menu,drag};
})();
