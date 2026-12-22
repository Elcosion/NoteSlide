'use strict';
const Typography=(()=>{
  const {axes,config,pair,sheet,render}=FontStyles;
  function sync(doc){
    const keys=config(doc);
    axes.forEach(([id],i)=>$(id).value=keys[i]);
  }
  // A collapsed selection sets the current paragraph. For a multi-paragraph
  // field, keep the other paragraphs (including their inherited fonts) intact.
  function apply(axis,value,selection){
    const doc=structuredClone(docOf(editing)),items=units(doc);
    let [lo,hi]=selection;
    const index=items.slice(0,lo).filter(x=>!x).length;
    if(lo===hi){
      while(lo&&items[lo-1])lo--;
      while(hi<items.length&&items[hi])hi++;
    }
    const all=!lo&&hi===items.length;
    const inherited=doc.fontPreset;
    const change=p=>{
      if(axis==null)return;
      const keys=pair(p||inherited);
      keys[axis]=value;
      return (keys[0]||'')+':'+(keys[1]||'');
    };
    // A partial reset removes the document default from the target only.
    // Materialize the old default on the other runs before clearing it.
    if(!all&&axis==null&&inherited){
      for(const item of items)if(item?.type==='text')item.fontPreset??=inherited;
      for(const b of doc.blocks)if(!b.runs.length)b.fontPreset??=inherited;
      delete doc.fontPreset;
    }
    if(all){
      if(axis==null)delete doc.fontPreset;
      else doc.fontPreset=change(inherited);
    }
    const update=target=>{
      const next=change(target.fontPreset);
      if(next&&next!==doc.fontPreset)target.fontPreset=next;
      else delete target.fontPreset;
    };
    for(const item of items.slice(lo,hi))if(item?.type==='text')update(item);
    if(all)doc.blocks.forEach(update);
    else if(lo===hi)update(doc.blocks[index]);
    doc.blocks=compactRuns(items,doc);
    applyDoc(doc,selection,'更改文字字体');
  }
  function bind(){
    const trigger=$('fontChoice'),menu=element($('workspace'),'div','editOnly');
    menu.id='fontMenu';
    menu.popover='auto';
    menu.setAttribute('aria-label','段落与选区字体');
    trigger.popoverTargetElement=menu;
    menu.onmousedown=e=>e.preventDefault();
    axes.forEach(([id,fonts],axis)=>{
      const select=$(id);
      for(const [key,[label]] of Object.entries(fonts)){
        const option=element(select,'option','',label);
        option.value=key;
        option.style.fontFamily=fonts[key][1]+',var(--font-ui)';
      }
      select.onchange=()=>{
        const keys=config(project);
        keys[axis]=select.value;
        mutate(()=>{
          AutoFit.enable(project);
          project.typography={cjkFont:keys[0],latinFont:keys[1]};
        },'更改全稿'+(axis?'英文':'中文')+'字体');
      };
    });
    trigger.onclick=()=>{
      if(!editing?.isConnected)return;
      remember();
      const target=editing,selection=[...rangeAt],doc=docOf(target);
      const list=units(doc),i=selection[0],at=list[i]||list[i-1];
      const block=doc.blocks[list.slice(0,i).filter(t=>!t).length];
      const local=pair(at?.fontPreset||block?.fontPreset||doc.fontPreset),defaults=config(project);
      const choose=(axis,value)=>{
        menu.hidePopover();
        if(target===editing&&target.isConnected)apply(axis,value,selection);
      };
      menu.replaceChildren();
      const row=element(menu,'div','fontHeader');
      element(row,'strong','',selection[0]===selection[1]?'当前段落':'选中文字');
      button(row,'fontReset','恢复全稿默认','恢复全稿默认',()=>choose());
      const cols=element(menu,'div','fontColumns');
      axes.forEach(([id,fonts],axis)=>{
        const col=element(cols,'div','');
        element(col,'h3','',axis?'英文与数字':'中文');
        for(const [name,[title,family,label]] of Object.entries(fonts)){
          const b=button(col,'',title,axis?label+' 123':title,()=>choose(axis,name));
          b.dataset[id]=name;
          b.style.fontFamily=family+',var(--font-ui)';
          b.setAttribute('aria-pressed',name===(local[axis]||defaults[axis]));
        }
      });
      const rect=trigger.getBoundingClientRect();
      Object.assign(menu.style,{left:clamp(rect.left-12,8,innerWidth-316)+'px',top:rect.bottom+8+'px'});
    };
  }
  return {bind,sheet,sync,render};
})();
