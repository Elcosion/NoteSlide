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
      const tx=db.transaction(['index','assets'],action==='add'?'readwrite':'readonly');
      const catalog=tx.objectStore('index'),assets=tx.objectStore('assets');
      let value;
      if(action==='add'){
        const {name,tags,type,bytes}=data;
        value={id:uid(),name,tags,type,time:Date.now()};
        catalog.add(value,value.id);assets.add(bytes,value.id);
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
      if(!Bento.insert(s,Bento.copy(target),null))throw Error('无法收藏此便签');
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
  function save(type,target){
    if(!target||!host.idle()||preview)return;
    const modal=element(document.body,'dialog','editOnly personalDialog');modal.id='libraryEntry';
    element(modal,'h2','','收藏'+labels[type]);
    const name=element(element(modal,'label','assetLabel','名称'),'input');
    name.maxLength=90;name.id='entryName';
    const hint=type==='formula'?target.latex:type==='page'?slideTitle(target):
      type==='image'?project.assets[target.imageAssetId]?.filename:type==='table'?plain(target.rows[0][0]):plain(target.blocks.find(b=>b.doc)?.doc);
    name.value=(hint||labels[type]).slice(0,75);
    const tags=element(element(modal,'label','assetLabel','分类标签'),'input');
    tags.maxLength=120;tags.id='entryTags';tags.placeholder='可选，用空格分隔';
    const actions=element(modal,'div','personalActions');
    button(actions,'','取消','取消',()=>modal.close());
    const save=button(actions,'entrySave','收藏','收藏',()=>{
      if(!name.value.trim()){name.focus();return}
      modal.close();
      host.run(async()=>{
        const s=snippet(type,target);
        const doc={schemaVersion:4,meta:{title:name.value.trim(),meetingAndDate:''},
          theme:project.theme,footer:{...project.footer,text:''},slides:[s],assets:project.assets};
        await host.hydrate(doc);
        const bytes=archive.pack(doc);
        await store('add',{name:name.value.trim(),tags:tags.value.trim(),type,bytes});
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
      if(item.type==='page'||fixedPage(slide()))return mergeSlides(state,[0],true);
      const card=doc.slides[0].elements.find(n=>n.type==='card');
      if(!card)throw Error('素材中找不到便签');
      const c=Bento.copy(card),s=structuredClone(slide()),assets={};
      for(const b of c.blocks)if(b.imageAssetId){
        const source=doc.assets[b.imageAssetId];
        if(!source)throw Error('素材缺图');
        const id=uid();assets[id]={...source,id};b.imageAssetId=id;
      }
      if(!Bento.insert(s,c,anchor))throw Error('空间不足，请先新建一页。');
      await host.hydrate();
      archive.pack({...project,slides:project.slides.map((p,i)=>i===current?s:p),assets:{...project.assets,...assets}});
      clearEditing();
      mutate(()=>{Object.assign(project.assets,assets);project.slides[current]=s;return c.id},'插入个人素材');
    });
  }
  async function show(){
    if(!host.idle()||preview)return;
    const drawer=element(document.body,'aside','editOnly');drawer.id='materialDrawer';drawer.popover='auto';
    const head=element(drawer,'div','materialHead');
    element(head,'strong','','个人素材库');
    iconText(button(head,'closeLibrary','关闭','',()=>drawer.hidePopover()),'close');
    const search=element(drawer,'input');search.type='search';search.placeholder='搜索名称或标签';
    search.setAttribute('aria-label',search.placeholder);
    const filters=element(drawer,'div','libraryTypes');
    const results=element(drawer,'div','materialResults');
    element(drawer,'p','assetTip','点击或拖到画布插入 · Ctrl+Z 撤销');
    drawer.addEventListener('toggle',()=>{if(!drawer.matches(':popover-open'))drawer.remove()});
    drawer.showPopover();search.focus();
    let records;
    try{records=await store('list')}catch{results.textContent='素材库不可用，请检查本地存储权限。';return}
    let currentType='all';
    function draw(){
      results.replaceChildren();
      const query=search.value.trim().toLowerCase();
      for(const item of records){
        if(currentType!=='all'&&currentType!==item.type)continue;
        if(![item.name,item.tags].join(' ').toLowerCase().includes(query))continue;
        const b=button(results,'',item.name,'',()=>{drawer.hidePopover();insert(item,null)});
        b.draggable=true;
        b.dataset.kind=item.type;
        element(b,'small','',labels[item.type]);element(b,'strong','',item.name);
        if(item.tags)element(b,'span','',item.tags);
        b.ondragstart=e=>{
          dragged=item;
          e.dataTransfer.setData(dragType,item.id);e.dataTransfer.effectAllowed='copy';
        };
        b.ondragend=()=>dragged=null;
      }
      if(!results.childElementCount)element(results,'p','assetTip',records.length?'没有匹配的素材。':'在便签、图片、表格、公式或页面缩略图上右键收藏，即可跨工程复用。');
    }
    for(const [key,label] of Object.entries({all:'全部',...labels})){
      const b=button(filters,'',label,label,()=>{
        currentType=key;
        for(const child of filters.children)child.setAttribute('aria-pressed',String(child===b));
        draw();
      });
      b.setAttribute('aria-pressed',String(key===currentType));
    }
    search.oninput=draw;draw();
  }
  function bind(api){
    desktop=api;$('materialLibrary').onclick=show;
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
  return {bind,save,menu};
})();
