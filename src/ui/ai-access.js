'use strict';
// Call only from committed human gestures, after record() has captured the undo state.
const HumanEdits=(()=>{
  const labels={position:'位置',size:'尺寸',crop:'裁切与视野',annotations:'标注',style:'样式'};
  function mark(node,key){
    if(node?.type==='table')node=Free.node(node)||node;
    if(node)(node.manualOverrides??={})[key]=true;
  }
  function geometry(node,before,after){
    if(!before||!after)return;
    const differs=k=>Math.abs(before[k]-after[k])>0.001;
    if(differs('x')||differs('y'))mark(node,'position');
    if(differs('w')||differs('h'))mark(node,'size');
  }
  function seams(s,gap){
    if(gap.header)return;
    const old=past.at(-1).data.slides[current];
    if(gap.banner)return mark(s.cards[gap.cardId],'size');
    for(const c of Object.values(s.cards)){
      const prior=old.cards[c.id];if(!prior)continue;
      if(!gap.inner)geometry(c,prior.rect,c.rect);
      else for(const b of c.blocks)geometry(b,prior.blocks.find(t=>t.id===b.id)?.rect,b.rect);
    }
  }
  const flags={allowText:'允许润色文字',lockGeometry:'禁止移动与调整尺寸',lockData:'禁止更改数据'};
  function open(n){
    const dialog=element(document.body,'dialog','humanPermissions'), local={...n.aiPermissions};
    element(dialog,'strong','','人工修改保护');
    const marks=Object.keys(labels).filter(key=>n.manualOverrides?.[key]).map(key=>labels[key]);
    const summary=element(dialog,'p','',marks.length?marks.join(' · '):'尚未手动调整');
    const reset=button(dialog,'resetManualOverrides','重置保护','重置人工修改保护',()=>{
      reset.disabled=true;summary.textContent='点完成后将清除手动调整标记';
    });
    reset.disabled=!marks.length;
    element(dialog,'h4','','此对象的 AI 权限');
    for(const [key,label] of Object.entries(flags)){
      const row=element(dialog,'label'),box=element(row,'input');
      box.type='checkbox';box.checked=local[key]??key==='allowText';box.name=key;
      box.onchange=()=>{local[key]=box.checked};row.append(label);
    }
    const actions=element(dialog,'div','aiRow');
    button(actions,'','取消','取消',()=>dialog.close());
    button(actions,'saveAIPermissions','完成','完成',()=>{
      const changed=Object.keys(flags).some(k=>local[k]!==n.aiPermissions?.[k]);
      if(changed||reset.disabled&&marks.length){
        record('','调整人工修改保护');
        if(changed)n.aiPermissions=local;
        if(reset.disabled)delete n.manualOverrides;
      }
      dialog.close();
    }).className='primary';
    dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  function menu(menu,n){
    if(!n)return;
    n=Free.node(n)||n;
    const before=slide();
    button(menu,'aiObjectProtection','人工修改保护','人工修改保护…',()=>{menu.hidePopover();if(before===slide()&&host.idle())open(n)});
  }
  return {mark,geometry,seams,menu};
})();
