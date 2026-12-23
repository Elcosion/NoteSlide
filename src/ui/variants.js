'use strict';
function goRelative(delta){
  if(!project.activeVariantId)return go(current+delta);
  const order=VariantOrder.indices(project);
  const i=order[order.indexOf(current)+delta];
  if(i!=null)go(i);
}
const VariantUI=(()=>{
  const known=new WeakMap();
  function normalize(){
    const ids=project.slides.map(s=>s.id),live=new Set(ids),prior=known.get(project);
    known.set(project,live);
    for(const v of project.variants||[]){
      v.slideIds=[...new Set(v.slideIds.filter(id=>live.has(id)))];
      if(v.id===project.activeVariantId&&prior){
        // New slides appear next to their predecessor in the current talk only.
        ids.forEach((id,i)=>{
          if(!prior.has(id)&&!v.slideIds.includes(id)){
            const at=v.slideIds.indexOf(ids[i-1]);
            v.slideIds.splice(at<0?v.slideIds.length:at+1,0,id);
          }
        });
      }
    }
    if(project.variants)project.variants=project.variants.filter(v=>v.slideIds.length);
    if(project.activeVariantId&&!project.variants?.some(v=>v.id===project.activeVariantId))project.activeVariantId=null;
    const order=VariantOrder.indices(project);
    if(!order.includes(current))current=order[0];
    return order;
  }
  function use(id){
    if(id===project.activeVariantId)return;
    mutate(()=>{project.activeVariantId=id;current=VariantOrder.indices(project)[0]},'切换汇报版本');
  }
  function sync(order){
    const active=VariantOrder.find(project),switcher=$('variantSwitch'),list=$('variantPicker');
    $('count').textContent=order.length;
    $('masterCount').hidden=!!project.variants?.length;
    switcher.hidden=!$('masterCount').hidden;
    list.replaceChildren();
    if(!switcher.hidden){
      switcher.textContent=(active?.name||'主稿')+' ▾';
      switcher.title=(active?.name||'完整主稿')+' · '+order.length+' 页';
      for(const v of [{id:null,name:'完整主稿'},...project.variants]){
        const b=button(list,'',v.name,v.name,()=>{list.hidePopover();use(v.id)});
        b.setAttribute('aria-pressed',String((active?.id??null)===v.id));
      }
      button(list,'','管理汇报版本','管理汇报版本…',()=>{list.hidePopover();manage()});
    }
    if(!active)return;
    const visible=new Set(order);
    for(const [i,t] of thumbs.entries())t.closest('.thumb').hidden=!visible.has(i);
    for(const i of order)$('pages').append(thumbs[i].closest('.thumb'));
  }
  function pick(e,i){
    if(!project.activeVariantId)return false;
    if(!pageSet.length)pageAnchor=current;
    const order=VariantOrder.indices(project),a=order.indexOf(pageAnchor),b=order.indexOf(i);
    const prev=pageSet.length?pageSet:[current];
    const set=e.shiftKey&&a>=0?order.slice(Math.min(a,b),Math.max(a,b)+1).filter(k=>!PageControls.collapsed||!project.slides[k].isBackup):
      e.ctrlKey||e.metaKey?prev.includes(i)&&prev.length>1?prev.filter(j=>j!==i):[...new Set([...prev,i])]:[i];
    if(!e.shiftKey)pageAnchor=i;
    go(set.includes(i)?i:set.at(-1));
    ThumbSet.mark(set);return true;
  }
  function drop(indices,to,after){
    const v=VariantOrder.find(project);
    if(!v)return false;
    const ids=indices.map(i=>project.slides[i].id);
    const next=VariantOrder.move(v.slideIds,ids,project.slides[to].id,after);
    if(next!==v.slideIds)mutate(()=>{v.slideIds=next},'调整版本页序');
    return true;
  }
  function move(from,to){
    if(!project.activeVariantId)return false;
    const ids=VariantOrder.indices(project),target=ids[ids.indexOf(from)+to-from];
    if(target!=null)drop([from],target,to>from);
    return true;
  }
  function exclude(selection=pageSet){
    const v=VariantOrder.find(project);
    if(!v)return false;
    const removed=new Set((selection.length?selection:[current]).map(i=>project.slides[i].id));
    const keep=v.slideIds.filter(id=>!removed.has(id));
    if(!keep.length)message('每个汇报版本至少保留一页。');
    else{
      mutate(()=>{v.slideIds=keep},'从汇报版本移除页面');
      message('已从当前版本移除，主稿仍保留这些页面。');
    }
    return true;
  }
  function manage(){
    $('filePanel').hidePopover();
    const d=element(document.body,'dialog','talkDialog');
    d.id='variantDialog';d.onclose=()=>d.remove();
    element(d,'h2','','管理汇报版本');
    element(d,'p','','勾选要展示的页，使用上下箭头调整播放顺序。页面内容和原图由各版本共享。');
    const choices=element(d,'div','talkChoices'),name=element(d,'input');
    name.id='variantName';name.maxLength=48;name.placeholder='输入版本名，例如 5 分钟周会';
    const list=element(d,'div','talkList'),note=element(d,'small'),actions=element(d,'div','dialogActions');
    let selectedId;
    const remove=button(actions,'','移除此版本','移除版本',()=>{
      const v=selectedId;
      if(!v)return;
      mutate(()=>{project.variants=project.variants.filter(n=>n.id!==v);if(project.activeVariantId===v)project.activeVariantId=null},'移除汇报版本');
      d.close();
    });
    button(actions,'','取消','取消',()=>d.close());
    const save=button(actions,'variantSave','应用汇报版本','应用版本',()=>{
      const text=name.value.trim(),ids=Array.from(list.querySelectorAll('input:checked'),n=>n.value);
      if(!text||!ids.length){note.textContent='请填写名称并至少勾选一页。';return}
      if(project.variants?.some(v=>v.name===text&&v.id!==selectedId)||text==='完整主稿'){note.textContent='请使用不同的版本名。';return}
      const v={id:selectedId||uid(),name:text,slideIds:ids};
      mutate(()=>{
        const items=project.variants??=[];
        if(selectedId)items[items.findIndex(item=>item.id===selectedId)]=v;
        else items.push(v);
        project.activeVariantId=v.id;current=VariantOrder.indices(project)[0];
      },'应用汇报版本');
      d.close();
    });
    save.className='primary';
    function show(v){
      selectedId=v?.id;remove.hidden=!selectedId;
      name.value=v?.name||'';note.textContent='';list.replaceChildren();
      for(const b of choices.children)b.setAttribute('aria-pressed',String(b.dataset.id===(selectedId||'')));
      const included=new Set(v?.slideIds||project.slides.map(s=>s.id));
      const indexes=new Map(project.slides.map((s,i)=>[s.id,i]));
      for(const id of new Set([...included,...indexes.keys()])){
        const i=indexes.get(id),s=project.slides[i];
        const row=element(list,'div'),label=element(row,'label'),box=element(label,'input');
        box.type='checkbox';box.value=id;box.checked=included.has(id);
        element(label,'span','',String(i+1).padStart(2,'0')+'　'+slideTitle(s));
        button(row,'','上移','↑',()=>{if(row.previousElementSibling)list.insertBefore(row,row.previousElementSibling)});
        button(row,'','下移','↓',()=>{if(row.nextElementSibling)list.insertBefore(row.nextElementSibling,row)});
      }
    }
    for(const v of [...project.variants||[],null]){
      const title=v?.name||'+ 新版本';
      button(choices,'',title,title,()=>show(v)).dataset.id=v?.id||'';
    }
    show(VariantOrder.find(project));d.showModal();name.focus();
  }
  function bind(){
    $('manageVariants').onclick=manage;
    $('variantPicker').ontoggle=()=>{
      if(!$('variantPicker').matches(':popover-open'))return;
      const b=$('variantSwitch').getBoundingClientRect();
      Object.assign($('variantPicker').style,{left:b.left+'px',top:b.bottom+5+'px',margin:0});
    };
  }
  return {bind,normalize,sync,move,drop,exclude,pick};
})();
