'use strict';
function savedVersion(t){
  if(!/\.noteslide$/i.test(t.filePath))return;
  const {assets,...doc}=t.project;
  t.baseline={...structuredClone(doc),assets:{...assets}};
  delete t.external;
  delete t.writePaused;
}
function lockBadge(parent){
  const el=element(parent,'span','aiReadOnly editOnly');
  el.title='AI 只读锁定';
  el.append(toolIcon('lock'));
}
function toggleAILock(nodes,locked){
  mutate(()=>{
    for(const node of nodes)node.aiLock={...node.aiLock,locked};
  },locked?'AI 只读锁定':'解除 AI 只读锁定');
}
function reviewChanges(api,{tabs,active,remember,saver,run,mark}){
  let banner,dialog;
  function sync(){
    banner?.remove();
    const t=active(),pending=t?.external;
    if(!pending||pending.hidden||!pending.changes)return;
    banner=element(document.body,'div','reviewNotice editOnly');
    banner.setAttribute('role','status');
    const count=pending.changes.length;
    element(banner,'span','',pending.error||'文件已在外部更新（AI 修改了 '+count+' 处）');
    if(!pending.error){
      button(banner,'openReview','审阅差异','审阅差异',()=>review(t,pending)).className='primary';
      button(banner,'loadReview','直接载入外部版本，可撤销','直接载入',()=>apply(t,pending,pending.changes,true));
    }
    button(banner,'ignoreReview','保留当前副本，暂停覆盖原文件','忽略',()=>{
      pending.hidden=true;
      sync();message('已暂停覆盖原件，可另存为新文件。');
    });
  }
  async function onDisk({id,stamp}){
    const t=tabs.find(n=>n.tabId===id);
    if(!t||t.external?.stamp===stamp)return;
    if(t===active())dialog?.close();
    const pending=t.external=/** @type {any} */({stamp});
    if(t.dirty)saver.changed(t);
    try{
      const bytes=await api.external(id,stamp,'read');
      const {doc,kind}=await archive.open(new Uint8Array(bytes));
      if(t.external!==pending||!tabs.includes(t))return;
      if(kind!=='deck'||doc.slides.flatMap(allCards).some(b=>b.imageAssetId&&!doc.assets[b.imageAssetId])||
          doc.logo?.assetId&&!doc.assets[doc.logo.assetId])throw Error('外部版本含缺失资源。');
      pending.doc=doc;
      pending.changes=DeckDiff.compare(t.baseline||t.project,doc);
      if(!pending.changes.length){
        await saver.settle(t);
        await api.external(id,stamp,'accept');
        if(t.external!==pending)return;
        delete t.external;
        if(t.dirty)saver.changed(t);
      }
    }catch{
      pending.changes=[];
      pending.error='外部文件暂时无法读取，已暂停自动保存。';
    }
    if(t===active())sync();
  }
  function apply(t,pending,chosen,direct=false){
    dialog?.close();
    if(t!==active()||t.external!==pending||!host.idle())return;
    run(async()=>{
      remember();
      await saver.settle(t);
      const clean=direct||!t.dirty&&chosen.length===pending.changes.length;
      let merged;
      if(chosen.length){
        merged=clean?structuredClone(pending.doc):DeckDiff.merge(project,pending.doc,chosen);
        for(const s of merged.slides)Bento.revive(s);
        archive.validate(merged);
      }
      // The main process verifies that the reviewed bytes are still current.
      // Keep auto-save suspended if the review was declined.
      await api.external(t.tabId,pending.stamp,'accept');
      if(t.external!==pending)throw Error('外部版本再次更新，请重新审阅。');
      delete t.external;
      t.baseline=pending.doc;
      t.writePaused=!merged;
      sync();
      if(!merged){
        mark(true);
        saver.changed(t);
        message('已保留当前内容，按 Ctrl+S 可保存此版本。');
        return;
      }
      const id=slide().id;
      mutate(()=>{
        project=merged;
        current=Math.max(0,project.slides.findIndex(s=>s.id===id));
      },'应用外部修改');
      remember();
      if(clean){saver.cancel(t);mark(false)}
      message('已应用 '+chosen.length+' 处更改，可按 Ctrl+Z 撤销。');
    });
  }
  function review(t,pending){
    if(active()!==t||t.external!==pending||!host.idle())return;
    const {changes,doc}=pending;
    const modal=dialog=document.createElement('dialog');
    modal.id='aiReview';modal.setAttribute('aria-label','AI 修改差异审阅');
    document.body.append(modal);
    const head=element(modal,'h2','','AI 修改差异审阅');
    iconText(button(head,'','关闭审阅','',()=>modal.close()),'close');
    const body=element(modal,'div','reviewBody');
    const list=element(body,'div','reviewList'),view=element(body,'div','reviewViewer');
    const previews=element(view,'div','reviewPages'),detail=element(view,'div','reviewDetail');
    const actions=element(modal,'div','dialogActions');
    const selected=new Set();
    function submit(items){apply(t,pending,items)}
    button(actions,'rejectReview','全部拒绝','全部拒绝',()=>submit([]));
    button(actions,'acceptReview','全部接受','全部接受',()=>submit(changes));
    const applyBtn=button(actions,'mergeReview','应用已选更改','',()=>submit(changes.filter(c=>selected.has(c))));
    applyBtn.className='primary';
    const update=()=>{
      applyBtn.textContent='应用已选更改（'+selected.size+'）';
      applyBtn.disabled=!selected.size;
    };
    function size(){
      for(const page of previews.querySelectorAll('.sheet'))page.style.transform='scale('+page.parentElement.clientWidth/1280+')';
    }
    const observer=new ResizeObserver(size);
    observer.observe(previews);
    modal.onclose=()=>{observer.disconnect();modal.remove();if(dialog===modal)dialog=null};
    function show(change,row){
      list.querySelector('.current')?.classList.remove('current');row.classList.add('current');
      previews.replaceChildren();detail.replaceChildren();
      const id=change.slideId||slide().id;
      for(const [label,source] of [['当前版本',project],['外部版本',doc]]){
        const pane=element(previews,'div');
        const i=source.slides.findIndex(s=>s.id===id);
        element(pane,'strong','',label+(i<0?'':' · 第 '+(i+1)+' 页'));
        const mini=element(pane,'div','mini');
        mini.inert=true;
        if(i<0){element(mini,'div','','无此页');continue}
        // Layout updates geometry and weak bindings; isolate both previews.
        const page=element(mini,'div','sheet'),s=structuredClone(source.slides[i]);
        const copy={...source,slides:source.slides.slice()};
        copy.slides[i]=s;
        render(page,s,i,copy);
        page.querySelectorAll('.editOnly,.badge').forEach(n=>n.remove());
        page.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));
        if(change.cardId)for(const n of page.querySelectorAll('.card'))if(n.dataset.card===change.cardId)n.classList.add('reviewFocus');
      }
      element(detail,'strong','',change.summary);
      element(detail,'div','',change.fields.join(' · '));
      if(change.fields.includes('notes'))for(const version of [project,doc]){
        element(detail,'p','',version.slides.find(s=>s.id===id)?.notes||'（无备注）');
      }
      size();
    }
    const local=t.dirty?DeckDiff.compare(t.baseline||project,project):[];
    for(const change of changes){
      const row=element(list,'div');
      const conflict=local.some(c=>c.slideId===change.slideId&&(!c.cardId||!change.cardId||c.cardId===change.cardId));
      const prefix=change.slideIndex?'第 '+change.slideIndex+' 页':'全稿';
      const label=prefix+(change.cardIndex?' · 便签 '+change.cardIndex:'')+' · '+change.summary;
      const check=element(row,'input');check.type='checkbox';check.checked=!conflict;check.setAttribute('aria-label',label);
      if(!conflict)selected.add(change);
      check.onchange=()=>{if(check.checked)selected.add(change);else selected.delete(change);update();show(change,row)};
      const item=button(row,'',label,label,()=>show(change,row));
      if(conflict)element(item,'small','','本地也有修改，请确认后勾选');
    }
    update();modal.showModal();
    show(changes[0],list.firstElementChild);
  }
  return {sync,onDisk};
}
