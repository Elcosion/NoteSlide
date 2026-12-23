'use strict';
const PaperControls=(()=>{
  const modes={auto:'自动排版页',free:'自由空白页',mixed:'混合排版页'};
  const parts={background:'背景',border:'边框',shadow:'阴影',step:'编号',title:'标题',caption:'图注'};
  const styles=new Set(['background','border','shadow']);
  const controls=new Map(),key='ns-recent-layouts';
  let saved=[];
  try{
    const last=JSON.parse(localStorage.getItem(key)||'[]');
    if(Array.isArray(last))saved=last.filter(k=>typeof k==='string'&&(Object.hasOwn(layouts,k)||Object.hasOwn(modes,k))).slice(0,3);
  }catch{/* Retain a session preference when storage is unavailable. */}
  const label=id=>modes[id]||layouts[id];
  function hint(){
    $('newPage').title=saved.length?'新建页面 · '+label(saved[0]):'选择新建页面类型';
  }
  function create(id){
    const type=Object.hasOwn(modes,id)?id:'auto';
    const s=createSlide(Object.hasOwn(layouts,id)?id:'blank');
    s.pageMode=type;
    if(type==='free'){
      Bento.setHeader(s,'title',false);
      s.hideFooter=true;
    }else if(type==='mixed'){
      const c=makeBasicPaper('text');
      c.paperSize={mode:'custom',w:540,h:226};
      Bento.insert(s,c,null);
      const rect={x:75,y:93,w:280,h:40};
      s.freeElements=[{type:'free-text',id:uid(),doc:rich(),defaultFontSizePt:18,paddingPt:0,rect,
        zIndex:1,placement:{mode:'free',rect:{...rect}}}];
    }else if(id==='auto')Bento.insert(s,makeBasicPaper('text'),null);
    mutate(()=>{project.slides.splice(++current,0,s)},'新建页面');
    saved=[id,...saved.filter(k=>k!==id)].slice(0,3);
    try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
    hint();
  }
  function recent(){if(saved.length)create(saved[0]);else showLayouts(false)}
  function pages(switching){
    const area=$('pageTypes'),last=$('recentPages');
    area.hidden=switching;last.hidden=switching||!saved.length;
    if(switching)return;
    const option=(parent,id)=>button(parent,'',label(id),label(id),()=>{$('newDialog').close();create(id)});
    if(!area.childElementCount)for(const [id,description] of Object.entries({
      auto:'添加便签，内容自动铺开',free:'双击写字，自由摆放图表',mixed:'自动便签与浮动文字共存'
    })){
      const b=option(area,id);b.dataset.mode=id;
      element(b,'small','',description);
    }
    last.replaceChildren();
    element(last,'span','','最近使用版式');
    for(const id of saved)option(last,id);
  }
  function card(){return cardTargets().length===1?cardTargets()[0]:null}
  function part(c,kind,on){
    if(!c||isLocked(c))return;
    const b=c.blocks.find(b=>b.kind===kind);
    if(b&&on&&plain(b.doc).trim()||!b&&!on)return;
    record('',(on?'显示':'隐藏')+parts[kind]);
    if(!on){
      if(plain(b.doc).trim())(c.hiddenParts??={})[kind]={...b};
      Bento.removeBlock(c,b);
      paint(current);select(c);return;
    }
    const block=b||c.hiddenParts?.[kind]||makeBlock(kind,c.rect.w-30,28);
    if(c.hiddenParts){
      delete c.hiddenParts[kind];
      if(!Object.keys(c.hiddenParts).length)delete c.hiddenParts;
    }
    if(!b){
      block.id=uid();
      if(kind==='step'&&!plain(block.doc))block.doc=rich(String(slide().elements.filter(x=>x.type==='card').indexOf(c)+1).padStart(2,'0'));
      Bento.addBlock(c,block,kind==='caption'?c.blocks.findLast(n=>n.type==='image'):null);
    }
    if(kind==='title'&&!plain(block.doc))Bento.openTitle(block,true);
    if(kind==='caption'&&!plain(block.doc))Bento.openCaption(block,true);
    paint(current);
    if(!plain(block.doc))enterText(block);else select(c);
  }
  function sync(){
    const c=card();
    $('paperControl').hidden=!c;
    if(!c)return;
    const t=project.theme.surface,bare=Bento.fullFigure(c,slide()),hard=isLocked(c);
    const defaults={background:t?.presetId!=='pure-white',border:(t?.cardBorderWidthPt??c.style.borderWidthPt)>0,shadow:t?.cardShadow??c.style.shadow};
    $('paperSize').disabled=hard||!!c.layoutLocked;
    $('paperSize').value=c.paperSize?.mode||'fill';
    $('paperDimensions').hidden=c.paperSize?.mode!=='custom';
    for(const [input,value] of [[$('paperWidth'),c.rect.w],[$('paperHeight'),c.rect.h]]){
      input.disabled=$('paperSize').disabled;
      input.value=Math.round(value);
    }
    for(const [kind,input] of controls){
      const style=styles.has(kind);
      input.checked=style?!bare&&(c.paperLook?.[kind]??defaults[kind]):
        c.blocks.some(b=>b.kind===kind&&!!plain(b.doc));
      input.disabled=hard||(!style&&c.variant==='banner')||style&&bare;
      input.title=bare&&style?'单图页使用无框样式':(!style&&c.variant==='banner')?'结论条不使用这些字段':'';
    }
  }
  function bind(){
    hint();
    for(const [kind,label] of Object.entries(parts)){
      const line=element($('paperParts'),'label');
      const input=document.createElement('input');
      input.type='checkbox';input.dataset.part=kind;
      controls.set(kind,input);
      line.append(input,label);
      input.onchange=()=>{
        const c=card();
        if(!c||isLocked(c))return;
        if(!styles.has(kind))return part(c,kind,input.checked);
        record('','调整便签外观');HumanEdits.mark(c,'style');
        (c.paperLook??={})[kind]=input.checked;
        paint(current);
      };
    }
    function resize(){
      const c=card();
      if(!c||c.layoutLocked||isLocked(c))return;
      const mode=$('paperSize').value;
      record('','调整便签尺寸');HumanEdits.mark(c,'size');
      if(mode==='fill')delete c.paperSize;
      else if(mode==='fit')c.paperSize={mode};
      else c.paperSize={mode,w:clamp(Number($('paperWidth').value),110,960),h:clamp(Number($('paperHeight').value),56,540)};
      paint(current);
    }
    for(const el of [$('paperSize'),$('paperWidth'),$('paperHeight')])el.onchange=resize;
  }
  return {bind,pages,recent,create,sync,part};
})();
