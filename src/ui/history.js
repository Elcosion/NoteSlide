'use strict';
const past=[],future=[];
let group='',lastEdit=0;
function snapshot(action){
  const {assets,...data}=project;
  const draft=Insert43.transient();
  if(draft){
    data.slides=project.slides.slice();
    data.slides[current]={...slide(),freeElements:slide().freeElements.filter(n=>n!==draft)};
  }
  const fieldIndex=editing&&!draft?[...pages[current].querySelectorAll('[contenteditable=true]')].indexOf(editing):-1;
  return {data:structuredClone(data),assets:{...assets},current,selectedId:draft?undefined:selected?.id,
    fieldIndex,pair:[...rangeAt],action};
}
function syncHistory(){
  if($('undo').disabled!==!past.length)$('undo').disabled=!past.length;
  if($('redo').disabled!==!future.length)$('redo').disabled=!future.length;
}
function commitHistory(command){
  const next=dispatchHistory({past,future},command);
  if(next.past!==past)past.splice(0,past.length,...next.past);
  future.splice(0,future.length,...next.future);
  return next.restore;
}
function record(key='',action=historyLabel(key)){
  const now=performance.now();
  const separate=!key||key!==group||now-lastEdit>700;
  commitHistory({type:'edit',entry:separate?snapshot(action):null});
  group=key;
  lastEdit=now;
  project.meta.updatedAt=new Date().toISOString();
  syncHistory();
  host.edited();
}
function sweep(){
  const cards=project.slides.flatMap(allCards);
  const live=new Set(cards.flatMap(c=>[c.imageAssetId,c.compareAssetId]));
  if(project.logo?.assetId)live.add(project.logo.assetId);
  if(project.identity?.secondaryAssetId)live.add(project.identity.secondaryAssetId);
  for(const id in project.assets) if(!live.has(id)) delete project.assets[id];
}
function step(redo=false){
  const from=redo?future:past;
  if(!from.length || preview) return;
  const state=commitHistory({type:redo?'redo':'undo',entry:snapshot(from.at(-1).action)});
  project={...state.data,assets:state.assets};
  current=state.current;
  group='';
  redraw(state.selectedId);
  host.edited();
  if(state.fieldIndex>=0){
    editing=pages[current].querySelectorAll('[contenteditable=true]')[state.fieldIndex];
    restore(state.pair);
  }
  historyToast((redo?'已重做：':'已撤销：')+(state.action||'修改内容'));
}
function mutate(fn,action){
  record('',action);
  const id=fn();
  sweep();
  redraw(id || selected?.id);
}
function duplicatePage(){
  mutate(()=>{
    const copy=structuredClone(slide());
    Bento.rekey(copy);
    project.slides.splice(++current,0,copy);
  },'复制页面');
}
function movePage(from,to){
  if(VariantUI.move(from,to))return;
  if(from===to || !project.slides[from] || !project.slides[to]) return;
  mutate(()=>{
    project.slides.splice(to,0,project.slides.splice(from,1)[0]);
    current=to;
  },'移动页面');
}
function bindCommands(){
  $('undo').onclick=()=>step();
  $('redo').onclick=()=>step(true);
  $('newPage').onclick=()=>PaperControls.recent();
  $('newPageMenu').onclick=()=>showLayouts(false);
  PaperControls.bind();
  $('layout').onclick=()=>showLayouts(true);
  $('copyPage').onclick=duplicatePage;
  $('removePage').onclick=deletePages;
  $('upPage').onclick=()=>movePage(current,current-1);
  $('downPage').onclick=()=>movePage(current,current+1);
  document.addEventListener('keydown',e=>{
    const key=e.key.toLowerCase(), mod=e.ctrlKey||e.metaKey;
    if(dragging){e.preventDefault();return}
    if(mod && key==='p'){e.preventDefault();if(!e.isComposing) return printSlides(pdfIncludesBackup())}
    if(document.querySelector('dialog[open]') || e.isComposing || cropping) return;
    if(preview && key==='escape') return togglePreview();
    if(!preview && mod && (key==='z'||key==='y')){
      e.preventDefault();
      return step(e.shiftKey||key==='y');
    }
    if(key==='escape'&&editing){e.preventDefault();const card=owner||(Free.node(selected)?selected:null);editing.blur();clearEditing();select(card);return}
    if(key==='=' && e.altKey && editing){e.preventDefault();return openMath()}
    if(eventElement(e).isContentEditable || /INPUT|SELECT|TEXTAREA/.test(eventElement(e).tagName)) return;
    if(!preview && canvasKeys(e,key,mod))return;
    if(key==='arrowleft') goRelative(-1);
    if(key==='arrowright') goRelative(1);
  });
}
