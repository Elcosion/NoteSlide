'use strict';
const pageAccent=s=>s?.sectionAccent||s?.thankAccent;
const fixedPage=s=>!!(coverPage(s)||pageAccent(s));
const progressDefaults=()=>({enabled:false,position:'bottom',slot:0,hideOnCoverAndThanks:true});
function drawProgress(page,s,doc){
  page.querySelector('.slideProgress')?.remove();
  const org=page.querySelector('.orgBar');
  if(org)org.style.bottom='';
  const cfg=doc.progressBar;
  if(!cfg?.enabled||page.deferred)return;
  const show=n=>!n.isBackup&&(!cfg.hideOnCoverAndThanks||!(coverPage(n)||n.thankAccent));
  if(!show(s))return;
  // Preserve the M4 cover/thanks convention on existing decks. With backups
  // use the same main-slide index and count as the footer and slideshow.
  const visible=VariantOrder.slides(doc);
  const counted=visible.some(n=>n.isBackup)?visible.filter(n=>!n.isBackup):visible.filter(show);
  if(org&&cfg.position==='bottom')org.style.bottom='2.5pt';
  const bar=box(page,'slideProgress',[0,cfg.position==='bottom'?537.5:0,960,2.5]);
  const fill=element(bar,'div');
  fill.style.width=100*(counted.indexOf(s)+1)/counted.length+'%';
  fill.style.background=surfaceAccent(doc.theme,cfg.customColor||doc.theme.palette[cfg.slot]);
}
function updateLayoutPanel(){
  const density=project.theme.forceDensity&&project.theme.density;
  $('pageDensity').value=density||slide().density||'inherit';
  $('globalDensity').value=density||'local';
  $('pptxStrategy').hidden=!importSource();
  syncPowerPointChoice();
  $('importMode').value=slide().pptxMode||'';
  syncSurfaces();
  const s=slide(),fixed=fixedPage(s);
  $('revealEnabled').checked=Reveal.enabled(s);
  $('inheritReveal').hidden=fixed||project.defaultRevealEnabled||s.revealEnabled==null;
  $('defaultRevealEnabled').checked=!!project.defaultRevealEnabled;
  const hidden=!!project.theme.hideAllAccents,f=project.footer;
  const footerOff=(!f.showFooterText&&!f.showPageNumber)||(coverPage(s)&&f.hideOnCover);
  $('hideAccents').checked=hidden||!!s.hideAccents;
  $('hideFooter').checked=footerOff||!!s.hideFooter;
  followDeck($('hideFooter'),footerOff);
  followDeck($('pageDensity'),!!density);
  followDeck($('hideAccents'),hidden);
  followDeck($('revealEnabled'),!fixed&&!!project.defaultRevealEnabled,fixed);
  $('hideAllAccents').checked=!!project.theme.hideAllAccents;
  if($('layoutOptions').hidden!==fixed)$('layoutOptions').hidden=fixed;
  if(!fixed){
    const cfg=Bento.header(s);
    for(const key of ['title','subtitle','footer'])(/** @type {HTMLInputElement} */($(key+'Visible'))).checked=cfg[key];
    const menu=$('headerPlacement');
    if(menu.value!==cfg.placement)menu.value=cfg.placement;
    if(menu.disabled===cfg.canLeft||!menu.title){
      menu.disabled=!cfg.canLeft;
      menu.title=cfg.canLeft?'页眉排布':'需要并排便签和可见的页标题或副标题';
    }
  }
  const cfg=project.progressBar||progressDefaults();
  const panel=$('progressSettings');
  const signature=JSON.stringify([cfg,project.theme.palette[cfg.slot]]);
  if(panel.signature===signature)return;
  panel.signature=signature;
  $('progressEnabled').checked=cfg.enabled;
  $('progressHide').checked=cfg.hideOnCoverAndThanks;
  $('progressPosition').value=cfg.position;
  $('progressSlot').update(cfg.customColor?-1:cfg.slot);
  $('progressColor').classList.toggle('chosen',!!cfg.customColor);
  $('progressColor').value=cfg.customColor||project.theme.palette[cfg.slot];
}
function changeHeader(key,value){
  if(fixedPage(slide())||!Bento.setHeader(structuredClone(slide()),key,value)){
    message('请检查便签空间，左置页眉需要并排便签及可见的标题。');
    return updateLayoutPanel();
  }
  record('','调整页面布局');select(null);
  Bento.setHeader(slide(),key,value);paint(current);
}
function multiActions(){
  const list=cardTargets(),many=list.length>1,can=Bento.canSync(list),linked=list.some(c=>c.syncGroupId);
  const bar=$('multi');
  bar.hidden=!many||preview||!!cropping;
  $('syncActions').hidden=!many&&!linked;
  if(!many&&!linked)return;
  requireValue(bar.firstElementChild).textContent='已选 '+list.length+' 张';
  for(const id of ['syncCards','syncQuick']){
    (/** @type {HTMLButtonElement} */($(id))).disabled=!can;
    $(id).title=can?'按首张便签的比例对齐':'仅结构完全一致的便签可设为同步';
  }
  for(const id of ['unsyncCards','unsyncQuick'])(/** @type {HTMLButtonElement} */($(id))).disabled=!linked;
}
function groupAction(sync){
  const list=cardTargets();
  if(sync?!Bento.canSync(list):!list.some(c=>c.syncGroupId))return message(sync?'仅结构完全一致的便签可设为同步':'所选便签没有同步组。');
  record('',sync?'同步便签':'取消同步');
  if(sync)Bento.sync(slide(),list);
  else Bento.unsync(slide(),list);
  paint(current);choose(list);
  message(sync?'已同步选中便签的内部比例。':'已取消同步。');
}
function bindSuite(){
  for(const name of ['title','subtitle','footer'])$(name+'Visible').onchange=e=>changeHeader(name,eventChecked(e));
  $('headerPlacement').onchange=e=>changeHeader('placement',eventInput(e).value);
  $('deleteMany').onclick=()=>removePicked();
  for(const where of ['Cards','Quick']){
    $('sync'+where).onclick=()=>groupAction(true);
    $('unsync'+where).onclick=()=>groupAction(false);
  }
  function setProgress(key,value){
    record('','设置进度条');
    const cfg=project.progressBar??=progressDefaults();
    if(key==='slot')delete cfg.customColor;
    cfg[key]=value;
    updateLayoutPanel();
    pages.forEach((p,i)=>{drawProgress(p,project.slides[i],project);changed(p)});
  }
  ThemeSlotDots($('progressSlot'),i=>setProgress('slot',i));
  for(const [id,k] of Object.entries({progressEnabled:'enabled',progressPosition:'position',progressHide:'hideOnCoverAndThanks',progressColor:'customColor'})){
    $(id).onchange=e=>setProgress(k,eventInput(e).type==='checkbox'?eventChecked(e):eventInput(e).value);
  }
}
