'use strict';
let picked=[],owner=null,pageSet=[],pageAnchor=0;
const parentOf=n=>slide().elements.find(c=>c.blocks?.includes(n)||c.accent===n);
const isLocked=n=>!!(n?.locked||Free.node(n)?.locked||parentOf(n)?.locked);
function render(page,s,index,doc=project){
  const gaps=drawSlide(page,s,index,doc,{field,tableBlock,slot});
  const palette=doc.theme.palette;
  const a=pageAccent(s);
  if(Bento.accentShown(s,a,doc.theme)){
    const stripe=box(page,'stripe thankLine',s.sectionAccent?[80,232,48,5]:[462,162,36,4.5]);
    stripe.style.background=surfaceAccent(doc.theme,a.customColor||palette[a.slot]);
  }
  Free.render(page,s);
  drawProgress(page,s,doc);
  if(plain(s.citation).trim()){
    const el=field(page,s,'citation','本页文献来源',[39.5,480,881,14],9.5,weak,false,'left','citation');
    el.onblur=()=>{if(page.doc===project&&!plain(s.citation).trim()&&s===slide())queueMicrotask(()=>{if(s===slide()&&el.isConnected)paint(current)})};
  }
  renderFooter(page,s,index);
  renderLogo(page,s,doc);
  if(doc===project){
    drawPills(page,gaps);captionControls(s);
    for(const c of s.elements)if(c.type==='card'&&c.aiLock?.locked&&nodeEl(c))lockBadge(nodeEl(c));
  }
}
function clearPageSet(){
  for(const i of pageSet){
    const row=thumbs[i]?.closest('.thumb');
    if(row){row.classList.remove('multi');delete row.dataset.order}
  }
  pageSet=[];
}
function pickPage(e,i){
  if(!pageSet.length)pageAnchor=current;
  const prev=pageSet.length?pageSet:[current];
  const next=e.shiftKey?project.slides.map((_,k)=>k).filter(k=>k>=Math.min(pageAnchor,i)&&k<=Math.max(pageAnchor,i)):
    e.ctrlKey||e.metaKey?(prev.includes(i)&&prev.length>1?prev.filter(j=>j!==i):[...new Set([...prev,i])]):[i];
  if(!e.shiftKey)pageAnchor=i;
  go(next.includes(i)?i:next.at(-1));
  ThumbSet.mark(next);
}
function deletePages(){
  if(project.slides.length===1)return message('至少保留一页。');
  const ids=new Set(pageSet.length?pageSet:[current]);
  if(ids.size===project.slides.length)ids.delete(0);
  mutate(()=>{
    project.slides=project.slides.filter((_,i)=>!ids.has(i));
    current=Math.min(Math.min(...ids),project.slides.length-1);
  },'删除页面');
  thumbs[current].closest('.thumb').focus({preventScroll:true});
}
function select(n){choose(n?[n]:[],n?parentOf(n):null)}
function choose(nodes,parent=null){
  clearPageSet();
  if(editing && !nodes.includes(byCard(editing)))clearEditing();
  if(selected!==nodes[0])group='';
  for(const old of picked)nodeEl(old)?.classList.remove('focusImage','selected','blockSelected');
  nodeEl(owner)?.classList.remove('selected');
  picked=nodes;owner=nodes.length?parent:null;selected=nodes.length===1?nodes[0]:null;
  if(['image','free-image'].includes(selected?.type)&&!isLocked(selected))nodeEl(selected)?.classList.add('focusImage');
  for(const el of pages[current].querySelectorAll('.selected,.blockSelected'))el.classList.remove('selected','blockSelected');
  if(owner)nodeEl(owner)?.classList.add('selected');
  for(const item of picked)nodeEl(item)?.classList.add(owner?'blockSelected':'selected');
  syncMedia();syncColor();syncArrange();showQuick();Free.show();syncInspectorMode();ContextBar.sync();
}
function showQuick(){
  multiActions();
  const c=owner||(selected?.type==='card'?selected:null),bar=$('quick');
  bar.hidden=!c||c.locked||preview||!!cropping;
  if(bar.hidden)return;
  const rect=c.rect,scale=$('stage').clientWidth/960;
  const w=bar.offsetWidth,h=bar.offsetHeight;
  const top=rect.y*scale-h-9;
  bar.style.left=clamp((rect.x+rect.w/2)*scale-w/2,0,$('stage').clientWidth-w)+'px';
  // Use the workspace margin when possible, keeping the subtitle readable.
  const space=($('viewport').clientHeight-$('stage').clientHeight)/2;
  bar.style.top=(rect.y<150&&space>=h+14?-h-8:Math.max(0,top))+'px';
}
function removePicked(whole=false){
  if(Free.multi())return Free.arrange('delete');
  if(Free.node(selected))return Free.action('delete');
  if(picked.length>1){
    record('','删除便签');
    for(const c of cardTargets())Bento.remove(slide(),c);
    sweep();select(null);paint(current);return;
  }
  const c=owner||selected;
  if(c?.type!=='card')return;
  record('',owner&&!whole?'删除内容块':'删除便签');
  if(owner&&!whole)Bento.removeBlock(c,selected);
  else Bento.remove(slide(),c);
  sweep();select(null);paint(current);
  if(nodeEl(c))select(c);
}
function enterText(n,all=false){
  if(!n||isLocked(n))return;
  const el=nodeEl(n);
  el.focus({preventScroll:true});
  const end=units(n.doc).length;
  restore([all?0:end,end]);
}
function canvasKeys(e,key,mod){
  const del=key==='backspace'||key==='delete';
  if(del&&e.repeat){e.preventDefault();return true}
  if(eventElement(e).closest?.('#pages')){
    if(del){e.preventDefault();const i=thumbs.findIndex(t=>t.closest('.thumb')===eventElement(e).closest('.thumb'));if(i>=0&&i!==current)go(i);deletePages()}
    if(key==='escape')clearPageSet();
    if(['arrowup','arrowdown','arrowleft','arrowright'].includes(key)){
      e.preventDefault();const i=clamp(current+(['arrowup','arrowleft'].includes(key)?-1:1),0,pages.length-1);
      pickPage(e,i);
    }
    return true;
  }
  if(key==='escape'){select(owner);return true}
  if(!picked.length)return false;
  if(del){e.preventDefault();removePicked();return true}
  if(mod&&key==='d'){e.preventDefault();if(Free.node(selected))Free.action('copy');else addBlock('copy');return true}
  if(key==='enter'&&(selected?.type==='free-text'||owner&&selected?.type==='text'))enterText(selected,true);
  if(key==='enter'&&['image','free-image'].includes(selected?.type)&&!isLocked(selected))chooseFile(selected);
}
function cardTargets(){return (owner?[owner]:picked).filter(n=>n.type==='card')}
function stripeTarget(){return pageAccent(slide())||cardTargets()[0]?.accent}
function syncArrange(){
  const a=stripeTarget();
  $('arrange').hidden=!a;
  syncBlockPanel();
  syncTint();
  if(!a)return;
  $('which').textContent=slide().sectionAccent?'章节装饰':slide().thankAccent?'致谢页装饰':'便签';
  $('stripeOn').checked=a.visible;
  $('themeSlot').update(a.slot);
}
function bindCanvas(){
  Free.bind();
  bindPresets();
  $('stash').onclick=()=>mutate(()=>{Bento.recover(slide())});
  ThemeSlotDots($('themeSlot'),slot=>{
    if(!targets().some(a=>a.customColor||a.slot!==slot))return;
    record('','调整彩线');
    for(const a of targets()){a.slot=slot;delete a.customColor}
    paint(current);
  });
  const deck=$('deck');
  deck.onpointerdown=e=>{
    if(preview||cropping||e.button!==0||eventElement(e).closest('button,.pageLogo,.pill,.bannerGrip,.annotating,.tableActions,.tableGrip'))return;
    if((e.ctrlKey||e.metaKey)&&Free.extend(e))return;
    const hit=eventElement(e).closest('.card')?.nodeModel;
    if(hit&&(e.ctrlKey||e.metaKey)){
      e.preventDefault();
      const list=cardTargets();
      $('stage').focus({preventScroll:true});clearEditing();
      choose(list.includes(hit)?list.filter(c=>c!==hit):[...list,hit]);
      return;
    }
    const grip=eventElement(e).closest('.blockGrip');
    if(!grip&&eventElement(e).closest('.field[contenteditable]:not([contenteditable=false])')){
      if(eventElement(e).closest('.meeting'))select(null);
      return;
    }
    const card=eventElement(e).closest('.card')?.nodeModel;
    const floating=eventElement(e).closest('.freeElement');
    const n=floating&&byCard(floating)||grip?.block||eventElement(e).closest('.slot')?.nodeModel||card;
    e.preventDefault();
    $('stage').focus({preventScroll:true});clearEditing();
    select(n);
    if(n?.type==='free-image'&&!isLocked(n)&&n.imageAssetId&&!floating?.classList.contains('enlarged')){
      Free.drag(e,n,'move');
      floating?.setPointerCapture(e.pointerId);
    }
    if(card&&(grip||n===card))beginDock(e,card,grip?.block);
  };
  deck.ondblclick=e=>{
    if(preview||cropping||eventElement(e).closest('button,.math,.pageLogo,.pill,.bannerGrip,.annotating,.tableActions,.tableGrip'))return;
    const n=byCard(e.target);
    if(['image','free-image'].includes(n?.type)&&!isLocked(n)){select(n);n.imageAssetId?startCrop(n):chooseFile(n)}
  };
}
