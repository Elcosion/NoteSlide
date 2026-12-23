'use strict';
function followDeck(control,forced,unavailable=false,text='跟随全稿'){
  const row=control.closest('label,.backupRow,.positionRow');
  let tag=row.querySelector('.fromDeck');
  if(!tag){
    tag=element(row,'small','fromDeck','跟随全稿');
    row.insertBefore(tag,control.closest('.segments')||control);
  }
  if(tag.textContent!==text)tag.textContent=text;
  tag.hidden=!forced;
  control.disabled=!!(forced||unavailable);
}

// Use the fitted title size, including any synchronized group reduction.
function alignStepNumber(c,card){
  const title=Bento.inlineTitle(c);
  if(!title||!card)return;
  const el=viewNodes.get(c.step),heading=viewNodes.get(title);
  if(!el||!heading)return;
  const size=parseFloat(heading.style.fontSize)||title.defaultFontSizePt;
  const step=size*.82;
  el.classList.add('inlineStep');
  el.style.fontSize=step+'pt';
  el.style.paddingTop=((parseFloat(heading.style.paddingTop)||0)+(size-step)*.57)+'pt';
  el.style.alignContent='start';
  el.style.textAlign='left';
}

const PageControls=(()=>{
  let collapsed=false,backupBar,mainCount=0,backupCount=0;
  function backups(order){
    backupBar?.remove();
    const items=order.filter(i=>project.slides[i].isBackup);
    backupCount=items.length;mainCount=order.length-backupCount;
    const list=$('pages');
    if(!backupCount)return;
    const rows=items.map(i=>thumbs[i].closest('.thumb'));
    function toggle(){
      for(const row of rows)row.hidden=collapsed;
      backupBar.setAttribute('aria-expanded',String(!collapsed));
      backupBar.textContent=(collapsed?'▸':'▾')+' 备用页 '+backupCount;
    }
    backupBar=button(list,'backupBar','折叠或展开备用页','',()=>{
      collapsed=!collapsed;toggle();clearPageSet();fit();
    });
    list.insertBefore(backupBar,rows[0]);
    toggle();
  }
  function count(i){
    if(project.slides[i].isBackup&&collapsed&&backupBar){
      collapsed=false;backups(VariantOrder.indices(project));
    }
    $('counter').textContent=pageLabel(i)+' / '+(project.slides[i].isBackup?'B'+backupCount:mainCount);
  }
  // Inline edit, with Escape / blur cancellation for page navigation.
  function input(trigger,label,value,apply,blur=false){
    trigger.tabIndex=0;trigger.setAttribute('role','button');
    trigger.title=label;trigger.setAttribute('aria-label',label);
    function start(){
      if(trigger.hidden||trigger.getAttribute('aria-disabled')==='true')return;
      const edit=document.createElement('input');
      edit.type='text';edit.className='numberEntry';edit.setAttribute('aria-label',label);
      edit.value=value();trigger.hidden=true;trigger.after(edit);
      function finish(submit){
        if(!edit.isConnected)return;
        edit.onblur=null;edit.remove();trigger.hidden=false;
        if(submit)apply(edit.value);
      }
      edit.onblur=()=>finish(blur);
      edit.onkeydown=e=>{
        e.stopPropagation();
        if(['Enter','Escape'].includes(e.key)){e.preventDefault();finish(e.key==='Enter')}
      };
      edit.focus();edit.select();
      return edit;
    }
    trigger.onclick=start;
    trigger.onkeydown=e=>{
      if(['Enter',' '].includes(e.key)){e.preventDefault();start()}
    };
  }
  input($('counter'),'输入页码或备用页号，如 B3',()=>pageLabel(current),value=>{
    const target=PageTools.locate(project,value);
    if(target<0)return message('未找到该页，请输入当前版本的正文页码或 B1 等备用页号。');
    go(target);
  });
  input($('percent'),'输入图片缩放百分比，双击复位',()=>$('zoom').value,value=>{
    const pct=Number(value.trim().replace(/[%％]$/,''));
    if(!Number.isFinite(pct)||pct<=0)return message('请输入有效的缩放百分比。');
    if(selected?.imageAssetId)setZoom(selected,pct/100);
  },true);
  const zoomRow=requireValue($('percent').parentElement);
  zoomRow.addEventListener('dblclick',e=>{
    if(!eventElement(e).matches('#percent,.numberEntry'))return;
    const edit=zoomRow.querySelector('.numberEntry');
    if(edit instanceof HTMLInputElement){edit.onblur=null;edit.remove();$('percent').hidden=false}
    if(selected?.imageAssetId)setZoom(selected,1);
  });
  return {count,backups,get collapsed(){return collapsed}};
})();
