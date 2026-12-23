'use strict';
const TabStore=(()=>{
  // contextBridge cannot carry Maps. Preserve shared asset descriptors and
  // tree references without copying the same base64 value per Undo entry.
  function encode(root){
    const seen=new Map(),table=[];
    function ref(v){
      if(v===undefined)return [];
      if(v===null||typeof v!=='object')return v;
      if(seen.has(v))return [seen.get(v)];
      const id=table.length;
      seen.set(v,id);
      const kind=Array.isArray(v)?'a':v instanceof Map?'m':'o';
      /** @type {[string,unknown[]]} */
      const row=[kind,[]];
      table.push(row);
      for(const [key,value] of kind==='m'?v:Object.entries(v))row[1].push([key,ref(value)]);
      return [id];
    }
    ref(root);
    return JSON.stringify(table);
  }
  function decode(raw){
    const table=JSON.parse(raw);
    const objects=table.map(([kind])=>kind==='a'?[]:kind==='m'?new Map():{});
    table.forEach(([kind,entries],i)=>{
      const obj=objects[i];
      for(const [key,r] of entries){
        const value=Array.isArray(r)?objects[r[0]]:r;
        if(kind==='m')obj.set(key,value);
        else Object.defineProperty(obj,key,{value,enumerable:true,writable:true,configurable:true});
      }
    });
    return objects[0];
  }
  function build(act,api){
    let active,count,expand;
    const row=element(document.body,'div');
    row.id='tabBar';
    requireValue(document.querySelector('main')).before(row);
    const logo=element(row,'span','logo');element(logo,'i');
    logo.title='NoteSlide';
    row.append($('fileMenu'));
    element(row,'i','tabDivider');
    const list=element(row,'div','tabList');list.setAttribute('role','tablist');
    function fade(){
      list.classList.toggle('fadeStart',list.scrollLeft>1);
      list.classList.toggle('fadeEnd',list.scrollWidth-list.clientWidth>list.scrollLeft+1);
    }
    new ResizeObserver(fade).observe(list);
    list.addEventListener('scroll',fade);
    let destination=0,lastWheel=-Infinity;
    list.onwheel=e=>{
      if(!e.deltaY||e.deltaX||e.ctrlKey||e.metaKey)return;
      const max=list.scrollWidth-list.clientWidth;
      if(max<=0)return;
      e.preventDefault();
      if(e.timeStamp-lastWheel>200)destination=list.scrollLeft;
      lastWheel=e.timeStamp;
      destination=clamp(destination+e.deltaY*(e.deltaMode===1?18:1),0,max);
      list.scrollTo({left:destination});
    };
    iconText(button(row,'newTab','新建标签页 Ctrl+T','',()=>act('new')),'plus');
    row.append($('tabTools'));
    const hint=element(document.body,'div','tabHint','松手独立为新窗口');
    hint.hidden=true;
    const menu=element(document.body,'div');
    menu.id='tabMenu';
    menu.popover='auto';
    menu.addEventListener('toggle',()=>{if(!menu.matches(':popover-open'))menu.replaceChildren()});
    if(api){
      row.classList.add('native');
      const buttons=element(row,'div','windowButtons');
      iconText(button(buttons,'minWindow','最小化','',()=>api.window('min')),'minus');
      expand=button(buttons,'maxWindow','最大化','',()=>api.window('max'));iconText(expand,'maximize');
      iconText(button(buttons,'closeWindow','关闭窗口','',()=>api.window('close')),'close');
    }
    function menuFor(e,t){
      e.preventDefault();
      menu.replaceChildren();
      const item=(label,key,disabled=false)=>{
        const cmd=button(menu,'',label,label,()=>{menu.hidePopover();act(key,t)});
        cmd.disabled=disabled;
        cmd.dataset.tabAction=key;
      };
      if(api){
        item('移至新窗口','move',count<2);
        item('合并所有窗口到此窗口','merge');
      }
      item('关闭其他标签页','others',count<2);
      item('关闭标签页','close');
      menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-215))+'px';
      menu.style.top='36px';
      menu.showPopover();
    }
    function gesture(e,t,el){
      if(e.button===1){e.preventDefault();act('close',t);return}
      if(e.button!==0||eventElement(e).closest('button'))return;
      const dx=e.clientX,dy=e.clientY;
      let over;
      const target=ev=>document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.docTab');
      const outside=ev=>api&&(Math.abs(ev.clientY-dy)>36||ev.clientX<0||ev.clientX>=innerWidth||ev.clientY<0);
      el.setPointerCapture(e.pointerId);
      el.onpointermove=ev=>{
        over?.classList.remove('tabDrop');
        if(outside(ev)){
          hint.hidden=false;
          hint.style.left=Math.max(6,Math.min(ev.clientX+6,innerWidth-195))+'px';
          hint.style.top=Math.max(40,Math.min(ev.clientY+12,innerHeight-50))+'px';
          hint.textContent=count>1?'松手独立为新窗口':'拖至另一窗口标签栏合并';
        }else{
          hint.hidden=true;
          over=target(ev);
          if(over&&over!==el)over.classList.add('tabDrop');
        }
      };
      el.onlostpointercapture=el.onpointerup=ev=>{
        over?.classList.remove('tabDrop');
        hint.hidden=true;
        el.onpointermove=el.onpointerup=el.onlostpointercapture=null;
        if(ev.type!=='pointerup')return;
        if(outside(ev))return act('move',t,{x:ev.screenX,y:ev.screenY});
        const to=target(ev);
        if(to&&to!==el&&Math.abs(dx-ev.clientX)>4)return act('reorder',t,to.session);
        act('activate',t);
      };
    }
    function draw(tabs,chosen,name){
      const changed=active!==chosen;
      active=chosen;
      count=tabs.length;
      const existing=new Map([...list.children].map(el=>[el.session,el]));
      const items=tabs.map(t=>{
        let el=existing.get(t);
        if(!el){
          el=document.createElement('div');
          el.session=t;
          el.className='docTab';
          el.setAttribute('role','tab');
          el.oncontextmenu=e=>menuFor(e,t);
          el.onpointerdown=e=>gesture(e,t,el);
          el.onkeydown=e=>{
            if(e.target!==el||e.ctrlKey||e.metaKey||e.altKey)return;
            const next={ArrowLeft:el.previousElementSibling||list.lastElementChild,
              ArrowRight:el.nextElementSibling||list.firstElementChild,
              Home:list.firstElementChild,End:list.lastElementChild,Enter:el,' ':el}[e.key];
            if(!next)return;
            e.preventDefault();e.stopPropagation();
            act('activate',next.session);
            next.focus({preventScroll:true});
          };
          element(el,'span','tabTitle');
          iconText(button(el,'','关闭标签页 Ctrl+W','',()=>act('close',t)),'close');
        }
        el.tabIndex=t===chosen?0:-1;
        el.lastElementChild.tabIndex=el.tabIndex;
        el.setAttribute('aria-selected',String(t===chosen));
        el.classList.toggle('unsaved',t.dirty);
        el.title=(t.dirty?'* ':'')+(t.filePath||name(t));
        if(el.firstChild.textContent!==name(t))el.firstChild.textContent=name(t);
        return el;
      });
      const reordered=items.length!==list.children.length||items.some((el,i)=>list.children[i]!==el);
      if(reordered)list.replaceChildren(...items);
      if(changed||reordered){
        lastWheel=-Infinity;
        items[tabs.indexOf(chosen)]?.scrollIntoView({block:'nearest',inline:'nearest'});
        fade();
      }
    }
    function maximized(yes){
      iconText(expand,yes?'restore':'maximize');
      expand.title=yes?'还原':'最大化';
      expand.setAttribute('aria-label',expand.title);
    }
    return {draw,maximized};
  }
  return {build,encode,decode};
})();
