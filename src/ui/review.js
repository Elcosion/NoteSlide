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
    element(banner,'span','',pending.error||(pending.sandbox?'AI 沙盒已就绪':'文件已在外部更新')+'（'+count+' 处修改）');
    if(!pending.error){
      const label=pending.sandbox?'审阅沙盒':'审阅差异';
      button(banner,'openReview',label,label,()=>review(t,pending)).className='primary';
      if(pending.sandbox){
        button(banner,'discardSandbox','丢弃沙盒副本，保留原稿','全部丢弃',()=>apply(t,pending,[]));
        return;
      }
      if(!AIGuard.compare(project,pending.doc).length)button(banner,'loadReview','直接载入外部版本，可撤销','直接载入',()=>apply(t,pending,pending.changes,true));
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
    const sandbox=stamp.startsWith('sandbox:');
    const pending=t.external=/** @type {any} */({stamp,sandbox});
    if(t.dirty)saver.changed(t);
    try{
      const bytes=await api.external(id,stamp,'read');
      const {doc,kind}=await archive.open(new Uint8Array(bytes));
      if(t.external!==pending||!tabs.includes(t))return;
      if(kind!=='deck'||doc.slides.flatMap(allCards).some(b=>[b.imageAssetId,b.compareAssetId].some(id=>id&&!doc.assets[id]))||
          doc.identity?.secondaryAssetId&&!doc.assets[doc.identity.secondaryAssetId]||
          doc.logo?.assetId&&!doc.assets[doc.logo.assetId])throw Error('外部版本含缺失资源。');
      pending.doc=doc;
      pending.changes=DeckDiff.compare(t.baseline||t.project,doc);
      if(!pending.changes.length){
        await saver.settle(t);
        if(!sandbox)await api.external(id,stamp,'accept');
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
  function apply(t,pending,chosen,direct=false,authorized=false){
    dialog?.close();
    if(t!==active()||t.external!==pending||!host.idle())return;
    run(async()=>{
      remember();
      await saver.settle(t);
      const clean=!pending.sandbox&&(direct||!t.dirty&&chosen.length===pending.changes.length);
      let merged;
      if(chosen.length){
        merged=clean?structuredClone(pending.doc):DeckDiff.merge(project,pending.doc,chosen);
        for(const s of merged.slides)Bento.revive(s);
        archive.validate(merged);
        AIGuard.enforce(project,merged,authorized);
      }
      // The main process verifies that the reviewed bytes are still current.
      // Keep auto-save suspended if the review was declined.
      await api.external(t.tabId,pending.stamp,merged||!pending.sandbox?'accept':'discard');
      if(t.external!==pending)throw Error('外部版本再次更新，请重新审阅。');
      delete t.external;
      if(!pending.sandbox){
        t.baseline=pending.doc;
        t.writePaused=!merged;
      }
      sync();
      if(!merged){
        if(pending.sandbox){
          if(t.dirty)saver.changed(t);
          message('沙盒已丢弃，原稿未变。');
          return;
        }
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
    const head=element(modal,'h2','',pending.sandbox?'AI 沙盒差异审阅':'AI 修改差异审阅');
    iconText(button(head,'','关闭审阅','',()=>modal.close()),'close');
    const body=element(modal,'div','reviewBody');
    const list=element(body,'div','reviewList'),view=element(body,'div','reviewViewer');
    const previews=element(view,'div','reviewPages'),detail=element(view,'div','reviewDetail');
    const approval=element(modal,'div','guardApproval');
    element(approval,'strong','','科研数据保护 · DATA_INTEGRITY_VIOLATION');
    const differences=element(approval,'pre');
    const label=element(approval,'label'),confirmData=element(label,'input');
    confirmData.type='checkbox';confirmData.id='approveScientificChanges';
    label.append('已核对差异，允许本次更改受保护的数据');
    approval.hidden=true;
    const actions=element(modal,'div','dialogActions');
    const selected=new Set();
    function submit(items){
      if(items.length&&!confirmData.checked&&!approval.hidden){
        try{
          const selection=items.length===changes.length&&!t.dirty&&!pending.sandbox?doc:DeckDiff.merge(project,doc,items);
          if(AIGuard.compare(project,selection).length){confirmData.focus();return}
        }catch(e){message(e.message);return}
      }
      apply(t,pending,items,false,confirmData.checked);
    }
    const reject=pending.sandbox?'全部丢弃':'全部拒绝';
    button(actions,'rejectReview',reject,reject,()=>submit([]));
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
    const violations=AIGuard.compare(project,doc);
    if(violations.length){
      approval.hidden=false;
      const kinds={images:'图片',numbers:'数值或单位',formulas:'公式',text:'文字',layout:'版式',policy:'保护策略'};
      const format=v=>Array.isArray(v)?v.join('，')||'空':typeof v==='object'?JSON.stringify(v):v??'空';
      differences.textContent=violations.map(v=>(v.slideIndex?'第 '+v.slideIndex+' 页':'全稿')+' · '+kinds[v.kind]+'  '+format(v.before)+' → '+format(v.after)).join('\n');
    }
    update();modal.showModal();
    show(changes[0],list.firstElementChild);
  }
  return {sync,onDisk};
}
