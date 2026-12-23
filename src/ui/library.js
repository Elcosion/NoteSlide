'use strict';
// Each entry is a self-contained, validated one-page archive, never a
// reference into an open tab. The catalog contains no image or deck bytes.
const MaterialLibrary=(()=>{
  const labels={image:'图片',formula:'公式',table:'表格',card:'便签',page:'整页'};
  const dragType='application/x-noteslide-library';
  let desktop,connection,dragged;
  async function store(action,data=/** @type {any} */(undefined)){
    if(desktop)return desktop.library(action,data);
    connection??=new Promise((resolve,reject)=>{
      const request=indexedDB.open('NoteSlide-personal-library',1);
      request.onupgradeneeded=()=>{
        request.result.createObjectStore('index');
        request.result.createObjectStore('assets');
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const db=await connection;
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['index','assets'],action==='get'||action==='list'?'readonly':'readwrite');
      const catalog=tx.objectStore('index'),assets=tx.objectStore('assets');
      let value;
      if(action==='add'){
        const {name,tags,type,bytes}=data;
        value={id:uid(),name,tags,type,time:Date.now()};
        catalog.add(value,value.id);assets.add(bytes,value.id);
      }else if(action==='remove'){
        for(const id of data){catalog.delete(id);assets.delete(id)}
        value=true;
      }else if(action==='rename'||action==='touch'){
        const req=catalog.get(data.id);
        req.onsuccess=()=>{
          const item=req.result;
          if(!item){tx.abort();return}
          if(action==='touch')item.time=Date.now();
          else item.name=data.name;
          catalog.put(item,item.id);value=item;
        };
      }else{
        const req=action==='list'?catalog.getAll():assets.get(data);
        req.onsuccess=()=>value=action==='list'?req.result.sort((a,b)=>b.time-a.time):req.result;
      }
      tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error);
    });
  }
  function snippet(type,target){
    if(type==='page')return structuredClone(target);
    const s=Bento.createSlide('blank',false,project);
    if(type==='card'){
      const copy=Bento.copy(target);
      if(!Bento.insert(s,copy,null))throw Error('无法收藏此便签');
      Placement.copyAnchors(slide(),target,s,copy);Placement.project(s);
    }else{
      const c=makePaper(type==='image'?2:type==='table'?10:5,true);
      const b=c.blocks[0];
      if(type==='formula'){
        b.doc={blocks:[{runs:[{type:'math',latex:target.latex,displayMode:target.displayMode}]}]};
      }else{
        const {id,rect}=b;
        Object.assign(b,structuredClone(target),{id,rect,type});
        delete b.zIndex;delete b.locked;
      }
      if(!Bento.insert(s,c,null))throw Error('无法收藏此素材');
    }
    for(const b of allCards(s))delete b.imageSource;
    return s;
  }
  function titleOf(type,target){
    const hint=type==='formula'?target.latex:type==='page'?slideTitle(target):
      type==='image'?project.assets[target.imageAssetId]?.filename:type==='table'?plain(target.rows[0][0]):plain(target.blocks.find(b=>b.doc)?.doc);
    return (hint||labels[type]).trim().slice(0,90)||labels[type];
  }
  async function collect(type,target,name,tags='',assets=project.assets){
    const s=snippet(type,target);
    const doc={schemaVersion:4,meta:{title:name,meetingAndDate:''},
      theme:project.theme,footer:{...project.footer,text:''},slides:[s],assets};
    await host.hydrate(doc);
    await store('add',{name,tags,type,bytes:archive.pack(doc)});
  }
  function save(type,target){
    if(!target||!host.idle()||preview)return;
    const modal=element(document.body,'dialog','editOnly personalDialog');modal.id='libraryEntry';
    element(modal,'h2','','收藏'+labels[type]);
    const name=element(element(modal,'label','assetLabel','名称'),'input');
    name.maxLength=90;name.id='entryName';
    name.value=titleOf(type,target);
    const tags=element(element(modal,'label','assetLabel','分类标签'),'input');
    tags.maxLength=120;tags.id='entryTags';tags.placeholder='可选，用空格分隔';
    const actions=element(modal,'div','personalActions');
    button(actions,'','取消','取消',()=>modal.close());
    const save=button(actions,'entrySave','收藏','收藏',()=>{
      if(!name.value.trim()){name.focus();return}
      modal.close();
      host.run(async()=>{
        await collect(type,target,name.value.trim(),tags.value.trim());
        message('已收藏到个人素材库。');
      });
    });
    save.className='primary';
    modal.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.target.tagName==='INPUT'){e.preventDefault();save.click()}};
    modal.onclose=()=>modal.remove();
    modal.showModal();name.select();
  }
  function menu(parent,type,target){
    button(parent,'saveMaterial','收藏到个人素材库','收藏到个人素材库',()=>{
      parent.hidePopover();save(type,target);
    });
  }
  async function insert(item,anchor){
    if(!host.idle()||preview||cropping||annotating)return;
    await host.run(async()=>{
      const bytes=await store('get',item.id);
      const state=await archive.open(bytes),doc=state.doc;
      if(doc.slides.length!==1||state.kind!=='deck')throw Error('素材文件损坏');
      await store('touch',{id:item.id});
      if(item.type==='page'||fixedPage(slide()))return mergeSlides(state,[0],true);
      const card=doc.slides[0].elements.find(n=>n.type==='card');
      if(!card)throw Error('素材中找不到便签');
      const c=Bento.copy(card),s=structuredClone(slide()),assets={};
      const companions=Placement.copyAnchors(doc.slides[0],card,s,c);
      for(const b of [...c.blocks,...companions])for(const key of ['imageAssetId','compareAssetId'])if(b[key]){
        const source=doc.assets[b[key]];
        if(!source)throw Error('素材缺图');
        const id=uid();assets[id]={...source,id};b[key]=id;
      }
      if(!Bento.insert(s,c,anchor))throw Error('空间不足，请先新建一页。');
      await host.hydrate();
      archive.pack({...project,slides:project.slides.map((p,i)=>i===current?s:p),assets:{...project.assets,...assets}});
      clearEditing();
      mutate(()=>{Object.assign(project.assets,assets);project.slides[current]=s;return c.id},'插入个人素材');
    });
  }
  let reload,hoverTimer,carry;
  async function show(hover=false){
    if((!host.idle()&&!(hover&&dragging))||preview||isPresenting()||document.getElementById('materialDrawer'))return;
    const drawer=element(document.body,'aside','editOnly');drawer.id='materialDrawer';drawer.popover='manual';
    // Opening in the middle of a pointer drag must not let the matching
    // pointerup immediately light-dismiss the drawer.
    const listeners=new AbortController(),opts={signal:listeners.signal,capture:true};
    document.addEventListener('pointerdown',e=>{
      if(!eventElement(e).closest('#materialDrawer,#materialLibrary'))drawer.hidePopover();
    },opts);
    window.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!eventElement(e).closest('.libraryTools input')){
        e.preventDefault();e.stopImmediatePropagation();drawer.hidePopover();
      }
    },opts);
    const head=element(drawer,'div','materialHead');
    element(head,'strong','','个人素材库');
    const sort=button(head,'materialOrder','切换排序','最近使用',()=>{
      byName=!byName;sort.textContent=byName?'按名称':'最近使用';draw();
    });
    iconText(button(head,'closeLibrary','关闭','',()=>drawer.hidePopover()),'close');
    const search=element(drawer,'input');search.type='search';search.placeholder='搜索名称或标签';
    search.setAttribute('aria-label',search.placeholder);
    const filters=element(drawer,'div','libraryTypes');
    const results=element(drawer,'div','materialResults');
    const tools=element(drawer,'div','libraryTools');
    const hint=element(drawer,'p','assetTip','点击或拖到画布插入 · 拖入即可收藏');
    const chosen=new Set();
    let currentType='all',records=[],byName=false;
    const pending=new Map();
    // Decode only visible entries. Discard each thumbnail when it leaves the
    // scroll window so a library of many large figures stays inexpensive.
    const observer=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries){
        if(isIntersecting&&target.isConnected)void previewTile(target);
        else{pending.delete(target);target.replaceChildren()}
      }
    },{root:results,rootMargin:'120px'});
    async function previewTile(mini){
      const key=mini.dataset.key,token={};
      pending.set(mini,token);
      try{
        const {doc}=await archive.open(await store('get',key));
        if(!mini.isConnected||pending.get(mini)!==token)return;
        mini.replaceChildren();
        const sheet=element(mini,'div','sheet active');
        render(sheet,doc.slides[0],0,doc);
        sheet.querySelectorAll('.editOnly,.badge,button').forEach(n=>n.remove());
        sheet.style.transform='scale('+mini.clientWidth/1280+')';
      }catch{if(mini.isConnected)mini.textContent='预览不可用'}
    }
    function manage(){
      tools.replaceChildren();
      element(tools,'span','',chosen.size?'已选 '+chosen.size+' 项':records.length+' 项');
      const remove=button(tools,'removeMaterials','删除选中素材','删除选中',()=>confirm([...chosen]));
      remove.disabled=!chosen.size;
      if(currentType!=='all'){
        const group=records.filter(item=>item.type===currentType);
        button(tools,'clearMaterialType','清空当前分类的全部素材','清空分类',()=>confirm(group.map(n=>n.id))).disabled=!group.length;
      }
    }
    function confirm(ids){
      tools.replaceChildren();
      element(tools,'strong','','永久删除 '+ids.length+' 项？');
      button(tools,'','取消','取消',manage);
      const yes=button(tools,'confirmMaterials','确认删除','确认删除',async()=>{
        yes.disabled=true;
        try{
          await store('remove',ids);
          ids.forEach(id=>chosen.delete(id));
          await load();
        }catch{hint.textContent='清理未完成，请检查存储权限并重新打开素材库。';manage()}
      });
      yes.classList.add('danger');
    }
    function rename(item){
      tools.replaceChildren();
      const input=element(tools,'input');input.maxLength=90;input.value=item.name;
      const accept=async()=>{
        const name=input.value.trim();
        if(!name)return input.focus();
        try{await store('rename',{id:item.id,name});item.name=name;draw()}
        catch{hint.textContent='重命名失败，请重新打开素材库。'}
      };
      input.onkeydown=e=>{
        if(e.isComposing)return;
        if(e.key==='Enter')void accept();
        if(e.key==='Escape'){e.preventDefault();manage()}
      };
      button(tools,'','取消','取消',manage);
      button(tools,'renameMaterial','保存名称','保存',accept);
      input.select();
    }
    function draw(){
      observer.disconnect();pending.clear();results.replaceChildren();manage();
      const query=search.value.trim().toLowerCase();
      for(const item of records.sort((a,b)=>byName?a.name.localeCompare(b.name,'zh-CN',{numeric:true}):(b.time||0)-(a.time||0))){
        if(currentType!=='all'&&currentType!==item.type)continue;
        if(![item.name,item.tags].join(' ').toLowerCase().includes(query))continue;
        const row=element(results,'div','materialTile');
        const b=button(row,'',item.name,'',()=>{drawer.hidePopover();insert(item,null)});
        b.draggable=true;b.className='materialOpen';b.dataset.kind=item.type;
        const mini=element(b,'div','historyMini');
        mini.inert=true;mini.dataset.key=item.id;observer.observe(mini);
        element(b,'strong','',item.name);
        const line=element(row,'div','materialLine');
        const label=element(line,'label');
        const check=element(label,'input');check.type='checkbox';check.checked=chosen.has(item.id);
        label.append(labels[item.type]);
        check.onchange=()=>{if(check.checked)chosen.add(item.id);else chosen.delete(item.id);manage()};
        button(line,'','重命名','改名',()=>rename(item));
        button(line,'','删除此素材','删除',()=>confirm([item.id]));
        b.ondragstart=e=>{
          dragged=item;
          e.dataTransfer.setData(dragType,item.id);e.dataTransfer.effectAllowed='copy';
        };
        b.ondragend=()=>dragged=null;
      }
      if(!results.childElementCount)element(results,'p','assetTip',records.length?'没有匹配的素材。':'拖入图片、便签或整页，或右键收藏表格和公式。');
    }
    for(const [key,label] of Object.entries({all:'全部',...labels})){
      const b=button(filters,'',label,label,()=>{
        currentType=key;chosen.clear();
        for(const child of filters.children)child.setAttribute('aria-pressed',String(child===b));
        draw();
      });
      b.setAttribute('aria-pressed',String(key===currentType));
    }
    async function load(){
      try{
        records=await store('list');
        if(drawer.isConnected)draw();
      }catch{results.textContent='素材库不可用，请检查本地存储权限。'}
    }
    search.oninput=()=>{chosen.clear();draw()};
    drawer.addEventListener('toggle',()=>{
      if(drawer.matches(':popover-open'))return;
      listeners.abort();observer.disconnect();pending.clear();drawer.remove();
      if(reload===load)reload=null;
    });
    drawer.showPopover();reload=load;
    if(!hover)search.focus();
    await load();
  }
  const accepted=new WeakSet();
  function dropping(e){return accepted.has(e)}
  function feedback(active){
    const b=$('materialLibrary');
    if(!active){clearTimeout(hoverTimer);hoverTimer=null}
    else hoverTimer??=setTimeout(()=>show(true),400);
    b.classList.toggle('receiving',active);
    document.getElementById('materialDrawer')?.classList.toggle('receiving',active);
  }
  function receive(items,files=[]){
    feedback(false);
    if(!items.length&&!files.length)return;
    void host.run(async()=>{
      let count=0;
      for(const [type,target] of items){await collect(type,target,titleOf(type,target));count++}
      for(const file of files){
        if(!/^image\/(png|jpeg|webp|svg\+xml)$/i.test(file.type)&&!/\.(png|webp|jpe?g|svg)$/i.test(file.name))continue;
        const {asset}=await FigureLinks.decode(file);
        const block=makeBlock('image',320,190);
        block.imageAssetId=asset.id;
        await collect('image',block,asset.filename.slice(0,90),'',{[asset.id]:asset});count++;
      }
      await reload?.();
      message(count?'已收藏 '+count+' 项到素材库。':'请拖入 PNG、JPEG、WebP 或 SVG。');
    });
  }
  function bindDrop(){
    // Card/figure drags use pointer capture on the deck. Native files and
    // thumbnails use DataTransfer. Handle both without mutating the source.
    document.addEventListener('pointerdown',e=>{
      carry=null;
      if(e.button!==0||preview||cropping||annotating||isPresenting())return;
      const hit=eventElement(e);
      if(!hit.closest('#deck')||hit.closest('.pill,button,.field,.bannerGrip,.freeGrip'))return;
      const block=hit.closest('.blockGrip')?.block||hit.closest('.slot')?.nodeModel;
      const card=hit.closest('.card')?.nodeModel;
      const pair=block?.imageAssetId?['image',block]:card?['card',card]:null;
      if(pair)carry={pointer:e.pointerId,pair};
    },true);
    document.addEventListener('pointermove',e=>{
      if(carry?.pointer===e.pointerId)feedback(!!document.elementFromPoint(e.clientX,e.clientY)?.closest('#materialLibrary,#materialDrawer'));
    },true);
    document.addEventListener('pointerup',e=>{
      if(carry?.pointer!==e.pointerId)return;
      const {pair}=carry;carry=null;feedback(false);
      if(document.elementFromPoint(e.clientX,e.clientY)?.closest('#materialLibrary,#materialDrawer')){
        accepted.add(e);
        setTimeout(()=>receive([pair]),0);
      }
    },true);
    const reset=()=>{carry=null;feedback(false)};
    document.addEventListener('pointercancel',reset,true);
    window.addEventListener('blur',reset);
    document.addEventListener('dragend',reset,true);
    document.addEventListener('dragleave',e=>{
      if(!e.relatedTarget||!(e.relatedTarget instanceof Element)||!e.relatedTarget.closest('#materialLibrary,#materialDrawer'))feedback(false);
    },true);
    for(const name of ['dragover','drop'])document.addEventListener(name,e=>{
      if(!(e instanceof DragEvent)||dragged||preview||isPresenting()||!e.dataTransfer||
          !eventElement(e).closest('#materialLibrary,#materialDrawer'))return;
      e.preventDefault();e.stopImmediatePropagation();
      e.dataTransfer.dropEffect=dragPage==null?'copy':'move';
      if(name==='dragover'){feedback(true);return}
      const items=dragPage==null?[]:(pageSet.includes(dragPage)?pageSet:[dragPage]).map(i=>['page',project.slides[i]]);
      receive(items,Array.from(e.dataTransfer.files));
    },true);
  }
  function bind(api){
    desktop=api;
    $('materialLibrary').onclick=()=>{
      const drawer=document.getElementById('materialDrawer');
      if(drawer?.matches(':popover-open'))drawer.hidePopover();else void show();
    };
    bindDrop();
    for(const event of ['dragover','drop'])document.addEventListener(event,e=>{
      if(!(e instanceof DragEvent)||!dragged||!e.dataTransfer?.types.includes(dragType)||!eventElement(e).closest('#stage'))return;
      e.preventDefault();e.stopImmediatePropagation();e.dataTransfer.dropEffect='copy';
      if(event==='drop'){
        const item=dragged;dragged=null;
        document.getElementById('materialDrawer')?.hidePopover();
        insert(item,eventElement(e).closest('.card')?.nodeModel);
      }
    },true);
  }
  return {bind,save,menu,dropping};
})();
