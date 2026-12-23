'use strict';
const LiveEditor=(()=>{
  const api=storage.api;
  let granted=false,last=0,pending,task,serial=0;
  function status(value){
    granted=value;
    if(!value){last=0;task=null;dismiss()}
    return value;
  }
  async function toggle(on=undefined){return status(!!(await api?.liveSession?.(on)))}
  if(api)toggle().catch(()=>{});
  const connected=()=>granted&&Date.now()-last<300000;
  const key=file=>String(file||'').toLowerCase().replaceAll('\\','/');
  const owns=file=>host.opened().some(p=>key(p)===key(file));
  const revisions=new Map();
  function fingerprint(x){
    const s=JSON.stringify(x)||'';
    let h=0;for(let i=0;i<s.length;i++)h=Math.imul(31,h)+s.charCodeAt(i)|0;
    return h+':'+s.length;
  }
  function remember(rev){
    if(revisions.has(rev))return revisions.get(rev);
    const record=new Map(project.slides.map((s,index)=>[s.id,{index,...Object.fromEntries(Object.keys(s).map(k=>[k,fingerprint(s[k])]))}]));
    revisions.set(rev,record);
    if(revisions.size>32)revisions.delete(revisions.keys().next().value);
    return record;
  }
  function revision(){const t=host.sessionInfo();return t.tabId+'-'+t.revision}
  function state(){
    const selectedElements=(picked.length>1?picked:selected?[selected]:picked).map(n=>{
      const c=slide().elements.find(e=>e.blocks?.includes(n));
      return {elementId:n.id,type:n.type,cardId:c?.id,label:n.role||n.kind||n.type,rect:c?Placement.absolute(c,n):n.rect};
    });
    return {...host.sessionInfo(),deckRevision:revision(),slideId:slide().id,slideIndex:current+1,
      mode:isPresenting()?'presentation':editing?'text':'canvas',selectedElements};
  }
  async function query(method,p,deckRevision){
    const now=remember(deckRevision);
    if(method==='get_changes_since'){
      const prev=revisions.get(p.sinceRevision),changes=[];
      for(const id of new Set([...now.keys(),...(prev?.keys()||[])])){
        const a=prev?.get(id),b=now.get(id);
        const fields=!b?['deleted']:!a?['added']:[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>a[k]!==b[k]);
        if(fields.length)changes.push({slideId:id,fields});
      }
      return {ok:true,deckRevision,reset:!prev,changedSlideIds:changes.map(i=>i.slideId),changes};
    }
    return {ok:true,deckRevision,...await AIVision.query(method,p)};
  }
  function dismiss(){
    task=null;
    if(!pending)return;
    pending.modalSize?.disconnect();pending.modal?.remove();pending.bar.remove();pending=null;
  }
  function fresh(rev){
    if(revision()!==rev)throw Error('CONFLICT_REVISION: 文稿已修改，请重读');
  }
  function measurementContext(operations){
    const overflowIds=[],fontSizes=Object.create(null);
    const needed=operations?.some(o=>o.action==='fix_overflow'||o.op==='fix_overflow'||
      [o.selector].flat().some(key=>key==='has_overflow'||String(key).startsWith('fontSize<')));
    if(!needed)return {overflowIds,fontSizes};
    for(const page of pages){
      materialize(page);AutoFit.flush(page);check(page);
      for(const el of page.querySelectorAll('.field,.outside')){
        const id=byCard(el)?.id;
        if(!id)continue;
        if(el.matches('.overflow,.outside'))overflowIds.push(id);
        fontSizes[id]=parseFloat(getComputedStyle(el).fontSize)*.75;
      }
    }
    return {overflowIds,fontSizes};
  }
  async function propose(p,rev){
    if(p.expectedRevision!=null&&p.expectedRevision!==rev)throw Error('CONFLICT_REVISION: 文稿已修改，请重读');
    if(!host.idle()||pending&&!p.dryRun)throw Error('EDITOR_BUSY: 请先完成当前操作');
    await host.hydrate();fresh(rev);
    const opts=measurementContext(p.operations);
    const compute=operations=>AITransactions.apply(project,{...p,operations},opts);
    const {doc,changes,skipped}=await compute(p.operations);
    fresh(rev);
    archive.validate(doc);
    if(!granted)throw Error("DISABLED");
    const report={ok:true,deckRevision:rev,changes,skipped,dryRun:!!p.dryRun,preview:false};
    if(!changes.length||p.dryRun)return report;
    if(pending||!host.idle())throw Error('EDITOR_BUSY');
    const bar=element(document.body,'div','liveNotice');
    const handle=pending={bar,modalSize:/** @type {any} */(null),modal:/** @type {any} */(null)};
    const first=changes[0].slideId;
    const idx=d=>Math.max(0,d.slides.findIndex(s=>s.id===first));
    element(bar,'b','','✦ AI 已完成第 '+(idx(doc)+1)+' 页等 '+changes.length+' 项修改');
    const click=(parent,id,title,fn)=>button(parent,id,title,title,()=>host.run(fn));
    function accept(merged=doc){
      if(handle!==pending)return;
      fresh(rev);
      if(isPresenting()||dragging||printing)throw Error('请返回编辑状态');
      archive.pack(merged);
      const previous=HumanFeedback.snapshot(project);
      dismiss();clearEditing();
      mutate(()=>{project=merged;current=idx(project)},'应用 AI 提案');
      // Only accepted proposals advance the local feedback baseline.
      AIWorkspace.deliver(previous);
    }
    function show(mode){
      handle.modal?.remove();
      const modal=handle.modal=element(document.body,'dialog');modal.id='liveReview';
      const root=element(modal,'div',mode);
      const top=element(root,'header','','审阅 AI 修改');
      click(top,'','返回',()=>modal.close());
      const pair=element(root,'div','pair'),list=element(root,'div','liveItems'),footer=element(root,'footer');
      const selectedOps=new Set(p.operations);
      let candidate=doc,seq=0,pageId=first;
      const details=element(root,'div','liveDetails');
      root.insertBefore(details,pair);
      function preview(id){
        pageId=id;
        const notes=project.slides.find(s=>s.id===id)?.notes||'';
        const next=candidate.slides.find(s=>s.id===id)?.notes||'';
        details.textContent=notes===next?'':'演讲备注   '+(notes||'（无）')+'   →   '+(next||'（无）');
        pair.replaceChildren();
        for(const [title,source] of [['原稿',project],['修改后',candidate]]){
          const d=structuredClone(source),i=Math.max(0,d.slides.findIndex(s=>s.id===id));
          const col=element(pair,'div','',title+' · '+(i+1));
          const frame=element(col,'div','liveFrame'),page=element(frame,'div','sheet');
          render(page,d.slides[i],i,d);page.inert=true;
          page.querySelectorAll('.editOnly,button').forEach(el=>el.remove());
          page.style.transform='scale('+frame.getBoundingClientRect().width/1280+')';
        }
      }
      p.operations.forEach((op,i)=>{
        const row=element(list,'label'),check=element(row,'input');
        check.type='checkbox';check.checked=true;
        const ids=[...new Set(changes.filter(c=>c.index===i+1).map(c=>c.slideId||first))];
        const names={update_text:'修改文字',set_notes:'更新备注',update_table:'更新表格',set_cell:'修改单元格',set_table_style:'表格样式',change_theme:'全稿风格',replace_image:'替换图片',set_style:'修改样式',add_free_text:'新增文本框'};
        const action=op.action||op.op;
        if(!ids.length){check.disabled=true;check.checked=false;selectedOps.delete(op)}
        element(row,'span','',(i+1)+' · '+(names[action]||action)+(ids.length?'':' · 已跳过'));
        for(const id of ids){
          const number=project.slides.findIndex(s=>s.id===id)+1;
          click(row,'','第 '+(number||1)+' 页',()=>preview(id));
        }
        check.onchange=async()=>{
          if(check.checked)selectedOps.add(op);else selectedOps.delete(op);
          merge.disabled=true;
          const version=++seq;
          try{
            const ops=p.operations.filter(o=>selectedOps.has(o));
            const next=!ops.length?project:ops.length===p.operations.length?doc:(await compute(ops)).doc;
            if(version!==seq||pending!==handle)return;
            fresh(rev);candidate=next;preview(ids[0]||pageId);merge.disabled=!ops.length;
          }catch(e){if(version===seq){pair.replaceChildren();details.textContent=e.message}}
        };
      });
      click(footer,'','拒绝',dismiss);
      const merge=click(footer,'liveMerge','接受勾选项',()=>accept(candidate));
      click(footer,'liveAcceptAll','全部接受',()=>accept()).className='primary';
      const size=new ResizeObserver(()=>{
        for(const page of pair.querySelectorAll('.sheet'))page.style.transform='scale('+page.parentElement.getBoundingClientRect().width/1280+')';
      });
      size.observe(pair);handle.modalSize=size;
      modal.onclose=()=>{size.disconnect();modal.remove()};modal.showModal();preview(first);
    }
    click(bar,'','查看原稿',()=>show('before'));click(bar,'','查看修改',()=>show('after'));
    click(bar,'liveCompare','逐项审阅',()=>show(''));
    click(bar,'liveAccept','全部接受',()=>accept()).className='primary';click(bar,'liveReject','拒绝',dismiss);
    return {...report,preview:true,proposalId:rev+'-'+(++serial)};
  }
  async function dispatch({method,params:p,file}){
    try{
      if(file&&key(file)!==key(host.sourcePath())){
        if(owns(file))throw Error('INACTIVE_DOCUMENT: 请激活所需文稿');
        return {mismatch:true};
      }
      last=Date.now();granted=true;
      const rev=revision();
      remember(rev);
      if(method==='get_editor_state')return {ok:true,connected:true,...state()};
      if(method==='get_task'){const result=task?.context?.deckRevision===rev?task:null;task=null;return {ok:true,task:result||null}}
      if(method==='get_design_preferences')return {ok:true,...AIWorkspace.preferences()};
      if(method==='snapshot'){
        await host.hydrate();fresh(rev);
        return {ok:true,encoded:archive.pack(project).toBase64(),filePath:host.sourcePath()||host.sessionInfo().tabId,deckRevision:rev};
      }
      if(method==='apply_operations')return await propose(p,rev);
      const result=await query(method,p,rev);fresh(rev);return result;
    }catch(e){return {error:e.message,code:e.code||e.message.split(':')[0],operationIndex:e.operationIndex,violations:e.violations}}
  }
  return {measurementContext,status,query,dispatch,owns,state,dismiss,connected,enabled:()=>granted,toggle,
    async send(value){if(value.context?.deckRevision!==revision())throw Error('文稿已变更');if(!connected()||task)throw Error('客户端未连接或还有任务待读取');task=value;return true}};
})();
