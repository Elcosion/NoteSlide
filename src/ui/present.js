'use strict';
// Clone the same sheet for slideshow and PNG. Never move the editable DOM
// or change its active slide while a presentation is on screen.
function cleanSheet(index){
  const original=pages[index];
  materialize(original);
  AutoFit.flush(original);
  const page=original.cloneNode(true);
  page.className='sheet active';
  page.classList.toggle('priorSurface',!project.theme.surface);
  page.removeAttribute('aria-hidden');
  page.removeAttribute('inert');
  page.style.removeProperty('content-visibility');
  page.style.removeProperty('display');
  page.style.overflow='hidden';
  page.querySelectorAll('.editOnly,.badge,.photoBar,.emptyImage,.dockPreview,.cropLayer,.logoGuide,.ratioTip,button')
    .forEach(el=>el.remove());
  page.querySelectorAll('[contenteditable],[tabindex]').forEach(el=>{
    el.removeAttribute('contenteditable');el.removeAttribute('tabindex');
  });
  page.querySelectorAll('.selected,.blockSelected,.logoActive,.focusImage,.drag,.overflow,.outside')
    .forEach(el=>el.classList.remove('selected','blockSelected','logoActive','focusImage','drag','overflow','outside'));
  return page;
}

const Present=(()=>{
  let root,show,remoteApi,timer,hotTimer,frame,hintTimer,idleTimer,lens,endPrompt,axisReadout;
  const dual=()=>show?.dual;
  const audience=()=>!!remoteApi;
  const display=()=>show?.speaker;
  function fitSheet(el){
    const page=el.firstElementChild;
    if(!page)return;
    const scale=Math.min(el.clientWidth/1280,el.clientHeight/720);
    page.style.transform='translate(-50%,-50%) scale('+scale+')';
  }
  function currentBounds(){
    return (show.zoom?$('zoomSheet'):requireValue($('showCurrent').firstElementChild)).getBoundingClientRect();
  }
  function label(index){
    const {body,backup}=show;
    return backup.includes(index)?'B'+(backup.indexOf(index)+1):(body.indexOf(index)+1)+' / '+body.length;
  }
  function neighbour(delta){
    const {body,backup,index}=show,queue=backup.includes(index)?backup:body;
    return queue[queue.indexOf(index)+delta];
  }
  function jumpMenus(){
    for(const id of ['showJump','presentJump']){
      const wrap=$(id);
      wrap.hidden=!show.backup.length;
      wrap.replaceChildren();
      const menu=element(wrap,'div','jumpList');menu.popover='auto';
      const trigger=button(wrap,'','跳转备用页','备用页 ▴',()=>{
        menu.style.left=clamp(trigger.getBoundingClientRect().left,10,innerWidth-260)+'px';
        menu.style.bottom=(innerHeight-trigger.getBoundingClientRect().top+6)+'px';
      });
      trigger.popoverTargetElement=menu;
      const item=(label,value)=>{button(menu,'',label,label,()=>{
        menu.hidePopover();
        if(value==='return'&&show.history.at(-1)?.index===show.returnPage)restoreJump();
        else jump(value==='return'?show.returnPage:+value);
      }).value=value};
      if(show.body.length)item('返回正文','return');
      show.backup.forEach(i=>item(label(i)+' · '+slideTitle(project.slides[i]),String(i)));
    }
  }
  function animatePage(outgoing,delta){
    const mode=project.transition;
    if(!outgoing||!delta||!['fade','push'].includes(mode)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const stage=$('showCurrent'),incoming=requireValue(stage.firstElementChild);
    const timing={duration:190,easing:'cubic-bezier(0.22, 1, 0.36, 1)'};
    // Fade the old opaque sheet above the new one to crossfade without
    // exposing the black stage. Keep the first child as the input target.
    outgoing.inert=true;
    stage.append(outgoing);
    const fade=outgoing.animate([{opacity:1},{opacity:0}],timing);
    fade.onfinish=fade.oncancel=()=>outgoing.remove();
    if(mode==='push'){
      const offset=24*Math.sign(delta);
      incoming.animate([{translate:-offset+'px'},{translate:'0px'}],timing);
    }
  }
  function render(){
    endPrompt.hidden=true;
    const stage=$('showCurrent'),outgoing=stage.firstElementChild;
    const delta=show.index-Number(stage.dataset.index);
    stage.replaceChildren(cleanSheet(show.index));
    show.reveals=Reveal.steps(project.slides[show.index]);
    updateReveal();
    fitSheet($('showCurrent'));
    if(display()){
      const next=neighbour(1);
      $('showNext').replaceChildren(...(next!=null?[cleanSheet(next)]:[]));
      fitSheet($('showNext'));
      $('showNotes').textContent=project.slides[show.index].notes||'本页没有备注';
      $('showNotes').scrollTop=0;
      $('showNextTitle').textContent=next!=null?'下一页  ·  '+label(next):show.backup.includes(show.index)?'备用页已结束':'正文已结束';
    }
    $('showCount').textContent=$('presentCount').textContent=label(show.index);
    $('showCurrent').dataset.index=show.index;
    $('presentBack').disabled=neighbour(-1)==null&&!show.step;
    $('showDigits').textContent='';
    renderZoom();
    animatePage(outgoing,delta);
  }
  function hint(text,ms=800){
    clearTimeout(hintTimer);
    $('presentHint').textContent=text;
    hintTimer=setTimeout(()=>$('presentHint').textContent='',ms);
  }
  function sizeZoom(){
    if(!show?.zoom)return;
    const panel=$('zoomSheet'),ratio=Number(panel.dataset.ratio);
    const width=.92*(show.magnification||1)*Math.min(innerWidth,innerHeight*ratio);
    Object.assign(panel.style,{width:width+'px',height:width/ratio+'px'});
  }
  const zoomSlot=id=>[...$('showCurrent').querySelectorAll('.slot')].find(n=>n.dataset.node===id);
  function animateZoom(media,slot,leaving){
    if(!slot||!media||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const dest=$('zoomSheet').getBoundingClientRect();
    const src=(slot.querySelector('.framed')||slot).getBoundingClientRect();
    const scale=Math.min(src.width/dest.width,src.height/dest.height);
    const dx=src.x+src.width/2-dest.x-dest.width/2,dy=src.y+src.height/2-dest.y-dest.height/2;
    if(leaving){
      // Detach only the visual. The input surface switches immediately so
      // the first Escape always dismisses just the enlarged figure.
      root.append(media);
      Object.assign(media.style,{inset:'auto',left:dest.x+'px',top:dest.y+'px',width:dest.width+'px',height:dest.height+'px',zIndex:9});
    }
    const tween=media.animate([{transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')',opacity:0},
      {transform:'none',opacity:1}],{duration:155,easing:leaving?'ease-in':'ease-out',direction:leaving?'reverse':'normal'});
    if(leaving)tween.onfinish=()=>media.remove();
  }
  function renderZoom(){
    axisReadout.hidden=true;
    const old=$('zoomSheet');
    if(!show.zoom&&old.firstChild)animateZoom(old.firstChild,zoomSlot(old.dataset.node),true);
    const panel=$('zoomSheet');
    panel.replaceChildren();
    $('showZoom').hidden=!show.zoom;
    if(show.zoom){
      const card=allCards(project.slides[show.index]).find(n=>n.id===show.zoom);
      const asset=project.assets[card.imageAssetId];
      const crop=cropBox(asset,card.imageCrop);
      panel.dataset.ratio=String(crop.width/crop.height);
      sizeZoom();
      panel.dataset.node=card.id;
      const media=element(panel,'div','zoomMedia');
      const img=element(media,'img');
      img.draggable=false;img.src=asset.src;img.alt=asset.filename;
      // Map the original image to the exact same integer crop used by the
      // editor. The SVG already has the cropped viewBox, so carry it intact.
      Object.assign(img.style,{width:100*asset.width/crop.width+'%',height:100*asset.height/crop.height+'%',
        left:-100*crop.left/crop.width+'%',top:-100*crop.top/crop.height+'%'});
      const slot=zoomSlot(card.id);
      const svg=/** @type {SVGElement|undefined} */ (slot?.querySelector('.annotationLayer')?.cloneNode(true));
      if(svg){
        Object.assign(svg.style,{inset:'0',width:'100%',height:'100%'});
        media.append(svg);
      }
      animateZoom(media,slot,false);
    }
    cancelPress();
    $('laser').last=null;
    layoutOverlays();
  }
  function zoom(id){
    if(id&&!zoomSlot(id)?.querySelector('img'))return; // Late input from the other display.
    if(show.zoom&&!id)show.zoomClosed=performance.now();
    show.zoom=id;show.magnification=1;
    renderZoom();sync();
  }
  function idlePointer(){
    root.classList.remove('idlePointer');
    clearTimeout(idleTimer);
    idleTimer=setTimeout(()=>{if(show&&!show.press&&!QA.active())root.classList.add('idlePointer')},2000);
  }
  function tool(name,xy){
    show.tool=name;idlePointer();
    if(xy)show.point=xy;
    cancelPress();
    cancelAnimationFrame(frame);
    hint({pointer:'普通指针',laser:'激光笔',spot:'聚光灯 · 滚轮调节光圈',pen:'临时红笔 · 按 E 清除',lens:'放大镜 · 按住查看，滚轮调整倍率'}[name]);
    sync();
  }
  function dot(xy){
    const node=$('laser');
    node.hidden=!xy;
    if(!xy){node.last=null;return}
    // Both rectangles are viewport-relative. Never position relative to
    // the scaled slide or the editor, which may be in another screen.
    const box=currentBounds(),base=root.getBoundingClientRect();
    const x=box.x-base.x+box.width*xy[0],y=box.y-base.y+box.height*xy[1];
    node.style.left=x+'px';node.style.top=y+'px';
    if(node.last&&Math.hypot(node.last.x-x,node.last.y-y)>2){
      const trail=element(root,'i','laserTail');
      trail.style.left=node.last.x+'px';trail.style.top=node.last.y+'px';
      setTimeout(()=>trail.remove(),150);
    }
    node.last={x,y};
  }
  function sync(){
    if(!show)return;
    const {index,tool,point,blank,zoom,magnification,step,radius}=show;
    root.dataset.tool=tool;
    for(const id of ['presentLaser','showLaser'])$(id).setAttribute('aria-pressed',String(tool==='laser'));
    for(const id of ['presentPen','showPen'])$(id).setAttribute('aria-pressed',String(tool==='pen'));
    root.dataset.blank=blank;
    $('blankView').hidden=!blank||display();
    $('presentBlank').textContent=blank==='black'?'观众黑屏':blank?'观众白屏':'';
    dot(!blank&&!show.lens&&tool==='laser'&&point);
    for(const id of ['showLens','presentLens'])$(id).setAttribute('aria-pressed',String(tool==='lens'));
    QA.spot(root,show,currentBounds());
    for(const id of ['showSpot','presentSpot'])$(id).setAttribute('aria-pressed',String(tool==='spot'));
    $('previousJump').hidden=!show.history.length;
    if(dual())host.screen('state',{index,tool,point,blank,zoom,magnification,step,radius});
  }
  // The page and each enlarged figure have separate, temporary ink planes.
  // Points are normalized to their content, independent of display DPI.
  const plane=()=>show.index+':'+(show.zoom||'');
  function layoutOverlays(){
    const ink=$('showInk'),box=currentBounds(),base=root.getBoundingClientRect();
    if(!box.width)return;
    QA.spot(root,show,box);
    Object.assign(ink.style,{left:box.left-base.left+'px',top:box.top-base.top+'px',width:box.width+'px',height:box.height+'px'});
    show.inkHeight=show.zoom?960/Number($('zoomSheet').dataset.ratio):540;
    ink.setAttribute('viewBox','0 0 960 '+show.inkHeight);
    ink.replaceChildren();
    for(const points of show.ink.get(plane())||[])drawStroke(points,true);
    if(!show.blank&&show.tool==='laser')dot(show.point);
  }
  function drawStroke(line,start){
    const ink=$('showInk');
    const path=start||!ink.lastChild?annotationSvg(ink,'path'):ink.lastChild;
    const {d,shape}=InkStroke.render(line.points,show.inkHeight,line.threshold,line.snap);
    path.setAttribute('d',d);
    if(start)path.dataset.origin=[line.points[0][0]*960,line.points[0][1]*show.inkHeight].join(' ');
    if(!start&&shape!=='free'&&path.dataset.shape!==shape&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      path.animate([{transform:'scale(.985)',opacity:.82},{transform:'scale(1.012)'},{transform:'none',opacity:1}],{duration:190,easing:'ease-out'});
    path.dataset.shape=shape;
  }
  function paintInk(stroke){
    if(stroke.erase){
      if(!audience())show.inkHistory.clear(show.index,show.ink);
      else for(const key of show.ink.keys())if(key.startsWith(show.index+':'))show.ink.delete(key);
      cancelPress();
      $('showInk').replaceChildren();
    }else{
      const key=plane();
      if(!show.ink.has(key))show.ink.set(key,[]);
      const lines=show.ink.get(key);
      const start=stroke.begin||!lines.length;
      if(start)lines.push({points:[],threshold:stroke.threshold});
      const line=lines.at(-1);
      if(start&&!audience())show.inkHistory.begin(show.index,key,line);
      line.snap=stroke.snap;
      line.points.push(...stroke.points);
      drawStroke(line,start);
    }
    if(dual())host.screen('state',{stroke});
  }
  function updateReveal(){
    Reveal.show($('showCurrent').firstElementChild,show.reveals[show.step-1]||0);
    $('presentBack').disabled=neighbour(-1)==null&&!show.step;
  }
  function jump(index){
    if(index===show.index||!project.slides[index])return;
    show.history.push({index:show.index,step:show.step});
    slideTo(index);
  }
  function restoreJump(){
    const last=show.history.pop();
    if(last)slideTo(last.index,false,last.step);
    else hint('暂无临时跳页记录');
  }
  function slideTo(index,back=false,step=0){
    if(index==null||!project.slides[index])return;
    if(!project.slides[index].isBackup)show.returnPage=index;
    show.index=index;show.zoom=null;show.step=back?Reveal.steps(project.slides[index]).length:step;
    show.digits='';
    hint('');
    render();sync();
  }
  function advance(delta){
    if(show.zoom)zoom(null);
    if(show.step+delta>=0&&show.step+delta<=show.reveals.length){
      show.step+=delta;updateReveal();sync();return;
    }
    const next=neighbour(delta);
    if(next!=null)return slideTo(next,delta<0);
    if(delta<0)return;
    endPrompt.hidden=false;
    $('endBackup').hidden=!show.backup.length||show.backup.includes(show.index);
    $('endTitle').textContent=show.backup.includes(show.index)?'备用页已结束':'正文已结束';
  }
  async function stop(){
    if(!show)return;
    if(audience())return remoteApi.audience('input',{key:'Escape'});
    const index=show.index;
    QA.close();cancelPress();
    show=null;clearTimeout(idleTimer);endPrompt.hidden=true;
    $('showInk').replaceChildren();
    $('zoomSheet').replaceChildren();
    clearTimeout(hintTimer);$('presentHint').textContent='';
    cancelAnimationFrame(frame);
    clearInterval(timer);clearTimeout(hotTimer);
    if(host.desktop)await host.screen('stop');
    else if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
    root.hidden=true;
    root.classList.remove('hot');
    document.body.classList.remove('presenting');
    $('showCurrent').replaceChildren();$('showNext').replaceChildren();
    $('showNotes').textContent='';
    go(index);fit();
  }
  function switchView(){
    if(dual()||audience())return;
    show.speaker=!show.speaker;
    root.classList.toggle('speaker',show.speaker);
    tick();render();sync();
  }
  function command(input){
    if(!show)return;
    if(input.key||input.zoomDelta||input.lens)axisReadout.hidden=true;
    if(audience())return remoteApi.audience('input',input);
    if(input.compare){FigureSuite.projectSplit(input.compare);if(dual())host.screen('state',input);return}
    if(input.ready){
      sync();
      host.screen('state',{ink:[...show.ink]});return;
    }
    if(QA.active())return;
    if('lens' in input){
      projectLens(input.lens);
      if(dual())host.screen('state',{lens:input.lens});
      return;
    }
    if(input.stroke)return paintInk(input.stroke);
    if(input.spotDelta!=null){show.radius=clamp(show.radius-input.spotDelta*.08,40,180);sync();return}
    if(input.zoomDelta&&show.zoom){
      if(show.press)return;
      show.magnification=clamp((show.magnification||1)*Math.exp(-input.zoomDelta*.002),1,3);
      sizeZoom();layoutOverlays();sync();return;
    }
    if('zoom' in input)return zoom(input.zoom);
    const key=input.key?.toLowerCase();
    if(!key){
      if(!['laser','spot'].includes(show.tool)||!input.point)return;
      show.point=input.point;
      if(show.tool==='spot')QA.spot(root,show,currentBounds());else dot(show.blank?null:show.point);
      if(dual())host.screen('state',{point:show.point});
      return;
    }
    const hadLens=!!show.lens;
    cancelPress();
    if(hadLens&&key==='escape')return;
    if(!endPrompt.hidden){
      endPrompt.hidden=true;
      if(key==='escape')return;
    }
    if(key==='undoink'||key==='redoink'){
      if(show.inkHistory.step(show.index,show.ink,key==='redoink')){
        layoutOverlays();
        if(dual())host.screen('state',{ink:[...show.ink]});
      }
      return;
    }
    if(key==='q'||key==='g')return QA.search(root,show,i=>{show.blank='';jump(i)},key==='g');
    if(show.blank){show.blank='';sync();return}
    if(key==='backspace')return restoreJump();
    if(/^\d$/.test(key)){
      show.digits=(show.digits+key).slice(-5);
      const i=+show.digits-show.body.length-1;
      $('showDigits').textContent=show.digits+(show.backup[i]!=null?' · B'+(i+1):'');
      return;
    }
    if(key==='enter'&&show.digits){
      const index=[...show.body,...show.backup][+show.digits-1];
      show.digits='';$('showDigits').textContent='';
      return index==null?hint('页码超出范围'):jump(index);
    }
    show.digits='';$('showDigits').textContent='';
    if(key==='escape')return show.zoom?zoom(null):stop();
    if(['arrowright','arrowdown',' ','pagedown'].includes(key))return advance(1);
    if(['arrowleft','arrowup','pageup'].includes(key))return advance(-1);
    if(key==='home')return jump(show.body[0]??0);
    if(key==='end')return jump(show.body.at(-1)??show.backup.at(-1));
    if(key==='l')return tool(show.tool==='spot'?'pointer':'spot',input.point);
    if(key==='lens')return tool(show.tool==='lens'?'pointer':'lens',input.point);
    if(key==='cycle')return tool(show.tool==='laser'?'pointer':'laser',input.point);
    if(key==='p')return tool(show.tool==='pen'?'pointer':'pen');
    if(key==='e')return paintInk({erase:true});
    if(key==='b'||key==='w'){hint('');show.blank=key==='b'?'black':'white'}
    sync();
  }
  function keyboard(e){
    if(!show){
      if(e.key==='F5'){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat)start(e.shiftKey?'current':'first');
      }
      return;
    }
    e.stopImmediatePropagation();
    if(QA.active())return QA.keyboard(e);
    if(e.target===$('targetTime')&&e.key!=='Escape'){
      if(e.key==='Enter')eventElement(e).blur();
      return;
    }
    e.preventDefault();
    if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
      if(!e.repeat)command({key:e.shiftKey||e.key.toLowerCase()==='y'?'redoink':'undoink'});
      return;
    }
    if(!e.repeat||e.key.startsWith('Arrow'))command({key:e.key,point:show.lastPointer});
  }
  function location(e,r=currentBounds()){
    return [clamp((e.clientX-r.x)/r.width,0,1),clamp((e.clientY-r.y)/r.height,0,1)];
  }
  function point(e){
    if(!show||QA.active())return;
    idlePointer();
    FigureTools.hover(e,show,axisReadout);
    if(!audience()&&!display()&&!show.zoom&&!show.blank&&!show.press){
      if(e.clientY>innerHeight-86||eventElement(e).closest('#showCapsule')){
        root.classList.add('hot');
        clearTimeout(hotTimer);
        hotTimer=setTimeout(()=>root.classList.remove('hot'),2500);
      }else root.classList.remove('hot');
    }
    if(show.blank)return;
    if(show.press?.id===e.pointerId){
      samplePress(e);
      if(show.press?.mode!=='pending')return;
    }
    if(!eventElement(e).closest('#showCurrent,#zoomSheet'))return;
    const xy=show.lastPointer=location(e);
    if(!['laser','spot'].includes(show.tool))return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>command({point:xy}));
  }
  // Clone only once per hold. The original bitmap and vector layers are
  // sampled at display resolution, with no lossy screenshot or canvas copy.
  function projectLens(value){
    show.lens=value;
    lens.hidden=!value;
    if(!value){
      lens.replaceChildren();
      if(show.tool==='laser'&&!show.blank&&!show.lens)dot(show.point);
      return;
    }
    dot(null);
    const source=show.zoom?$('zoomSheet'):requireValue($('showCurrent').firstElementChild);
    if(!(source instanceof HTMLElement))return;
    if(!lens.firstChild){
      const layer=/** @type {HTMLElement} */(source.cloneNode(true));
      layer.inert=true;layer.removeAttribute('id');
      layer.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      if(show.zoom)layer.className='lensZoom';
      lens.append(layer);
    }
    const r=currentBounds(),base=root.getBoundingClientRect();
    const [u,v]=value.xy,mag=value.mag;
    const x=ShowGesture.place(r.x-base.x+r.width*u,base.width),y=ShowGesture.place(r.y-base.y+r.height*v,base.height);
    lens.style.left=x+'px';lens.style.top=y+'px';lens.dataset.mag=String(mag);
    const w=source.offsetWidth,h=source.offsetHeight;
    Object.assign(lens.firstChild.style,{width:w+'px',height:h+'px',position:'absolute',
      transformOrigin:'0 0',left:(110-r.width*mag*u)+'px',top:(110-r.height*mag*v)+'px',
      transform:'scale('+r.width*mag/w+','+r.height*mag/h+')'});
  }
  function moveLens(press){
    if(show?.press!==press||press.mode==='pen')return;
    press.mode='magnifier';
    clearTimeout(press.timer);
    root.classList.remove('hot');
    command({lens:{xy:location(press.last),mag:press.mag}});
  }
  function cancelPress(){
    if(!show?.press)return;
    clearTimeout(show.press.timer);
    clearTimeout(show.press.snapTimer);
    if(show.press.mode==='magnifier')command({lens:null});
    show.press=null;
    idlePointer();
    root.classList.remove('drawing');
  }
  function beginStroke(){
    const press=show?.press;
    if(!press||press.mode!=='pending')return;
    clearTimeout(press.timer);press.mode='pen';
    root.classList.add('drawing');
    command({stroke:{begin:true,points:press.buffer,threshold:1.5*960/currentBounds().width}});
    if(press.last)armSnap(press,press.last);
    press.buffer=[];
  }
  function armSnap(press,v){
    if(press.anchor&&Math.hypot(press.anchor.x-v.clientX,press.anchor.y-v.clientY)<=5)return false;
    press.anchor={x:v.clientX,y:v.clientY};
    press.snapped=false;
    clearTimeout(press.snapTimer);
    press.snapTimer=setTimeout(()=>{
      if(show?.press!==press||press.mode!=='pen')return;
      press.snapped=true;
      command({stroke:{points:[],snap:true}});
    },350);
    return true;
  }
  function samplePress(e){
    const press=show.press,r=currentBounds();
    const coalesced=e.getCoalescedEvents?.();
    const events=coalesced?.length?coalesced:[e];
    press.last={clientX:e.clientX,clientY:e.clientY};
    if(press.mode==='magnifier')return moveLens(press);
    const points=events.map(v=>[...location(v,r),v.timeStamp]);
    if(press.mode==='pen'){
      for(const v of events)armSnap(press,v);
      if(!press.snapped)command({stroke:{points}});
      return;
    }
    press.buffer.push(...points);
    for(const v of events){
      const mode=ShowGesture.next(press.mode,v.timeStamp-press.start,Math.hypot(v.clientX-press.x,v.clientY-press.y));
      if(mode==='pen')return beginStroke();
      if(mode==='magnifier'&&['pointer','laser'].includes(show.tool))return moveLens(press);
    }
  }
  function penDown(e){
    if(!show||e.button!==0||!e.isPrimary)return;
    show.tap=false;
    axisReadout.hidden=true;
    if(show.blank)return;
    cancelPress();
    // Capture on the original target to preserve the browser's double-click
    // count and image hit test while the pointer leaves a small figure.
    e.target.setPointerCapture(e.pointerId);
    show.press={mode:'pending',last:{clientX:e.clientX,clientY:e.clientY},mag:2.5,id:e.pointerId,x:e.clientX,y:e.clientY,start:e.timeStamp,buffer:[[...location(e),e.timeStamp]]};
    if(show.tool==='pen')return beginStroke();
    const press=show.press;
    if(show.tool==='lens')return moveLens(press);
    if(['laser','pointer'].includes(show.tool))press.timer=setTimeout(()=>moveLens(press),ShowGesture.hold);
  }
  function penUp(e){
    if(!show?.press||show.press.id!==e.pointerId)return;
    samplePress(e);
    const press=show.press;
    show.tap=press.mode==='pending'&&e.timeStamp-press.start<ShowGesture.hold;
    cancelPress();
  }
  function click(e){
    if(!show||e.button!==0)return;
    if(!show.tap&&!show.blank)return;
    show.tap=false;
    if(show.blank)return command({key:'ArrowRight'});
    if(show.zoom){
      if(!eventElement(e).closest('#zoomSheet')||show.tool==='pointer')command({zoom:null});
      return;
    }
    if(show.tool==='pen')return;
    const slot=eventElement(e).closest('.slot');
    if(slot?.querySelector('img')){
      if(show.tool==='pointer'||e.detail>=2)command({zoom:slot.dataset.node});
      return;
    }
    command({key:'ArrowRight'});
  }
  function tick(){
    const s=show;
    if(!s||!display())return;
    $('presentClock').textContent=new Date().toLocaleTimeString('zh-CN',{hour12:false});
    const seconds=Math.floor(((s.pause||performance.now())-s.start)/1000);
    const target=60*Number($('targetTime').value);
    const delta=target?Math.round(target-seconds):seconds;
    const value=Math.abs(delta);
    $('elapsed').textContent=(delta<0?'−':'')+[Math.floor(value/60),value%60].map(n=>String(n).padStart(2,'0')).join(':');
    $('elapsed').classList.toggle('over',delta<0);
    $('timerLabel').textContent=target?'倒计时':'已讲';
  }
  function pause(){
    if(show.pause){show.start+=performance.now()-show.pause;show.pause=0}
    else show.pause=performance.now();
    $('pauseTime').textContent=show.pause?'继续':'暂停';
    tick();
  }
  function reset(){
    show.start=performance.now();show.pause=0;
    $('pauseTime').textContent='暂停';tick();
  }
  function resizeNotes(step){
    show.font=clamp(show.font+step,16,48);
    $('showNotes').style.fontSize=show.font+'px';
  }
  function construct(){
    FigureSuite.onPresent=value=>command({compare:value});
    if(root)return;
    root=element(document.body,'div');
    root.id='presentation';
    root.hidden=true;
    root.innerHTML='<div class="speakerTop">'+
      '<div class="clockPanel"><b id="presentClock"></b><span id="timerLabel"></span><b id="elapsed"></b></div>'+
      '<label>目标时长 <input id="targetTime" min="0" max="600" step="1" type="number" value="0" title="0 为正计时"> 分钟</label>'+
      '<button id="pauseTime">暂停</button><button id="resetTime">重置</button><span id="presentBlank"></span>'+
      '<button id="swapScreen">互换主副屏</button><button id="audienceMode">观众视图</button><button id="endShow">结束放映</button></div>'+
      '<div class="showStage" id="showCurrent"></div><div id="nextPanel"><div id="showNextTitle"></div><div class="showStage" id="showNext"></div></div>'+
      '<div class="notesPanel"><div>演讲者备注<button id="notesSmaller">A−</button><button id="notesLarger">A＋</button></div><div id="showNotes"></div></div>'+
      '<div class="speakerBottom"><button id="presentBack" aria-label="上一页"></button><b id="presentCount"></b><button id="presentForward" aria-label="下一页"></button><span id="presentJump"></span><button id="answerSearch">答疑 Q</button><button id="previousJump" title="返回刚才页 Backspace">返回刚才页</button><button id="presentSpot">聚光灯 L</button><button id="presentLaser">激光笔</button><button id="presentPen">红笔 P</button><button id="presentLens">放大镜</button><button id="presentGrid">总览 G</button><button id="blackout">黑屏 B</button><button id="whiteout">白屏 W</button></div>'+
      '<div id="spotMask" hidden></div><div id="showZoom" hidden><div id="zoomSheet"></div></div><svg id="showInk" preserveAspectRatio="none"></svg><div id="presentHint"></div><i id="laser" hidden></i><div id="blankView" hidden></div>'+
      '<div id="showCapsule"><b id="showCount"></b><span id="showJump"></span><button id="showQA">答疑 Q</button><button id="showSpot">聚光灯 L</button><button id="showLaser">激光笔</button><button id="showPen">红笔</button><button id="showLens">放大镜</button><button id="showGrid">总览 G</button><button id="speakerMode">演讲者视图</button><button id="quitShow">退出</button></div>'+
      '<div id="showDigits"></div>';
    lens=element(root,'div','stageLens');lens.hidden=true;
    endPrompt=element(root,'div','showEnd');endPrompt.hidden=true;
    element(endPrompt,'strong').id='endTitle';
    button(endPrompt,'endBackup','查看备用页','查看备用页',()=>jump(show.backup[0]));
    button(endPrompt,'','结束放映','结束放映',stop);
    button(endPrompt,'','留在本页','留在本页',()=>{endPrompt.hidden=true});
    iconText($('presentBack'),'back');iconText($('presentForward'),'right');
    for(const [id,key] of Object.entries({showLens:'lens',presentLens:'lens',showGrid:'g',presentGrid:'g',presentBack:'ArrowLeft',presentForward:'ArrowRight',presentLaser:'cycle',showLaser:'cycle',answerSearch:'q',showQA:'q',previousJump:'Backspace',showSpot:'l',presentSpot:'l',showPen:'p',presentPen:'p',blackout:'b',whiteout:'w'}))
      $(id).onclick=()=>command({key});
    $('showCurrent').onclick=$('showZoom').onclick=$('blankView').onclick=click;
    for(const el of [$('showCurrent'),$('showZoom')]){
      el.onpointerdown=penDown;
      el.onpointerup=penUp;
      el.onlostpointercapture=el.onpointercancel=e=>{if(show?.press?.id===e.pointerId)cancelPress()};
    }
    window.addEventListener('blur',cancelPress);
    const step=wheelNavigator();
    root.addEventListener('wheel',e=>{
      if(!show||QA.active()||eventElement(e).closest('.notesPanel,.jumpList,input'))return;
      e.preventDefault();
      const delta=wheelPixels(e);
      if(show.press?.mode==='magnifier'){
        show.press.mag=ShowGesture.scale(show.press.mag,delta);
        return moveLens(show.press);
      }
      if(show.press||show.blank)return;
      if(show.tool==='spot')return command({spotDelta:delta});
      if(show.zoom)return command({zoomDelta:delta});
      const dir=step(delta);
      if(dir)command({key:dir>0?'PageDown':'PageUp'});
    },{passive:false});
    root.oncontextmenu=e=>{
      e.preventDefault();e.stopPropagation();
      if(show)command({key:'cycle',point:location(e)});
    };
    $('quitShow').onclick=$('endShow').onclick=stop;
    $('speakerMode').onclick=$('audienceMode').onclick=switchView;
    $('pauseTime').onclick=pause;
    $('resetTime').onclick=reset;
    $('targetTime').oninput=tick;
    $('targetTime').onchange=()=>{
      $('targetTime').value=String(clamp(Math.round(Number($('targetTime').value)),0,600));
      tick();
    };
    $('notesSmaller').onclick=()=>resizeNotes(-2);
    $('notesLarger').onclick=()=>resizeNotes(2);
    $('swapScreen').onclick=()=>host.screen('swap');
    axisReadout=element(root,'div','axisReadout');
    axisReadout.hidden=true;
    root.addEventListener('pointerleave',()=>axisReadout.hidden=true);
    root.onpointermove=point;
    const observer=new ResizeObserver(()=>{
      if(!show)return;
      fitSheet($('showCurrent'));fitSheet($('showNext'));
      sizeZoom();layoutOverlays();
      if(show.lens)projectLens(show.lens);
    });
    observer.observe($('showCurrent'));
    observer.observe($('showNext'));
  }
  function setup(mode,index){
    construct();
    const body=[],backup=[];
    for(const i of VariantOrder.indices(project))(project.slides[i].isBackup?backup:body).push(i);
    show={index,step:0,history:[],radius:90,body,backup,returnPage:project.slides[index].isBackup?body.at(-1):index,
      digits:'',point:[.5,.5],tool:'pointer',zoom:null,ink:new Map(),inkHistory:createInkHistory(),blank:'',font:24,
      dual:mode==='dual',speaker:['presenter','dual'].includes(mode)};
    jumpMenus();
    root.hidden=false;idlePointer();
    root.classList.toggle('speaker',display());
    root.classList.toggle('audienceOnly',audience());
    $('audienceMode').hidden=dual();
    $('swapScreen').hidden=!dual();
    $('laser').last=null;
    document.body.classList.add('presenting');
    reset();resizeNotes(0);
    if(!audience())timer=setInterval(tick,250);
    render();
    sync();
  }
  async function start(mode='current'){
    if(show||!host.idle()||!document.body.dataset.ready)return;
    if(typeof closeEfficiency==='function')closeEfficiency();
    if($('overview')?.matches(':popover-open'))toggleTableOverview();
    endAnnotations();
    if(cropping)finishCrop(true);
    if(preview)togglePreview();
    for(const p of document.querySelectorAll(':popover-open'))p.hidePopover();
    activeElement().blur();
    clearEditing();
    const order=VariantOrder.indices(project);
    if(!textFits(order.map(i=>pages[i])))return;
    const index=mode==='first'?(order.find(i=>!project.slides[i].isBackup)??-1):current;
    if(index<0)return message('全部是备用页，请从当前页放映。');
    setup(mode,index);
    if(!host.desktop){
      try{await root.requestFullscreen({navigationUI:'hide'})}catch{/* In-window fallback when a browser denies fullscreen. */}
      return;
    }
    try{
      await host.screen('start');
      if(mode==='dual'&&dual()){
        const clean={...project,slides:project.slides.map(({notes,...page})=>page)};
        const ok=await host.screen('dual',{index,doc:TabStore.encode(clean)});
        if(!ok&&dual())remote('projectorClosed');
      }
    }catch{await stop();message('无法启动放映，请检查显示器设置。')}
  }
  function remote(type,data){
    if(!show)return;
    if(type==='input')return command(data);
    if(type==='projectorClosed'){
      show.dual=false;
      $('swapScreen').hidden=true;$('audienceMode').hidden=false;
      $('presentBlank').textContent='投影已断开';
    }
  }
  async function audienceStart(api){
    remoteApi=api;
    try{
      const {index,doc}=await api.audience('load');
      project=TabStore.decode(doc);
      current=index;
      redraw();
      setup('audience',index);
      api.onEvent((type,data)=>{
        if(type!=='state')return;
        if('lens' in data)return projectLens(data.lens);
        if(data.compare)return FigureSuite.projectSplit(data.compare);
        if(data.stroke)return paintInk(data.stroke);
        if(data.ink){show.ink=new Map(data.ink);layoutOverlays();return}
        if(!('index' in data)){
          show.point=data.point;
          if(show.tool==='spot')QA.spot(root,show,currentBounds());else dot(show.blank?null:show.point);
          return;
        }
        const change=show.index!==data.index,zoomChanged=show.zoom!==data.zoom;
        Object.assign(show,data);
        if(change)render();
        else if(zoomChanged)renderZoom();
        else if(show.zoom){sizeZoom();layoutOverlays()}
        if(!change)updateReveal();
        sync();
      });
      await document.fonts.ready;
      await Promise.all([...$('showCurrent').querySelectorAll('img')].map(img=>img.decode()));
      document.body.dataset.ready='true';
      await api.audience('ready');
    }catch{await api.audience('failed')}
  }
  function bind(){
    const primary=$('preview');
    requireValue(primary.lastElementChild).textContent='放映';
    primary.title='从当前页放映 Shift+F5';
    primary.onclick=()=>start('current');
    const {menu,trigger}=splitControl(primary,'showMenu','放映选项');
    primary.oncontextmenu=e=>{e.preventDefault();trigger.click()};
    for(const [mode,text] of [['first','从头放映　F5'],['current','从当前页放映　Shift+F5'],['presenter','演讲者排练视图'],['dual','双屏放映']]){
      const cmd=button(menu,'',text,text,()=>{menu.hidePopover();start(mode)});
      cmd.dataset.show=mode;
      if(mode==='dual'){
        cmd.hidden=true;
        trigger.addEventListener('click',async()=>{
          if(host.desktop)cmd.hidden=!await host.screen('available');
        });
      }
    }
    button(menu,'showPreflight','放映前检查','放映前检查…',()=>{menu.hidePopover();QA.preflight()});
    window.addEventListener('keydown',keyboard,true);
    document.addEventListener('fullscreenchange',()=>{
      if(!show||host.desktop||document.fullscreenElement)return;
      if(show.zoom)zoom(null);
      else if(!show.zoomClosed||performance.now()-show.zoomClosed>300)stop();
    });
  }
  return {start,stop,remote,audience:audienceStart,bind,active:()=>!!show};
})();
function startShow(mode){return Present.start(mode)}
function isPresenting(){return Present.active()}
function bindPresent(){Present.bind()}
function splitControl(primary,id,label){
  const wrap=element(primary.parentElement,'div','splitControl');
  primary.before(wrap);wrap.append(primary);
  const menu=element(document.body,'div','outputMenu editOnly');
  menu.popover='auto';menu.id=id+'Panel';
  const trigger=button(wrap,id,label,'',()=>{
    const r=trigger.getBoundingClientRect();
    menu.style.top=r.bottom+6+'px';menu.style.right=Math.max(4,innerWidth-r.right)+'px';
    menu.togglePopover();
  });
  iconText(trigger,'down');
  return {menu,trigger};
}
