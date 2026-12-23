'use strict';
const presets=[
 ['bright','明亮','007AFF 00B785 FF8A00 9252F5 FF375F 009FCB'],
 ['coast','海岸','006EE6 00AD9F FF7733 5856D6 F14267 00A4DB'],
 ['aurora','极光','5355EA 00A8CC 19B36B C23AE4 FF426F F78400'],
 ['sunset','日落','FF6337 ED377B F4A400 8544E0 008DDE 00A783'],
 ['projector','投影','005DCF 008765 DA6400 7336C9 D82146 007A9E'],
 ['mono-blue','单色蓝','007AFF 007AFF 007AFF 007AFF 007AFF 007AFF']
].map(([id,label,raw])=>({id,label,palette:raw.split(' ').map(c=>'#'+c)}));
let globalMode=false;
const colorOf=c=>c.customColor||project.theme.palette[c.slot];
function tooLight(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255);
  return .21*r+.72*g+.07*b>.82;
}
const targets=()=>pageAccent(slide())?[pageAccent(slide())]:cardTargets().map(c=>c.accent).filter(Boolean);
const paletteBindings=()=>project.slides.flatMap(s=>[pageAccent(s),...allCards(s).map(c=>c.accent)]).filter(Boolean);
function syncColor(){
  const selected=targets()[0];

  $('themeWheel').refresh?.();
  $('custom').hidden=!selected;
  if(!selected)$('custom').open=false;
  $('scope').hidden=picked.length>1;
  if(picked.length>1)globalMode=false;
  $('slotLabel').textContent=selected?'主题色 '+(selected.slot+1):'整套配色';
  if(!selected) return;
  $('single').setAttribute('aria-pressed',String(!globalMode));
  $('global').setAttribute('aria-pressed',String(globalMode));
  const color=globalMode?project.theme.palette[selected.slot]:colorOf(selected);
  $('picker').value=color;
  $('hex').value=color;
  $('follow').disabled=!targets().some(a=>a.customColor);
  project.theme.palette.forEach((c,i)=>{
    const b=/** @type {HTMLElement} */($('swatches').children[i])||button($('swatches'),'',c,'',()=>applyColor(project.theme.palette[i]));
    if(b.dataset.hex!==c){
      b.dataset.hex=c;b.title=c;b.setAttribute('aria-label',c);
      b.style.background=c;
    }
    b.setAttribute('aria-pressed',String(project.theme.palette.indexOf(color)===i));
  });
  const count=paletteBindings().filter(c=>c.slot===selected.slot && (!c.customColor || c===selected)).length;
  $('colorHint').classList.toggle('warn',tooLight(color));
  $('colorHint').textContent=(globalMode?'将联动 '+count+' 张便签（含当前便签）。':selected.customColor?'当前便签已单独设色。':'当前便签跟随主题。')+
    (tooLight(color)?'这个颜色在白底上偏浅，投影时可能不易看清。':'');
}
function repaintColors(all=true,live=false){
  (all?pages:[pages[current]]).forEach(page=>{
    page.style.setProperty('--org-color',project.theme.palette[0]);
    page.style.setProperty('--accent',surfaceAccent(project.theme,project.theme.palette[0]));
    for(const el of page.querySelectorAll('.card')){
      const color=paperSurface(el,byCard(el),project.slides[page.dataset.index],project.theme);
      const stripe=el.querySelector('.stripe');if(stripe)stripe.style.background=color;
    }
    refreshAnnotations(page);
    drawProgress(page,project.slides[page.dataset.index],project);
    const stripe=page.querySelector('.thankLine');
    if(stripe)stripe.style.background=surfaceAccent(project.theme,colorOf(pageAccent(project.slides[page.dataset.index])));
    if(!live)changed(page);
  });
  syncColor();syncArrange();updateLayoutPanel();
  syncTools();
}
function applyColor(value,key=''){
  const code=value.trim().replace(/^#/,'').toUpperCase();
  if(!/^[A-F0-9]{6}$/.test(code)){
    message('请输入六位 HEX 色值，例如 #007AFF。');
    return syncColor();
  }
  record(key,'调整彩线颜色');
  if(!globalMode)for(const c of cardTargets())HumanEdits.mark(c,'style');
  const color='#'+code;
  for(const a of targets()){
    if(globalMode){
      project.theme.palette[a.slot]=color;
      project.theme.presetId='custom';
      delete a.customColor;
    }else if(color===project.theme.palette[a.slot]) delete a.customColor;
    else a.customColor=color;
  }
  repaintColors(globalMode);
}
function applyPreset(i,key=''){
  const p=presets[i];
  if(!p)return;
  if(project.theme.presetId===p.id&&!paletteBindings().some(a=>a.customColor))return;
  record(key,'切换彩线配色');
  project.theme={...project.theme,presetId:p.id,palette:[...p.palette]};
  for(const a of paletteBindings())delete a.customColor;
  repaintColors();
  message('已应用「'+p.label+'」，可撤销');
}
function bindThemeWheel(){
  const wheel=$('themeWheel'),track=$('themeRows'),step=34;
  // Five recycled rows cover the two partially visible neighbors, including
  // the wrap between the last and first theme. Position is in row units.
  const rows=Array.from({length:5},()=>{
    const row=element(track,'div','themeRow');
    element(row,'span');element(row,'span','dots');
    return row;
  });
  let themes=[],position=0,frame,active=false,committed;
  const mod=(n,m=themes.length)=>(n%m+m)%m;
  function render(pos){
    position=pos;
    const mid=Math.round(pos);
    const label=themes[mod(mid)].label;
    wheel.setAttribute('aria-valuenow',String(mod(mid)+1));
    wheel.setAttribute('aria-valuetext',label);
    for(let n=mid-2;n<=mid+2;n++){
      const row=rows[mod(n,rows.length)],p=themes[mod(n)];
      if(row.dataset.id!==p.id||row.theme!==p){
        row.dataset.id=p.id;row.theme=p;
        row.firstChild.textContent=p.label;
        const dots=row.lastChild;
        dots.replaceChildren();
        for(const color of p.palette)element(dots,'i').style.background=color;
      }
      const dist=Math.min(1,Math.abs(n-pos));
      row.style.transform='translateY('+step*(n-pos)+'px) scale('+(1-dist*.07)+')';
      row.style.filter=dist?'saturate('+(1-dist*.3)+')':'';
      row.toggleAttribute('data-center',n===mid);
    }
  }
  wheel.refresh=()=>{
    const {palette,presetId}=project.theme;
    const id=presetId+palette.join('');
    if(active||committed===id)return;
    committed=id;
    const i=presets.findIndex(p=>p.id===presetId);
    themes=i<0?[...presets,{id:'custom',label:'自定义',palette}]:presets;
    wheel.setAttribute('aria-valuemax',String(themes.length));
    render(i<0?presets.length:i);
  };
  function begin(){
    cancelAnimationFrame(frame);
    active=true;wheel.classList.add('spinning');
  }
  function finish(){
    active=false;wheel.classList.remove('spinning');
    committed=null;wheel.refresh();
    wheel.dispatchEvent(new Event('wheelsettled'));
  }
  function settle(dest,key=''){
    const start=performance.now(),from=position;
    const i=mod(dest);
    if(i<presets.length&&project.theme.presetId!==themes[i].id)applyPreset(i,key);
    const expected=project.theme;
    function move(now){
      const t=clamp((now-start)/180,0,1);
      if(t===1||expected!==project.theme)return finish();
      render(from+(dest-from)*(1-(1-t)**3*(1-1.65*t)));
      frame=requestAnimationFrame(move);
    }
    if(prefersReduced())finish();else frame=requestAnimationFrame(move);
  }
  const prefersReduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Only substitute the preview palette during the synchronous render.
  // Never let snapshots, saves or transfers see a partially edited document.
  function previewTheme(i){
    const original=project.theme,custom=paletteBindings().filter(a=>a.customColor).map(a=>[a,a.customColor]);
    try{
      if(i>=0&&i<presets.length&&presets[i].id!==original.presetId){
        const p=presets[i];project.theme={...project.theme,presetId:p.id,palette:p.palette};
        for(const [a] of custom)delete a.customColor;
      }
      repaintColors(true,true);
    }finally{
      project.theme=original;
      for(const [a,c] of custom)a.customColor=c;
    }
  }
  function advance(dir,key){
    const i=themes.findIndex(p=>p.id===project.theme.presetId);
    begin();
    const mid=Math.round(position);
    const target=i<0?themes.length-1:i;
    const delta=mod(target-mid);
    settle(mid+(delta>themes.length/2?delta-themes.length:delta)+dir,key);
  }
  wheel.onpointerdown=e=>{
    if(e.button||dragging||!e.isPrimary)return;
    e.preventDefault();begin();
    const id=e.pointerId,from=position,doc=project;
    const clickDelta=Math.round((e.clientY-wheel.getBoundingClientRect().top-51)/step);
    let moved=false,pos=from,chosen=null;
    wheel.setPointerCapture(id);
    const abort=new AbortController(),opts={signal:abort.signal};
    function draw(){
      if(doc!==project)return;
      render(pos);
      const i=mod(Math.round(pos));
      if(chosen!==i){chosen=i;previewTheme(i)}
    }
    function move(ev){
      if(ev.pointerId!==id)return;
      const dy=ev.clientY-e.clientY;
      if(!moved&&Math.abs(dy)<4)return;
      moved=dragging=true;
      pos=from-dy/step;
      cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);
    }
    function end(ev){
      if(ev.pointerId!=null&&ev.pointerId!==id)return;
      abort.abort();
      const commit=ev.type==='pointerup';
      if(commit)move(ev);
      cancelAnimationFrame(frame);dragging=false;
      if(wheel.hasPointerCapture(id))wheel.releasePointerCapture(id);
      if(doc!==project)return finish();
      if(!commit){previewTheme(-1);return finish()}
      if(!moved)return advance(clickDelta);
      draw();
      settle(Math.round(pos));
    }
    wheel.addEventListener('pointermove',move,opts);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])wheel.addEventListener(type,end,opts);
    window.addEventListener('blur',end,opts);
    window.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.stopImmediatePropagation();end(ev)}},{capture:true,...opts});
  };
  wheel.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown'].includes(e.key)||dragging)return;
    e.preventDefault();e.stopPropagation();advance(e.key==='ArrowUp'?-1:1,'theme-wheel');
  };
  let last=-Infinity;
  wheel.addEventListener('wheel',e=>{
    if(e.ctrlKey||!e.deltaY)return;
    e.preventDefault();
    if(dragging||performance.now()-last<90)return;
    last=performance.now();advance(Math.sign(e.deltaY),'theme-wheel');
  },{passive:false});
}
function setAccentVisibility(scope,checked){
  if(cropping)finishCrop(true);
  const cards=Object.values(slide().cards);
  const before=new Map();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    for(const c of cards)for(const b of [c.step,c.title])if(b)before.set(b,b.rect.x);
  }
  record('',scope==='deck'?'调整全稿彩线显隐':scope==='page'?'调整本页彩线显隐':'调整彩线显隐');
  if(scope==='deck')project.theme.hideAllAccents=checked;
  else if(scope==='page')slide().hideAccents=checked;
  else for(const a of targets())a.visible=checked;
  paint(current);
  if(scope==='deck')pages.forEach((page,i)=>{if(i!==current&&!page.deferred)paint(i)});
  // Animate only the editor's new header nodes. Print, cloned thumbnails
  // and presentation snapshots use the final logical coordinates immediately.
  for(const [b,x] of before){
    if(x===b.rect.x)continue;
    nodeEl(b)?.animate([{transform:'translateX('+(x-b.rect.x)+'pt)'},{transform:'none'}],
      {duration:160,easing:'ease-out'});
  }
}
function bindColors(){
  bindThemeWheel();
  $('stripeOn').onchange=e=>setAccentVisibility('card',eventChecked(e));
  $('hideAccents').onchange=e=>setAccentVisibility('page',eventChecked(e));
  $('hideAllAccents').onchange=e=>setAccentVisibility('deck',eventChecked(e));
  $('single').onclick=()=>{globalMode=false;syncColor()};
  $('global').onclick=()=>{globalMode=true;syncColor()};
  $('picker').oninput=e=>applyColor(eventInput(e).value,'picker-'+(owner||selected)?.id);
  $('hex').onchange=e=>applyColor(eventInput(e).value);
  $('hex').onkeydown=e=>{if(e.key==='Enter') eventElement(e).blur()};
  $('follow').onclick=()=>{
    record('','恢复主题色');
    for(const a of targets())delete a.customColor;
    globalMode=false;
    repaintColors(false);
  };
}
