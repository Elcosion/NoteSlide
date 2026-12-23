
'use strict';
let dragging=false;
const slideRevision=new WeakMap(), miniCache=new WeakMap();
function slideTitle(s){
  for(const role of ['cover-title','page-title','thanks-title','section-title']){
    const text=plain(s.elements.find(n=>n.role===role)?.doc).trim();
    if(text)return text;
  }
  return allCards({elements:s.elements}).map(n=>plain(n.doc).trim()).find(Boolean)||layouts[s.sourceTemplate]||'未命名页面';
}
function caption(parent,s,index,doc=project){
  const head=element(parent,'div','thumbHead');
  element(head,'b','',String(index+1).padStart(2,'0'));
  element(head,'strong','',slideTitle(s));
  if(s.aiLock?.locked)lockBadge(head);
  parent.title=slideTitle(s);
  if(parent.classList.contains('thumb')){
    const tools=element(head,'div','thumbTools');
    for(const [label,text,id] of [['上移','upArrow','upPage'],['下移','downArrow','downPage'],['创建副本','plus','copyPage'],['删除','close','removePage'],['复制整页','copy','transferPage']]){
      const action=button(tools,'',label,text,e=>{
        e.stopPropagation();
        if(index!==current) go(index);
        $(id).click();
      });
      iconText(action,text);action.tabIndex=-1;
    }
  }
  numberThumb(parent,s,index,doc);
  return head;
}
function miniImage(asset){
  if(!miniCache.has(asset)){
    miniCache.set(asset,(async()=>{
      const img=new Image();
      img.src=asset.src;
      await img.decode();
      const scale=Math.min(1,360/img.naturalWidth,220/img.naturalHeight);
      if(scale===1) return img.src;
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(img.naturalWidth*scale));
      c.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=requireValue(c.getContext('2d'));
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0,c.width,c.height);
      return c.toDataURL();
    })().catch(()=>asset.src));
  }
  return miniCache.get(asset);
}
function refreshThumb(page){
  const i=+page.dataset.index,mini=thumbs[i],s=project.slides[i];
  if(!mini||page!==pages[i]||(dragging&&page===pages[current])) return;
  const ver=slideRevision.get(s);
  if(!ver||mini.revision===ver) return;
  mini.revision=ver;
  Typography.sheet(mini,project);
  sheetSurface(mini,s,project);
  const clone=page.cloneNode(true);
  clone.querySelectorAll('.editOnly,.badge,.cropLayer').forEach(el=>el.remove());
  clone.querySelectorAll('[contenteditable]').forEach(el=>el.removeAttribute('contenteditable'));
  clone.querySelectorAll('.selected,.overflow').forEach(el=>el.classList.remove('selected','overflow'));
  for(const img of clone.querySelectorAll('img')){
    const c=allCards(s).find(c=>c.id===img.closest('[data-node]')?.dataset.node),a=project.assets[img.dataset.compare||img.dataset.logo||c?.imageAssetId];
    img.removeAttribute('src');
    img.loading='lazy';
    if(a) miniImage(a).then(url=>{if(img.isConnected) img.src=url});
  }
  mini.replaceChildren(...clone.children);
}
function changed(page,delay=300){
  const s=project.slides[page.dataset.index],mini=thumbs[page.dataset.index];
  if(!s||!mini||page.deferred) return;
  page.checked=null;
  AutoFit.changed(page,delay);
  slideRevision.set(s,(slideRevision.get(s)||0)+1);
  const b=mini.closest('.thumb'),title=slideTitle(s);
  if(b.title!==title){b.title=title;b.querySelector('strong').textContent=title}
  clearTimeout(page.thumbTimer);
  if(dragging&&page===pages[current]) return;
  if(!delay) refreshThumb(page);
  else page.thumbTimer=setTimeout(()=>refreshThumb(page),delay);
  if(page===pages[current]){
    cancelAnimationFrame(page.checkFrame);
    page.checkFrame=requestAnimationFrame(()=>{if(page===pages[current])check(page)});
  }
}
function renderFooter(page,s,i){
  if(page.deferred) return;
  page.querySelectorAll('.meeting,.number').forEach(n=>n.remove());
  const f=(page.doc||project).footer;
  if(s.hideFooter||(coverPage(s)&&f.hideOnCover)) return;
  function part(cls,rect,text){
    const el=box(page,'field '+cls,rect);
    el.textContent=text;
    Object.assign(el.style,{fontSize:'9.5pt',color:'var(--ns-muted)',textAlign:cls==='meeting'?(f.align||'left'):'right'});
    return el;
  }
  const numbered=f.showPageNumber&&!s.isBackup;
  if(f.showFooterText){
    const rect=f.align==='center'?[140,507,680,18]:f.align==='right'?[130,507,numbered?710:790,18]:[39.5,507,790,18];
    const el=part('meeting',rect,f.text);
    el.setAttribute('aria-label','全稿页脚');
    el.contentEditable='plaintext-only';
    el.spellcheck=false;
    el.onfocus=clearEditing;
    el.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();el.blur()}};
    el.oninput=()=>{
      record('footer');
      editFooterText(el.innerText.replace(/\n/g,' '),el);
      message('已同步更新全稿页脚');
    };
    el.onblur=()=>{el.textContent=f.text;group=''};
  }
  if(numbered){
    const doc=page.doc||project,total=VariantOrder.slides(doc).filter(n=>!n.isBackup).length;
    part('number',[860,507,60,18],pageLabel(i,doc)+(f.pageNumberFormat==='number-total'?' / '+total:'')).setAttribute('aria-label','页码');
  }
}
function editFooterText(text,origin){
  project.footer.text=text;
  if($('footerText')!==origin) $('footerText').value=text;
  for(const p of pages){
    const f=p.querySelector('.meeting');
    if(!f) continue;
    if(f!==origin) f.textContent=text;
    changed(p);
  }
}
function syncNotes(){
  if($('notes').value!==(slide().notes||''))$('notes').value=slide().notes||'';
  $('notesToggle').classList.toggle('filled',!!slide().notes);
}
// During fast navigation only the final page needs a full inspector update.
// Flush before interaction as well, so even a rapid click edits the visible page.
let pendingInspector=false, pendingAccent=false;
function flushInspector(){
  if(!pendingInspector)return;
  pendingInspector=false;
  syncInspector();
  if(pendingAccent&&!picked.length){syncColor();syncArrange()}
  pendingAccent=false;
}
function workspaceSync(){
  syncNotes();
  syncInspector();
}
function syncInspector(){
  const f=project.footer;
  if($('footerText').value!==f.text)$('footerText').value=f.text;
  if($('pageNumberFormat').value!==f.pageNumberFormat)$('pageNumberFormat').value=f.pageNumberFormat;
  for(const key of ['showFooterText','showPageNumber','hideOnCover']) (/** @type {HTMLInputElement} */($(key))).checked=f[key];
  $('hideFooter').checked=!!slide().hideFooter;
  $('backup').checked=!!slide().isBackup;
  syncFooterAlign();
  updateLayoutPanel();
}
function syncFooterAlign(){
  const value=project.footer.align||'left',bar=$('footerAlign');
  if(bar.dataset.align===value)return;
  bar.dataset.align=value;
  for(const b of bar.children)b.setAttribute('aria-pressed',String(b.getAttribute('data-position')===value));
}
function bindInspectorSize(){
  const grip=$('inspectorGrip'),rail=requireValue(grip.parentElement),key='noteslide.inspectorWidth';
  function apply(width,save=false){
    const w=clamp(Math.round(width),220,400);
    document.documentElement.style.setProperty('--inspector',w+'px');
    if(save)try{localStorage.setItem(key,String(w))}catch{}
  }
  try{const width=Number(localStorage.getItem(key));if(width)apply(width)}catch{}
  grip.ondblclick=()=>apply(292,true);
  grip.onpointerdown=e=>{
    if(e.button!==0)return;
    const x=e.clientX,start=rail.offsetWidth;
    grip.setPointerCapture(e.pointerId);
    rail.classList.add('resizing');
    grip.onpointermove=ev=>apply(start+x-ev.clientX);
    grip.onlostpointercapture=()=>{
      grip.onpointermove=null;
      apply(rail.offsetWidth,true);
      rail.classList.remove('resizing');
    };
  };
}
function bindWorkspace(){
  bindInspectorSize();
  $('pageDensity').onchange=()=>mutate(()=>{slide().density=$('pageDensity').value},'调整本页密度');
  $('globalDensity').onchange=()=>mutate(()=>{const d=$('globalDensity').value;if(d==='local'){delete project.theme.forceDensity;delete project.theme.density}else{project.theme.density=d;project.theme.forceDensity=true}},'调整全稿密度');
  const panel=requireValue(document.querySelector('aside'));
  for(const event of ['pointerover','pointerdown','focusin','click','wheel'])
    panel.addEventListener(event,flushInspector,true);
  $('footerAlign').onclick=e=>{
    const value=eventElement(e).dataset.position;
    if(!value||value===(project.footer.align||'left'))return;
    record('','调整页脚位置');project.footer.align=value;syncFooterAlign();
    pages.forEach((p,i)=>{renderFooter(p,project.slides[i],i);changed(p)});
  };
  $('notesToggle').onclick=()=>{
    $('notes').hidden=!$('notes').hidden;
    $('notesToggle').setAttribute('aria-expanded',String(!$('notes').hidden));
    if(!$('notes').hidden) $('notes').focus({preventScroll:true});
  };
  document.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||!e.shiftKey||e.altKey||e.key.toLowerCase()!=='n'||
       e.isComposing||isPresenting()||document.querySelector('dialog[open],#overview:popover-open'))return;
    e.preventDefault();
    if(!e.repeat)$('notesToggle').click();
  });
  $('notes').oninput=e=>{
    record('notes-'+slide().id);
    slide().notes=eventInput(e).value;
    $('notesToggle').classList.toggle('filled',!!slide().notes);
  };
  $('noteGrip').onpointerdown=e=>{
    const bar=/** @type {HTMLElement} */(e.currentTarget),y=e.clientY,area=$('noteArea'),h=area.offsetHeight-8;
    area.classList.add('resizing');
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove=ev=>{
      area.style.setProperty('--note-height',clamp(h+y-ev.clientY,72,Math.min(340,innerHeight*.45))+'px');
    };
    bar.onlostpointercapture=()=>{bar.onpointermove=null;area.classList.remove('resizing')};
  };
  $('footerText').oninput=e=>{record('footer');editFooterText(eventInput(e).value,e.target)};
  $('syncFooter').onclick=()=>{
    const cover=project.slides.find(coverPage);
    record('','设置页脚');
    editFooterText(cover?plain(cover.elements.find(n=>n.role==='cover-eyebrow')?.doc):project.meta.meetingAndDate);
    message('已同步封面会议与日期');
  };
  for(const key of ['showFooterText','showPageNumber','hideOnCover','hideFooter','pageNumberFormat']){
    $(key).onchange=e=>{
      record('','设置页脚');
      if(key==='hideFooter') slide().hideFooter=eventChecked(e);
      else project.footer[key]=key==='pageNumberFormat'?eventInput(e).value:eventChecked(e);
      updateLayoutPanel();
      pages.forEach((p,i)=>{if(key!=='hideFooter'||i===current){renderFooter(p,project.slides[i],i);changed(p)}});
    };
  }
}
function wireframe(key){
  const colors=presets[0].palette;
  let parts='<rect width="160" height="90" fill="#f3f5f8"/>';
  const rect=(x,y,w,h,color,r=1)=>parts+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'"/>';
  function card(x,y,w,h,k,kind='image'){
    rect(x,y,w,h,'white',3);
    rect(x+4,y+4,6,1.6,colors[k]);
    rect(x+12,y+4,w*.4,1.6,'#616a79');
    if(kind==='image'){
      rect(x+4,y+9,w-8,h-13,'#e7edf5',2);
      parts+='<path fill="#b7c6db" d="M'+(x+w/2-7)+' '+(y+h/2+6)+'l5 -7 3 3 3 -4 6 8z"/>';
    }else if(kind==='metric'){
      rect(x+5,y+10,w*.4,6,'#465167');
      rect(x+5,y+20,w*.72,1.5,'#c3cad4');
    }else for(let j=10;j<h-3;j+=5) rect(x+5,y+j,(w-10)*(j%3===0?.72:1),1.7,'#c3cad4');
  }
  if(key==='blank'){rect(5,5,150,80,'white',3)}
  else if(key==='section-divider'){
    rect(2,2,156,86,'white',3);rect(14,23,14,10,'#ccd1da');rect(14,38,8,1.6,colors[0]);rect(14,44,82,7,'#283446');rect(14,57,94,2,'#8792a1');
  }else if(key==='thank-you-minimal'){
    rect(2,2,156,86,'white',3);rect(76,25,8,1.6,colors[0]);rect(58,34,44,8,'#283446');rect(53,50,54,2,'#8792a1');rect(62,58,36,2,'#b5bdc9');
  }else if(key==='cover-minimal'){
    rect(59,25,42,2,'#929bab');rect(29,34,102,7,'#374357');rect(45,53,70,2,'#9aa5b5');rect(57,60,46,2,'#b5bdc9');
  }else{
    rect(7,6,70,4,'#364154');
    if(key==='side-figure-notes'){
      card(7,16,85,65,0);
      for(let i=0;i<3;i++)card(95,16+i*22,58,20,i+1,'note');
    }else if(key==='wide-figure-two-notes'){
      card(7,16,146,49,3);card(7,68,71,15,0,'note');card(82,68,71,15,2,'note');
    }else{
      const n=defaults[key].length,rows=n>=4?2:1,cols=n/rows;
      const foot=hasFooter({layout:key}),w=150/cols-4,h=(foot?54:69)/rows-3;
      for(let i=0;i<n;i++)card(7+(i%cols)*(w+4),16+Math.floor(i/cols)*(h+3),w,h,defaults[key][i],
        key==='four-metrics'?'metric':key==='summary-split'?'note':'image');
      if(foot){rect(7,70,146,12,'white',3);rect(31,73,1.6,6,colors[3]);rect(37,75,94,2,'#bac3cf')}
    }
  }
  return '<svg viewBox="0 0 160 90" aria-hidden="true">'+parts+'</svg>';
}
function showLayouts(switching){
  const dialog=$('newDialog');
  dialog.dataset.switching=String(switching);
  $('layoutTitle').textContent=switching?'切换版式':'新建页面';
  PaperControls.pages(switching);
  if(!$('newLayouts').childElementCount){
    for(const [key,label] of Object.entries(layouts)){
      const b=button($('newLayouts'),'',label,'',()=>{
        dialog.close();
        
        if(dialog.dataset.switching==='true')mutate(()=>switchLayout(slide(),key),'切换版式');
        else PaperControls.create(key);
      });
      b.dataset.layout=key;
      b.innerHTML=wireframe(key);
      element(b,'span','',label);
    }
  }
  for(const b of $('newLayouts').children) b.setAttribute('aria-pressed',String(switching&&b.getAttribute('data-layout')===slide().sourceTemplate));
  dialog.showModal();
}
