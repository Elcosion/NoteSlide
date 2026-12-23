'use strict';
function syncInspectorMode(globalMode=$('globalTab').getAttribute('aria-pressed')==='true'){
  const panel=requireValue(document.querySelector('aside'));
  const free=Free.node(selected);
  const type=free?.type||selected?.type;
  const mode=globalMode?'global':type==='free-text'?'text':
    type==='free-image'||type==='image'?'image':type==='free-table'||type==='table'?'table':
    cardTargets().length?'card':'page';
  if(panel.dataset.mode!==mode)panel.scrollTop=0;
  panel.dataset.mode=mode;
  $('globalTab').setAttribute('aria-pressed',String(globalMode));
  $('currentTab').setAttribute('aria-pressed',String(!globalMode));
  $('stripeOn').title=project.theme.hideAllAccents?'彩线已全稿隐藏，可在全稿设置中恢复':slide().hideAccents?'请先取消隐藏本页彩线':'设置本卡彩线';
  const numbered=cardTargets().filter(c=>c.step);
  $('stepOption').hidden=numbered.length===0;
  $('inlineStep').checked=numbered.every(c=>c.stepLayout!=='stacked');
  $('cardAdd').hidden=!cardTargets().length||picked.length>1;
  $('layerPanel').hidden=globalMode||!(free||owner&&['image','table'].includes(mode));
  $('floatBlock').hidden=!!free;
  $('floatingControls').hidden=!free;
  if(!free)return;
  $('freeLocked').checked=!!free.locked;
  $('floatingImage').hidden=mode!=='image';
  $('freeBorder').checked=!!free.border;
  $('freeShadow').checked=!!free.shadow;
  $('freeAlign').value=free.verticalAlign||'auto';
  $('freeFill').value=free.backgroundColor||'transparent';
}
function bindInspector(){
  $('inlineStep').onchange=()=>mutate(()=>{
    for(const c of cardTargets())if(c.step)c.stepLayout=$('inlineStep').checked?'inline':'stacked';
  },'调整编号位置');
  $('currentTab').onclick=()=>syncInspectorMode(false);
  $('globalTab').onclick=()=>syncInspectorMode(true);
  for(const area of ['stage','insert'])$(area).addEventListener('pointerdown',e=>{
    if(area==='stage'&&!eventElement(e).closest('.field,.card,.freeElement,.pageLogo'))return;
    if($('globalTab').getAttribute('aria-pressed')==='true')syncInspectorMode(false);
  },true);
  for(const b of $('cardAdd').querySelectorAll('button'))b.onclick=()=>addBlock(b.dataset.block);
  $('floatBlock').onclick=()=>Free.float();
  $('toFront').onclick=()=>Free.action('front');
  $('toBack').onclick=()=>Free.action('back');
  $('freeLocked').onchange=()=>Free.update({locked:$('freeLocked').checked});
  $('freeBorder').onchange=()=>Free.update({border:$('freeBorder').checked});
  $('freeShadow').onchange=()=>Free.update({shadow:$('freeShadow').checked});
  $('freeAlign').onchange=()=>Free.update({verticalAlign:$('freeAlign').value});
  $('freeFill').onchange=()=>Free.update({backgroundColor:$('freeFill').value});
}
bindInspector();
