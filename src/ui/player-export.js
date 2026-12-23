'use strict';
function outlineLabels(indices){
  return indices.map(i=>{
    const s=project.slides[i];
    const title=s.elements.find(n=>['cover-title','page-title','thanks-title','section-title'].includes(n.role));
    const text=plain(title?.doc)||slideTitle(s);
    return {title:DataBinding.expand(text,project.dataBindings||{}).replace(/\s+/g,' ').trim(),section:s.sourceTemplate==='section-divider'};
  });
}

const PlayerExport=(()=>{
  async function html(indices=VariantOrder.indices(project)){
    await host.hydrate();
    const draft=Privacy.subset(project,indices.map(i=>project.slides[i]));
    delete draft.activeVariantId;delete draft.variants;
    const copy=await PublicCopy.clean(archive.pack(draft).toBase64());
    const {doc}=await archive.open(Uint8Array.fromBase64(copy.encoded));
    return standaloneSlides(doc);
  }
  function bind(api,hide){
    for(const id of /** @type {const} */(['exportPlayer','extractAssets'])){
      $(id).onclick=e=>{
        hide();closeEfficiency();
        activeElement().blur();clearEditing();
        host.run(async()=>{
          await host.hydrate();
          const options=host.exportOptions(e.shiftKey);
          if(id==='exportPlayer'){
            message('正在生成脱敏放映包…');
            const body=await html();
            if(api){if(!await api.player(new TextEncoder().encode(body),options))return message('已取消导出。')}
            else downloadBlob(new Blob([body],{type:'text/html;charset=utf-8'}),'NoteSlide_present.html');
            message('已导出独立放映包，不含备注或备用页。');
          }else{
            const name=(host.sourcePath()?.split(/[\\/]/).pop()?.replace(/\.noteslide$/i,'')||project.meta.title||'演示文稿').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80);
            const doc=DataBinding.materialize(structuredClone(project));
            const parts=collectMaterials(doc,storage.source,slideTitle);
            if(api){if(!await api.extractAssets(parts,options))return message('已取消提取。')}
            else downloadBlob(new Blob([fflate.zipSync(parts,{level:0})],{type:'application/zip'}),name+'_资产.zip');
            message('已提取工程原始资产，包含备用页内容。');
          }
        });
      };
    }
  }
  return {html,bind};
})();

// Render the sanitized document offscreen. Only the painted sheets travel to
// the player. The editing session, original image URLs and archive stay here.
async function standaloneSlides(doc){
  const area=element(document.body,'div');
  Object.assign(area.style,{position:'fixed',left:'-100000px',top:'0',pointerEvents:'none'});
  area.inert=true;
  try{
    const sheets=doc.slides.map((s,i)=>{
      const page=element(area,'article','sheet active');
      render(page,s,i,doc);
      if(doc.defaultRevealEnabled||s.revealEnabled){
        const cards=Object.values(s.cards).sort((a,b)=>Number(a.variant==='banner')-Number(b.variant==='banner')||a.rect.y-b.rect.y||a.rect.x-b.rect.x);
        cards.forEach((c,j)=>{
          const step=String(c.revealStep??j+1);
          nodeEl(c).dataset.step=step;
          for(const el of page.querySelectorAll('[data-parent-card]'))if(el.dataset.parentCard===c.id)el.dataset.step=step;
        });
      }
      return page;
    });
    await Promise.all([...area.querySelectorAll('img')].map(img=>img.decode()));
    await document.fonts.ready;
    for(const page of sheets){
      AutoFit.fitPage(page);
      page.querySelectorAll('.editOnly,.badge,.emptyImage,.photoBar,.placeholder,.ratioTip,.logoGuide,[hidden],button,script,iframe,object,embed,style').forEach(el=>el.remove());
      page.querySelectorAll('*').forEach(el=>{
        for(const name of el.getAttributeNames()){
          if(/^(?:on|title$|contenteditable$|tabindex$|aria-label$|draggable$|spellcheck$|alt$|data-(?:node|card|parent-card|placeholder|asset|compare|id|source|filename)$)/i.test(name))el.removeAttribute(name);
          if(/^(?:src|href|xlink:href)$/i.test(name)&&!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,|^#/.test(el.getAttribute(name)||''))throw Error('放映包无法引用外部资源');
        }
      });
    }
    const css=globalThis.cliStyleSheet||(host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(el=>el.textContent).join('\n'));
    const subset=playerStyles(css,area);
    const runtime=/* ink-runtime */"";
    const script=runtime+'\n;('+standaloneRuntime.toString()+')();';
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(script))).toBase64();
    return playerDocument(sheets.map(page=>page.outerHTML),subset+playerChrome,script)
      .replace("script-src 'unsafe-inline'","script-src 'sha256-"+hash+"'");
  }finally{area.remove()}
}
function playerStyles(css,area){
  // Keep KaTeX fonts and the subset of CSS selectors actually used by slides.
  const math=area.querySelector('.katex');
  const sheet=new CSSStyleSheet(),active=[];
  sheet.replaceSync(css.replace(/@font-face\s*\{[^}]+\}/gi,rule=>math&&/KaTeX/i.test(rule)?rule:''));
  for(const rule of sheet.cssRules){
    if(rule instanceof CSSFontFaceRule){active.push(rule.cssText);continue}
    if(!(rule instanceof CSSStyleRule))continue;
    const selector=rule.selectorText.replace(/::?(before|after)/g,'');
    if(selector===':root'||area.querySelector(selector))active.push(rule.cssText);
  }
  return active.join('\n');
}
const playerChrome='html,body{margin:0;width:100%;height:100%;background:#0a0a0c;overflow:hidden;user-select:none;touch-action:none}*{box-sizing:border-box}'+
  '#screen{position:absolute;left:50%;top:50%;width:1280px;height:720px;transform-origin:0 0}#screen>.sheet{position:absolute;inset:0;overflow:hidden}'+
  '[hidden]{display:none!important}.sheet .slot{cursor:zoom-in}.sheet .slot *{pointer-events:none}.sheet [data-step]{transition:opacity .15s}.sheet .waiting{opacity:0;pointer-events:none}'+
  '#controls{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);background:#232327eb;display:flex;gap:6px;align-items:center;border-radius:18px;color:white;padding:6px 12px;font:14px system-ui;z-index:60;opacity:0;transition:opacity .18s;white-space:nowrap}'+
  '#controls button{background:transparent;border:none;color:inherit;padding:8px;border-radius:10px;cursor:pointer;font:inherit}#controls button:hover,#controls button.on{background:#007aff}#controls:hover,#controls.visible{opacity:1}'+
  '#overview{position:fixed;inset:0;overflow:auto;background:#18181b;padding:3vw;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,96%),1fr));gap:24px;align-content:start;z-index:80}'+
  '#overview section{position:relative;overflow:hidden;aspect-ratio:16/9;border-radius:12px;cursor:pointer}#overview .sheet{transform-origin:0 0;pointer-events:none}#overview section:hover{outline:3px solid #0af}#overview b{position:absolute;bottom:8px;left:8px;padding:4px 10px;color:white;background:#161619cc;border-radius:12px}'+
  '#screen .ink{z-index:50;position:absolute;inset:0;width:100%;height:100%;pointer-events:none}#screen .zoomed{position:absolute;inset:0;background:#070708ed;z-index:45;overflow:hidden}'+
  '#halo,#lens{position:fixed;pointer-events:none;border-radius:50%;z-index:55;transform:translate(-50%,-50%)}#lens{width:238px;height:238px;overflow:hidden;border:2px solid white;box-shadow:0 4px 32px #0006}#lens>div{position:absolute;transform-origin:0 0;width:1280px;height:720px}';

// Serialized as a standalone function. InkStroke is the only shared runtime.
function standaloneRuntime(){
  const get=id=>/** @type {HTMLElement} */(document.getElementById(id));
  const screen=get('screen'),controls=get('controls'),sheets=Array.from(screen.children);
  const create=(id,parent=document.body,tag='div')=>{
    const el=document.createElement(tag);el.id=id;parent.append(el);return el;
  };
  const halo=create('halo'),lens=create('lens'),overview=create('overview');
  const svg=()=>document.createElementNS('http://www.w3.org/2000/svg','svg');
  const ink=svg();ink.classList.add('ink');ink.setAttribute('viewBox','0 0 960 540');screen.append(ink);
  let index=0,step=0,mode='',radius=125,scale=1,idle,zoom,press,zoomLevel=2.5,lastWheel=-500;
  const stacks=sheets.map(()=>({paths:/** @type {string[]} */([]),redo:/** @type {string[]} */([])}));
  const states=sheets.map(el=>[...new Set([...el.querySelectorAll('[data-step]')].map(n=>Number(n.getAttribute('data-step'))).filter(v=>v>0))].sort((a,b)=>a-b));
  overview.hidden=halo.hidden=lens.hidden=true;
  const fit=()=>{
    scale=Math.min(innerWidth/1280,innerHeight/720);
    screen.style.transform='scale('+scale+') translate(-50%,-50%)';
    for(const el of overview.children)/** @type {HTMLElement} */(el.firstElementChild).style.transform='scale('+el.clientWidth/1280+')';
  };
  function hint(){
    controls.classList.add('visible');clearTimeout(idle);
    idle=setTimeout(()=>controls.classList.remove('visible'),1800);
  }
  const stack=()=>stacks[index];
  function paint(current=''){
    ink.replaceChildren();
    for(const path of [...stack().paths,current]){
      if(!path)continue;
      const el=document.createElementNS(ink.namespaceURI,'path');
      el.setAttribute('d',path);el.setAttribute('fill','#ff3025');el.setAttribute('fill-rule','evenodd');ink.append(el);
    }
  }
  function renderPage(){
    sheets.forEach((sheet,i)=>sheet.toggleAttribute('hidden',i!==index));
    for(const el of sheets[index].querySelectorAll('[data-step]'))el.classList.toggle('waiting',Number(el.getAttribute('data-step'))>(states[index][step-1]||0));
    get('count').textContent=(index+1)+' / '+sheets.length;paint();
  }
  function go(delta){
    if(press||zoom||!overview.hidden)return;
    const next=step+delta;
    if(next>=0&&next<=states[index].length)step=next;
    else if(sheets[index+delta]){index+=delta;step=delta<0?states[index].length:0}
    else return hint();
    renderPage();
  }
  function grid(){
    if(press)return;
    if(!overview.hidden){overview.hidden=true;overview.replaceChildren();return}
    closeZoom();overview.hidden=false;halo.hidden=true;
    sheets.forEach((sheet,i)=>{
      const tile=create('tile'+i,overview,'section');
      const copy=/** @type {HTMLElement} */(sheet.cloneNode(true));copy.hidden=false;
      copy.querySelectorAll('.waiting').forEach(e=>e.classList.remove('waiting'));tile.append(copy);
      create('number'+i,tile,'b').textContent=String(i+1);
      tile.onclick=()=>{index=i;step=0;grid();renderPage()};
    });
    fit();
  }
  function toggle(name){
    mode=mode===name?'':name;
    for(const key of ['spot','laser'])get(key).classList.toggle('on',mode===key);
    halo.hidden=true;hint();
  }
  function closeZoom(){zoom?.remove();zoom=null}
  function magnify(slot){
    zoom=create('zoom',screen);zoom.className='zoomed';
    const copy=slot.cloneNode(true),w=slot.offsetWidth,h=slot.offsetHeight;
    Object.assign(copy.style,{position:'absolute',left:'50%',top:'50%',width:w+'px',height:h+'px',transform:'translate(-50%,-50%) scale('+Math.min(1178/w,662/h)+')'});
    zoom.append(copy);
  }
  function pos(e){
    const r=screen.getBoundingClientRect();
    return [(e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height,performance.now()];
  }
  function place(e){
    const x=e.clientX,y=e.clientY;
    halo.hidden=!mode||!lens.hidden||!overview.hidden;
    const spot=mode==='spot',size=(spot?radius*2:14)+'px';
    Object.assign(halo.style,{left:x+'px',top:y+'px',width:size,height:size,background:spot?'transparent':'#ff2626',
      boxShadow:spot?'0 0 0 200vmax #000a':'0 0 0 2px #fff,0 0 14px 6px #ff322a88'});
    if(lens.hidden)return;
    const p=pos(e),k=scale*zoomLevel;
    lens.style.left=x+'px';lens.style.top=y+'px';
    /** @type {HTMLElement} */(lens.firstElementChild).style.transform='translate('+(117-k*p[0]*1280)+'px,'+(117-k*p[1]*720)+'px) scale('+k+')';
  }
  function update(snap){
    if(!press?.draw)return;
    press.d=InkStroke.render(press.points,540,1.5/scale,snap).d;
    paint(press.d);
  }
  document.onpointerdown=e=>{
    if(!(e.target instanceof Element)||e.button||press||!overview.hidden||controls.contains(e.target))return;
    document.body.setPointerCapture(e.pointerId);
    press=/** @type {any} */({id:e.pointerId,x:e.clientX,y:e.clientY,slot:e.target.closest('.slot'),points:[pos(e)],time:performance.now()});
    press.timer=setTimeout(()=>{
      if(!press||press.draw)return;
      const view=create('lensView',lens);
      view.append((zoom||sheets[index]).cloneNode(true),ink.cloneNode(true));
      lens.hidden=false;place(e);
    },400);
  };
  document.onpointermove=e=>{
    place(e);
    if(!press||e.pointerId!==press.id||!lens.hidden)return;
    press.points.push(pos(e));
    if(!press.draw&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<=8)return;
    press.draw=true;clearTimeout(press.timer);clearTimeout(press.snap);
    update(false);press.snap=setTimeout(()=>update(true),350);
  };
  function release(e){
    if(!press||press.id!==e.pointerId)return;
    const last=press;press=null;clearTimeout(last.timer);clearTimeout(last.snap);
    if(!lens.hidden){lens.hidden=true;lens.replaceChildren();return}
    if(e.type!=='pointerup'){paint();return}
    if(last.draw){
      if(last.d){stack().paths.push(last.d);stack().redo.length=0}
      paint();return;
    }
    if(performance.now()-last.time>=400)return;
    if(zoom)closeZoom();
    else if(last.slot?.querySelector('img'))magnify(last.slot);
    else go(1);
  }
  document.onpointerup=document.onpointercancel=release;
  document.oncontextmenu=e=>{e.preventDefault();toggle('laser');place(e)};
  document.addEventListener('wheel',e=>{
    if(!overview.hidden)return;
    e.preventDefault();
    const d=Math.sign(e.deltaY);
    if(!lens.hidden){zoomLevel=Math.min(6,Math.max(1.25,zoomLevel-d*.25));place(e)}
    else if(mode==='spot'){radius=Math.min(450,Math.max(42,radius-d*12));place(e)}
    else if(d&&!press&&performance.now()-lastWheel>220){lastWheel=performance.now();go(d)}
  },{passive:false});
  const fullscreen=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(hint);
  document.onkeydown=e=>{
    const key=e.key.toLowerCase(),s=stack();
    if(key==='g')grid();
    else if(key==='escape'){if(!overview.hidden)grid();else if(zoom)closeZoom();else toggle(mode)}
    else if(key==='f'||key==='f5')fullscreen();
    else if(press||!overview.hidden)return;
    else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){
      const undo=key==='z'&&!e.shiftKey;
      const d=(undo?s.paths:s.redo).pop();if(d)(undo?s.redo:s.paths).push(d);paint();
    }else if(key==='e'){s.redo.push(...s.paths.splice(0).reverse());paint()}
    else if(key==='l')toggle('spot');
    else if(key==='p')toggle('laser');
    else if([' ','enter','pagedown','arrowright','arrowdown'].includes(key))go(1);
    else if(['pageup','arrowleft','arrowup','backspace'].includes(key))go(-1);
    else return;
    e.preventDefault();
  };
  get('next').onclick=()=>go(1);get('back').onclick=()=>go(-1);get('grid').onclick=grid;
  get('laser').onclick=()=>toggle('laser');get('spot').onclick=()=>toggle('spot');get('fullscreen').onclick=fullscreen;
  window.onresize=fit;fit();renderPage();hint();
}
