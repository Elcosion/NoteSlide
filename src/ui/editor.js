'use strict';
let timer,scrollTimer;
function message(text,duration=5000) {
  clearTimeout(timer);
  $('status').textContent = text;
  if(!text)return;
  timer = setTimeout(() => $('status').textContent = '',duration);
}

function fit() {
  const view = $('viewport');
  const scale = Math.min(view.clientWidth / 1280, view.clientHeight / 720)*(preview?1:canvasView.zoom);
  $('stage').style.width = 1280*scale+'px';
  $('stage').style.height = 720*scale+'px';
  $('deck').style.transform = 'scale('+scale+')';
  canvasView.position();
  if(thumbs.length){const size=(thumbs.find(t=>!t.closest('.thumb').hidden)?.parentElement.clientWidth||thumbs[0].parentElement.clientWidth)/1280;
    $('stage').style.setProperty('--inverse',String(1/Math.max(scale,.01)));
    if(picked.length)showQuick()
    const transform='scale('+size+')';
    for(const t of thumbs) if(t.style.transform!==transform)t.style.transform=transform;}
}


function syncMeta(){
  $('name').textContent=project.meta.title||'无标题演示';
  host.title();
}
function check(page) {
  const warnings = new Map();
  function warn(el,reason) {
    const group = el.closest('.dataTable,.card,.freeElement') || page;
    if (!warnings.has(group)) warnings.set(group,[]);
    warnings.get(group).push(reason);
  }
  for (const el of page.querySelectorAll('.field')) {
    const over = !el.classList.contains('blank') &&
      (el.scrollHeight > el.clientHeight+1 || el.scrollWidth > el.clientWidth+1);
    el.classList.toggle('overflow',over);
    if(el.binding && !el.closest('.tableGrid.compact') && el.dataset.key!=='citation' && !el.classList.contains('blank') && parseFloat(el.style.fontSize)<11) warn(el,'字号低于 11 pt，投影时可能不易看清。');
    if (over) warn(el,el.matches('.cell')?'单元格内容过紧':el.getAttribute('aria-label')+'超出安全区，请精简文字。');
  }
  for(const el of page.querySelectorAll('.dataTable')){
    if(el.firstElementChild.offsetHeight>el.clientHeight+1)warn(el,'行高超出表格范围');
  }
  for(const el of page.querySelectorAll('[data-node]')){
    const {x,y,w,h}=byCard(el).rect;
    const origin=el.parentElement.nodeModel?.rect;
    const a=x+(origin?.x||0),b=y+(origin?.y||0);
    const out=a<-.05||b<-.05||a+w>960.05||b+h>540.05;
    el.classList.toggle('outside',out);
    if(out)warn(el,'元素超出画布，请移回页面或调整大小。');
  }
  for (const area of page.querySelectorAll('.slot')) {
    const c=byCard(area), asset=project.assets[c.imageAssetId];
    if(!asset){if(c.imageAssetId) warn(area,'图片文件缺失，请重新置入。');continue;}
    const {width,height}=cropBox(asset,c.imageCrop);
    const [,,w,h] = area.dataset.box.split(',').map(Number);
    const short = Math.min(width,height)*Math.min(w/width,h/height)*(c.imageTransform?.zoom||1);
    area.dataset.short = short.toFixed(2);
    if (short < 56) warn(area,'当前图幅偏窄/偏矮，建议换用更大图幅版式。');
  }
  for (const el of page.querySelectorAll('.card')) {
    if (el.querySelector(':scope > .stripe') && tooLight(colorOf(byCard(el).accent))) warn(el,'这个颜色在白底上偏浅，投影时可能不易看清。');
  }
  page.querySelectorAll('.badge').forEach(el=>el.remove());
  for (const [group,reasons] of warnings) {
    const btn = element(group,'button','badge','!');
    if(page!==pages[current])btn.tabIndex=-1;
    btn.title = TableLayout.summary(reasons);
    btn.setAttribute('aria-label',btn.title);
    btn.onclick = ()=>message(btn.title);
  }
  page.checked=warnings;
  if(page===pages[current]) updateIssues(page,warnings);
}
function updateIssues(page,warnings){
    $('issues').hidden = !warnings.size;
    $('issues').replaceChildren();
    for (const [group,reasons] of warnings) {
      const card=group.closest('.card'),table=group.matches('.dataTable');
      const n=[...page.querySelectorAll('.card')].indexOf(card);
      const label=n<0?group===page?'页面':'自由层':card.matches('.conclusion')?'结论条':'便签 '+(n+1);
      const line=element($('issues'),'div','issue');
      const text=label+(table?' · 表格':'')+'：'+TableLayout.summary(reasons);
      const detail=button(line,'',text,text,()=>{
        const open=detail.getAttribute('aria-expanded')!=='true';
        detail.setAttribute('aria-expanded',String(open));
        detail.textContent=open?text+' '+[...group.querySelectorAll('.field.overflow')].map(el=>el.getAttribute('aria-label')).join('、'):text;
      });
      if(table||group.querySelector('.field.overflow')||group.matches('.field.overflow')){
        button(line,'','恢复自动布局','一键自适应',()=>{
          if(table)return mutate(()=>{TableLayout.fit(group.nodeModel,true)},'表格自适应');
          mutate(()=>{
            const unlock=node=>{
              if(node?.type!=='split')return;
              node.autoLayout=true;
              node.children.forEach(unlock);
            };
            unlock(card?.nodeModel.contentTree);
            const fields=group.matches('.field')?[group]:group.querySelectorAll('.field.overflow');
            for(const el of fields)if(el.binding)docOf(el).autoFontSize=true;
          },'文字自适应');
        });
      }
    }
}


// Opacity and pointer exclusion keep inactive sheets measurable for the PDF preflight.
// Exclude their editable descendants from keyboard and accessibility navigation.
function pageFocus(page,active){
  if(page.inert===active)page.inert=!active;
}
function go(index,selectedId){
  document.getElementById('restoreFlow')?.remove();
  if($('smartMenu')?.matches(':popover-open'))$('smartMenu').hidePopover();
  if(!pages[index]) return;
  const order=project.activeVariantId?VariantOrder.indices(project):null;
  const position=order?order.indexOf(index):index;
  if(position<0)return message('该页不在当前版本中，请切回完整主稿查看。');
  endAnnotations();
  if(cropping) finishCrop(true);
  materialize(pages[index]);
  activeElement().blur();
  clearEditing();
  group='';
  const last=current;
  current=index;
  if(last!==index)host.navigated?.();
  if($('deck').inert!==preview)$('deck').inert=preview;
  message('');
  for(const i of new Set([last,index])){
    const p=pages[i];
    if(!p) continue;
    p.classList.toggle('active',i===index);
    pageFocus(p,i===index);
    thumbs[i].closest('.thumb').setAttribute('aria-current',i===index);
  }
  const label=layouts[slide().sourceTemplate]||'满铺页';
  if($('layout').textContent!==label)iconText($('layout'),'down',label);
  const switching=last!==index&&pages[last]?.isConnected&&!selectedId&&!picked.length;
  if(switching){
    syncNotes();
    pendingInspector=true;
    if(pageAccent(slide())||pageAccent(project.slides[last]))pendingAccent=true;
  }else{
    pendingInspector=pendingAccent=false;
    workspaceSync();
  }
  if(last===index||!pages[last]?.isConnected||project.logo?.enabled||$('logoPanel').querySelector('details')?.open)syncLogo();
  else $('hideLogo').checked=!!slide().hideLogo;
  if($('addCard').disabled!==fixedPage(slide()))$('addCard').disabled=fixedPage(slide());
  const count=order?.length??pages.length;
  PageControls.count(index);
  if($('prev').disabled!==!position)$('prev').disabled=$('upPage').disabled=!position;
  const atEnd=position===count-1;
  if($('next').disabled!==atEnd)$('next').disabled=$('downPage').disabled=atEnd;
  if($('removePage').disabled!==(count===1))$('removePage').disabled=count===1;
  if($('stash').hidden!==!slide().stash?.length)$('stash').hidden=!slide().stash?.length;
  clearPageSet();
  const found=selectedId&&allCards(slide()).find(n=>n.id===selectedId);
  if(found&&nodeEl(found))select(found);
  else if(!switching)choose([]);
  if(!$('issues').hidden)$('issues').hidden=true;
  const shown=pages[index];
  clearTimeout(scrollTimer);
  scrollTimer=setTimeout(()=>{
    if(current!==index||shown!==pages[index]) return;
    flushInspector();
    if(!preview){
      const b=thumbs[index].closest('.thumb'),list=$('pages');
      const rect=b.getBoundingClientRect(),bounds=list.getBoundingClientRect();
      if(rect.top<bounds.top||rect.bottom>bounds.bottom) b.scrollIntoView({block:'nearest'});
    }
    if(!shown.checked) check(shown);
    else updateIssues(shown,shown.checked);
  },45);
  syncHistory();
}
function paint(i){
  if(i===current)document.getElementById('restoreFlow')?.remove();
  if(i===current)$('smartMenu')?.hidePopover();
  if(current===i)endAnnotations();
  pages[i].deferred=false;
  if(editing && pages[i].contains(editing)) clearEditing();
  render(pages[i],project.slides[i],i);
  if(Bento.tookDetach(project.slides[i])&&i===current)queueMicrotask(()=>message('便签结构已变化，已自动取消该卡同步'));
  if(current!==i)pageFocus(pages[i],false);
  if(current===i) choose(picked.filter(n=>nodeEl(n)),owner&&nodeEl(owner)?owner:null);
  if(current===i)updateLayoutPanel();
  changed(pages[i]);
}
function materialize(page){
  if(!page?.deferred) return;
  const i=+page.dataset.index;
  page.deferred=false;
  render(page,project.slides[i],i);
  if(i!==current)pageFocus(page,false);
  changed(page,0);
  if(i!==current)requestIdleCallback(async()=>{
    if(!page.isConnected)return;
    // Bound speculative image work for long decks. All sheets remain measurable for print.
    const images=Math.abs(i-current)<16?Array.from(page.querySelectorAll('img'),el=>el.decode()):[];
    await Promise.allSettled([document.fonts.ready,...images]);
    if(!page.isConnected)return;
    if(!page.checked)check(page);
  });
}
function completeDeck(){pages.forEach(materialize)}
function redraw(selectedId){
  FigureLinks.schedule();
  closeEfficiency();
  Typography.sync(project);
  clearEditing();
  for(const p of pages) clearTimeout(p.thumbTimer);
  pages.length=thumbs.length=0;
  $('deck').replaceChildren();
  $('pages').replaceChildren();
  const order=VariantUI.normalize();
  project.slides.forEach((s,i)=>{
    const page=element($('deck'),'article','sheet');
    pages.push(page);
    page.dataset.index=i;
    page.inert=i!==current;
    page.deferred=true;
    const b=element($('pages'),'div','thumb');
    b.setAttribute('role','button');b.tabIndex=0;
    b.onkeydown=e=>{if(e.target===b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();b.click()}};
    b.className='thumb';
    ThumbSet.drag(b,i);
    caption(b,s,i);
    b.onclick=e=>{if(!eventElement(e).closest('button'))pickPage(e,i)};
    const mini=element(b,'div','mini');
    mini.inert=true;
    mini.setAttribute('aria-hidden','true');
    thumbs.push(element(mini,'div','sheet'));
  });
  VariantUI.sync(order);
  PageControls.backups(order);
  const queue=pages.slice(),first=pages[0];
  function idle(deadline){
    if(first!==pages[0]) return;
    do{materialize(queue.shift())}while(queue.length&&deadline.timeRemaining()>6);
    if(queue.length) requestIdleCallback(idle,{timeout:150});
  }
  requestIdleCallback(idle,{timeout:120});
  updatePDFSwitch();
  syncMeta();
  go(current,selectedId);
  fit();
}
function init(){
  Reveal.bind();
  bindCommands();
  bindTools();
  bindMath();
  bindColors();
  bindSurfaces();
  bindMedia();
  bindCanvas();
  bindWorkspace();
  VariantUI.bind();
  bindTransfer();
  bindCrop();
  $('prev').onclick=()=>goRelative(-1);
  $('next').onclick=()=>goRelative(1);
  $('preview').onclick=togglePreview;
  if(!host.desktop) redraw();
  const observer=new ResizeObserver(fit);
  observer.observe($('viewport'));
  observer.observe($('pages'));
  document.fonts.addEventListener('loadingdone',()=>{
    pages.forEach(p=>p.checked=null);
    if(pages[current]) check(pages[current]);
  });
}
project=tutorialProject(); current=0;
bindSuite();bindTables();bindAnnotations();
init();
bindPresent();bindPNG();bindPaletteCommands();bindOverview();bindEfficiency();bindRibbon();
bindInteractions();
host.start();
