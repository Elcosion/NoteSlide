'use strict';
function bindDrawers(){
  const workspace=$('workspace'),mode=$('sideMode');
  const key='noteslide.drawer.pins';
  const pins={Left:true,Right:true};
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    for(const side of Object.keys(pins))pins[side]=saved?.[side]!==false;
  }catch{/* Local file preferences can be disabled by browser policy. */}
  let focused=false,pressed=false,overCanvas=false;
  const exposed=new Set();
  const drawers=Object.keys(pins).map(side=>{
    const pane=requireValue(document.querySelector(side==='Left'?'nav':'aside')),edge=$('edge'+side),pin=$('pin'+side);
    const name=side==='Left'?'幻灯片':'属性';
    let timer;
    function show(on){
      clearTimeout(timer);
      if(on)exposed.add(check);else exposed.delete(check);
      pane.classList.toggle('revealed',on);
      edge.classList.toggle('open',on);
      pane.inert=!on&&(focused||!pins[side]);
      requireValue(pane.parentElement).classList.toggle('closed',pane.inert);
    }
    function update(){
      const fixed=pins[side];
      show(false);
      edge.hidden=focused||fixed;
      pin.setAttribute('aria-pressed',String(fixed));
      pin.title=(fixed?'自动隐藏':'固定')+name+'栏';
      pin.setAttribute('aria-label',pin.title);
    }
    function check(){
      clearTimeout(timer);
      if(pane.querySelector('#aiWorkspace:not([hidden])'))return;
      if(!overCanvas||pressed||dragging||dragPage!=null)return;
      if(pane.matches(':hover')||pane.contains(document.activeElement)&&
        activeElement().matches('input:not([type=checkbox]),select,textarea,[contenteditable]'))return;
      if(document.querySelector('dialog[open],:popover-open')||pane.querySelector('.spinning'))return;
      timer=setTimeout(()=>show(false),280);
    }
    function enter(){
      if(edge.hidden||pressed||dragging||isPresenting()||preview)return;
      overCanvas=false;show(true);
    }
    edge.onpointerenter=enter;
    edge.ondragenter=enter;
    pane.addEventListener('pointerenter',()=>{overCanvas=false;check()});
    pin.onclick=()=>{pins[side]=!pins[side];apply()};
    return {update};
  });
  function apply(save=true){
    for(const d of drawers)d.update();
    const hide=!pins.Left&&!pins.Right;
    mode.setAttribute('aria-pressed',String(hide||focused));
    mode.title=focused?'退出专注模式（\\）':hide?'固定两侧栏':'大画布模式';
    mode.setAttribute('aria-label',mode.title);
    if(save)try{localStorage.setItem(key,JSON.stringify(pins))}catch{}
  }
  mode.onclick=()=>{
    if(focused)focused=false;
    else pins.Left=pins.Right=!pins.Left&&!pins.Right;
    apply();
  };
  document.addEventListener('keydown',e=>{
    if(e.key!=='\\'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.isComposing||!host.idle()||preview||
       document.querySelector(':popover-open')||eventElement(e).closest('input,select,textarea,[contenteditable]'))return;
    e.preventDefault();focused=!focused;apply(false);
  });
  const check=()=>{for(const update of exposed)update()};
  function track(e){
    // Pointer capture may leave the event target on the wheel or thumbnail.
    const target=e.clientX==null?e.target:document.elementFromPoint(e.clientX,e.clientY);
    overCanvas=workspace.contains(target);
    check();
  }
  workspace.addEventListener('pointerenter',()=>{overCanvas=true;check()});
  workspace.addEventListener('pointerleave',()=>{overCanvas=false;check()});
  document.addEventListener('pointerdown',()=>{pressed=true;check()},true);
  for(const type of ['pointerup','pointercancel','dragend','drop'])document.addEventListener(type,e=>{
    pressed=false;if(exposed.size)track(e);
  });
  for(const type of ['focusin','focusout','toggle','close','wheelsettled'])document.addEventListener(type,check,true);
  window.addEventListener('blur',()=>{pressed=false;overCanvas=false;check()});
  apply(false);
}
