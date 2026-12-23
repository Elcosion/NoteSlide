'use strict';
function wheelPixels(e){return e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)}
function wheelNavigator(){
  let last=-Infinity,previous=-Infinity,sum=0;
  return delta=>{
    const now=performance.now();
    if(now-last<220)return 0;
    if(now-previous>200||delta*sum<0)sum=0;
    previous=now;sum+=delta;
    if(Math.abs(sum)<35)return 0;
    last=now;sum=0;
    return Math.sign(delta);
  };
}
// Zoom is relative to best fit. Only the viewport moves, never the slide model.
const canvasView=(()=>{
  let x=0,y=0,zoom=1,pan,grab=false,frame,target=1;
  function position(){
    const s=$('stage'),v=$('viewport');
    const dx=Math.max(0,(s.offsetWidth-v.clientWidth)/2),dy=Math.max(0,(s.offsetHeight-v.clientHeight)/2);
    x=clamp(x,-dx,dx);y=clamp(y,-dy,dy);
    s.style.translate=preview?'':x+'px '+y+'px';
    $('zoomControl').firstElementChild?.replaceChildren(Math.round(zoom*100)+'%');
  }
  function reset(){
    cancelAnimationFrame(frame);frame=null;
    x=y=0;zoom=target=1;fit();
  }
  function set(value,px=0,py=0){
    target=clamp(value,.5,2.5);
    cancelAnimationFrame(frame);
    function tick(){
      const next=Math.abs(target-zoom)<.001?target:zoom+(target-zoom)*.42;
      x=px-(px-x)*next/zoom;y=py-(py-y)*next/zoom;
      zoom=next;fit();
      if(zoom!==target)frame=requestAnimationFrame(tick);
    }
    tick();
  }
  function bind(){
    const v=$('viewport'),bar=$('zoomControl');
    const trigger=button(bar,'zoomButton','缩放画布 · Ctrl+滚轮','100%',()=>{});
    const menu=element(bar,'div','viewMenu');menu.popover='auto';trigger.popoverTargetElement=menu;
    trigger.onclick=()=>{
      const b=trigger.getBoundingClientRect();
      menu.style.right=innerWidth-b.right+'px';menu.style.bottom=(innerHeight-b.top+6)+'px';
    };
    for(const k of [2.5,2,1.5,1.25,1,.75,.5,0]){
      const label=k?k*100+'%':'最佳适配';
      button(menu,'',label,label,()=>{menu.hidePopover();if(k)set(k);else reset()});
    }
    const step=wheelNavigator();
    v.addEventListener('wheel',e=>{
      if(e.ctrlKey||e.metaKey||e.defaultPrevented||preview||!host.idle()||cropping||pan)return;
      const field=eventElement(e).closest('.field');
      if(field&&field.scrollHeight>field.clientHeight+1&&/auto|scroll/.test(getComputedStyle(field).overflowY))return;
      e.preventDefault();
      const delta=wheelPixels(e);
      if(zoom>1){y-=delta;position();return}
      const dir=step(delta);
      if(dir)goRelative(dir);
    },{passive:false});
    $('workspace').addEventListener('wheel',e=>{
      if(!(e.ctrlKey||e.metaKey)||preview||isPresenting())return;
      e.preventDefault();
      if(dragging||cropping)return;
      const b=v.getBoundingClientRect();
      set(target*Math.exp(clamp(-e.deltaY*.0018,-.4,.4)),e.clientX-b.x-b.width/2,e.clientY-b.y-b.height/2);
    },{passive:false});
    const release=()=>{grab=false;pan=null;v.classList.remove('grab','panning')};
    window.addEventListener('keydown',e=>{
      if(e.isComposing||preview||isPresenting()||cropping||document.querySelector('dialog[open],#overview:popover-open'))return;
      if((e.ctrlKey||e.metaKey)&&e.key==='0'){e.preventDefault();reset();return}
      if(eventElement(e).isContentEditable||eventElement(e).matches('input,select,textarea')||e.ctrlKey||e.metaKey||e.altKey)return;
      if((e.key==='PageDown'||e.key==='PageUp')&&host.idle()){e.preventDefault();goRelative(e.key==='PageDown'?1:-1);return}
      if(e.key==='?'||e.key==='？'||(e.code==='Slash'&&e.shiftKey)){e.preventDefault();showShortcuts()}
      if(e.code==='Space'&&!dragging){
        e.preventDefault();e.stopImmediatePropagation();grab=true;v.classList.add('grab');
      }
    },true);
    window.addEventListener('keyup',e=>{if(e.code==='Space')release()});
    window.addEventListener('blur',release);
    v.addEventListener('pointerdown',e=>{
      if(!grab||e.button!==0)return;
      e.stopImmediatePropagation();e.preventDefault();
      v.setPointerCapture(e.pointerId);v.classList.add('panning');
      pan={x:e.clientX-x,y:e.clientY-y};
    },true);
    v.addEventListener('pointermove',e=>{if(pan){x=e.clientX-pan.x;y=e.clientY-pan.y;position()}});
    v.addEventListener('lostpointercapture',()=>{pan=null;v.classList.remove('panning')});
  }
  return {get zoom(){return zoom},position,reset,bind};
})();
function historyToast(text){
  const el=$('historyToast');
  el.textContent=text;el.hidden=false;
  clearTimeout(el.timeout);el.timeout=setTimeout(()=>el.hidden=true,1000);
}
function showShortcuts(){
  let help=$('shortcuts');
  if(!help){
    help=element(document.body,'dialog','editOnly');help.id='shortcuts';
    const header=element(help,'div','helpTitle','键盘快捷键');
    iconText(button(header,'','关闭','',()=>help.close()),'close');
    for(const [group,entries] of [
      ['编辑',[['撤销 / 重做','Ctrl Z / Y'],['拷贝 / 粘贴样式','Ctrl Shift C / V'],['查找 / 替换','Ctrl F / H'],['插入公式','Alt =']]],
      ['画布',[['缩放','Ctrl 滚轮'],['平移放大画布','空格 + 拖动'],['最佳适配','Ctrl 0'],['专注模式','\\']]],
      ['文稿',[['设置','Ctrl ,'],['指令面板','Ctrl K'],['看片台','Ctrl G'],['新建 / 关闭标签','Ctrl T / W'],['保存 / 导出 PDF','Ctrl S / P']]],
      ['放映',[['从头 / 从当前页','F5 / Shift F5'],['答疑 / 总览','Q / G'],['放大镜','静止按住 0.4 秒'],['返回讲解进度','Backspace'],['聚光灯','L'],['激光笔','右键'],['红笔 / 擦除','P / E'],['黑屏 / 白屏','B / W'],['退出放大或放映','Esc']]]
    ]){
      const list=element(help,'div','helpList');
      element(list,'strong','',String(group));
      for(const [name,key] of entries)element(element(list,'div','',name),'kbd','',key);
    }
    help.onclick=e=>{if(e.target===help)help.close()};
  }
  help.showModal();
}
function bindInteractions(){
  const tip=element($('workspace'),'div','editOnly');tip.id='historyToast';tip.hidden=true;tip.setAttribute('role','status');
  canvasView.bind();
  bindSmartMenu();
  LayoutTools.bind();
}
async function exportOriginal(card,ask=false){
  const a=project.assets[card.imageAssetId];
  await host.run(async()=>{
    await host.hydrate();
    const src=host.source(a);
    if(host.desktop){
      const bytes=Uint8Array.fromBase64(src.slice(src.indexOf(',')+1));
      if(!await host.saveImage(bytes,a.mimeType,a.filename,host.exportOptions(ask)))return;
    }else{
      const link=document.createElement('a');link.download=a.filename;link.href=src;link.click();
    }
    message('已导出未裁切的原始图片。');
  });
}
async function dropFigure(file,index){
  // Decode first. Failure or a tab switch must not leave an empty slide.
  const target=project;
  await host.run(async()=>{
    const {asset,source,trim}=await FigureLinks.decode(file);
    if(target!==project)return;
    const s=createSlide('single-figure-conclusion');
    const card=allCards(s).find(b=>b.type==='image');
    FigureModel.apply(card,asset,source,trim);
    s.elements.find(n=>n.role==='page-title').doc=rich(file.name.replace(/\.[^.]+$/,''));
    mutate(()=>{
      project.assets[asset.id]=asset;
      project.slides.splice(index,0,s);current=index;
    },'拖入图片新建页面');
  });
}
function bindSmartMenu(){
  const menu=element(document.body,'div','editOnly');menu.id='smartMenu';menu.popover='auto';
    menu.addEventListener('toggle',()=>{if(!menu.matches(':popover-open'))menu.replaceChildren()});
  const item=(id,label,fn,disabled=false)=>{
    const deck=project,page=slide();
    const b=button(menu,id,label,label,event=>{
      if(!menu.matches(':popover-open'))return;
      menu.hidePopover();
      if(deck===project&&page===slide()&&host.idle())fn(event);
    });
    b.disabled=disabled;
  };
  window.addEventListener('keydown',e=>{
    if(menu.matches(':popover-open')&&(e.ctrlKey||e.metaKey||!menu.contains(e.target)))menu.hidePopover();
  },true);
  $('deck').addEventListener('contextmenu',e=>{
    const card=slide()?.cards[eventElement(e).closest('.card')?.getAttribute('data-card')||''];
    const atom=/** @type {HTMLElement | null} */(eventElement(e).closest('.math'));
    const floating=eventElement(e).closest('.freeElement')&&byCard(e.target)||
      (eventElement(e).closest('.freeBox')&&selected);
    if((!card&&!floating&&!atom)||!host.idle()||preview||cropping||annotating)return;
    if(eventElement(e).closest('[contenteditable=true]')&&editing&&!requireValue(getSelection()).isCollapsed)return;
    e.preventDefault();
    const img=eventElement(e).closest('.slot')?.nodeModel;
    menu.replaceChildren();
    HumanEdits.menu(menu,img||floating||card);
    if(atom)MaterialLibrary.menu(menu,'formula',{latex:atom.dataset.latex,displayMode:atom.dataset.display==='true'});
    else if(img?.imageAssetId)MaterialLibrary.menu(menu,'image',img);
    else if(card)MaterialLibrary.menu(menu,'card',card);
    if(img?.imageAssetId||floating?.imageAssetId){
      item('copyImagePNG','复制为高清图片',()=>PNGExport.copy(img?.imageAssetId?img:floating));
      PNGExport.copyOptions(menu);
    }
    if(img?.imageAssetId)item('menuPlotAlign','对齐多图绘图区',()=>PlotTools.align());
    if(card&&!floating){
      const obj=eventElement(e).closest('.blockGrip')?.block||byCard(e.target);
      const cards=cardTargets().includes(card)?cardTargets():[card];
      if(cards.length>1)item('mergeCards','合并为一张便签',()=>LayoutTools.merge(cards),cards.some(c=>c.layoutLocked));
      if(card.blocks.includes(obj)&&!obj.detachedId){
        if(obj.type!=='image')item('textFloat','转为自由浮动',()=>Free.float(obj,card),isLocked(obj));
        item('anchorBlock','转为便签内浮动',()=>Free.float(obj,card,true),isLocked(obj));
      }
      if(card.blocks.includes(obj))item('splitBlock','拆分为独立便签',()=>LayoutTools.split(card,obj),!!card.layoutLocked);
      item('lockLayout',card.layoutLocked?'解锁位置与比例':'锁定位置与比例',()=>LayoutTools.lock(cards,!card.layoutLocked));
    }
    if(floating){
      if(!Free.multi()||!picked.includes(floating))select(floating);
      Free.menu(menu,floating);
      if(img?.imageAssetId)item('menuOriginal','导出原始图片…',event=>exportOriginal(img,event.shiftKey));
    }else if(img&&!(picked.includes(card)&&picked.length>1)){
      select(img);
      item('menuFloat','转为自由浮动',()=>Free.float(),isLocked(img));
      const blank=!project.assets[img.imageAssetId??''];
      item('menuPaste','粘贴替换',()=>host.clipboard(img));
      item('menuUpload','上传本地图片…',()=>chooseFile(img));
      item('menuCrop','裁切',()=>startCrop(img),blank);
      item('menuAnnotate','标注',()=>startAnnotations(img),blank);
      item('menuOriginal','导出原始图片…',event=>exportOriginal(img,event.shiftKey),blank);
      item('menuClear','清空图片',()=>clearImage(img),blank);
    }else if(card){
      if(!picked.includes(card)||owner)select(card);
      const cards=cardTargets();
      item('menuTint',card.tinted?'取消微底色强调':'微底色强调',()=>setTint(!card.tinted,cards));
      item('menuCopy','复制便签',()=>{select(card);addBlock('copy')});
      item('copyCardPNG','复制为高清图片 · 便签',()=>PNGExport.copy(card));
      PNGExport.copyOptions(menu);
      const dots=element(menu,'div');
      ThemeSlotDots(dots,i=>{menu.hidePopover();(/** @type {HTMLElement} */($('themeSlot').children[i])).click()});
      dots.update(card.accent?.customColor?-1:card.accent?.slot);
      item('menuSync','设为同步',()=>groupAction(true),!Bento.canSync(cards));
      item('menuUnlink','取消同步',()=>groupAction(false),!cards.some(c=>c.syncGroupId));
      item('menuDelete',cards.length>1?'删除所选便签':'删除便签',()=>removePicked(true));
    }
    if(card&&!floating){
      const targets=picked.includes(card)?cardTargets():[card];
      const lock=!targets.every(c=>c.aiLock?.locked);
      item('cardAILock',lock?'AI 只读锁定':'解除 AI 只读锁定',()=>toggleAILock(targets,lock));
    }
    menu.showPopover();
    menu.style.left=clamp(e.clientX,6,innerWidth-menu.offsetWidth-6)+'px';
    menu.style.top=clamp(e.clientY,6,innerHeight-menu.offsetHeight-6)+'px';
  });
  document.addEventListener('drop',async e=>{
    const files=Array.from(e.dataTransfer?.files||[]);
    if(!files.length)return;
    const decks=files.filter(f=>/\.(?:noteslide|nstpl|pptx?)$/i.test(f.name));
    const sidebar=eventElement(e).closest('nav');
    if(!decks.length&&!sidebar)return;
    e.preventDefault();e.stopImmediatePropagation();
    document.querySelectorAll('.slot.drag').forEach(s=>s.classList.remove('drag'));
    if(!host.idle()||preview||cropping)return;
    if(decks.length){
      for(const f of decks)await host.drop(f);
    }else{
      const tile=eventElement(e).closest('.thumb');
      let index=tile?thumbs.findIndex(t=>tile.contains(t))+(e.clientY>tile.getBoundingClientRect().top+tile.offsetHeight/2?1:0):pages.length;
      const images=files.filter(f=>['image/png','image/jpeg','image/webp','image/svg+xml','application/pdf'].includes(f.type)||/\.(png|jpe?g|webp|svg|pdf)$/i.test(f.name));
      if(images.length>=4){
        const target=project,original=slide(),decoded=[];
        try{
          for(const file of images)decoded.push(await FigureLinks.decode(file));
          if(project===target&&slide()===original&&host.idle())await FigureTools.batch(decoded,index,false);
        }catch(error){message(error.message||'无法读取图片。')}
        return;
      }
      for(const f of images){
        const count=pages.length;await dropFigure(f,index);if(pages.length>count)index++;
      }
    }
  },true);
}
