'use strict';
// Matching DOM and model offsets: a paragraph break and an entire formula
// each occupy one position. UTF-16 offsets match the Selection API.
let editing=null, rangeAt=[0,0];
const marks=['bold','italic','underline','sup','sub','accent','color','fontPreset'];
function colorRun(span,color){
  if(color==='accent') span.classList.add('accent');
  else if(/^#[0-9a-f]{6}$/i.test(color)) span.style.color=span.closest('.sheet')?.dataset.surface==='dark-keynote'?nightInk(color):color;
  else return;
  span.dataset.color=color;
}
const docOf=el=>el.binding.model[el.binding.key] || rich();
function units(doc){
  return doc.blocks.flatMap((block,i)=>[
    ...(i?[null]:[]),
    ...block.runs.flatMap(r=>r.type==='math'?[{...r}]:r.text.split('').map(text=>({...r,text})))
  ]);
}
function compactRuns(items,doc,at=rangeAt[0]){
  /** @type {Array<{runs:Record<string,any>[],listType?:string,color?:string}>} */
  const blocks=[{runs:[]}];
  for(const r of items){
    if(!r){blocks.push({runs:[]});continue}
    const runs=blocks[blocks.length-1].runs, prev=runs.at(-1);
    if(prev?.type==='text' && r.type==='text' && marks.every(k=>prev[k]===r[k])) prev.text+=r.text;
    else runs.push({...r});
  }
  // Preserve paragraph metadata when Enter splits a paragraph, or a
  // deletion merges it with the next. Unaffected paragraphs stay put.
  if(doc){
    const delta=blocks.length-doc.blocks.length;
    const start=delta?items.slice(0,at).filter(x=>!x).length:0;
    blocks.forEach((b,i)=>{
      const old=doc.blocks[i<=start?i:Math.max(start,i-delta)];
      if(old?.listType)b.listType=old.listType;
      if(old&&!b.runs.length)for(const k of marks)if(old[k]!=null)b[k]=old[k];
    });
  }
  return blocks;
}
const equationState=new WeakMap();
function refreshEquations(source,skip){
  const old=equationState.get(source);
  const next=EquationNumbers.index(VariantOrder.slides(source));
  equationState.set(source,next);
  if(source!==project||!old||old.signature===next.signature)return;
  for(const page of pages){
    if(page===skip||page.deferred||page.doc!==source)continue;
    const fields=page.querySelectorAll('.field:has(.eqNumber,.eqRef)');
    for(const field of fields)if(field.binding)drawField(field);
    if(fields.length)changed(page);
  }
}
function drawField(el){
  const {size,color,bold,align}=el.binding;
  const doc=docOf(el);
  const source=el.closest('.sheet')?.doc||project;
  Typography.render(el,doc.fontPreset,source);
  el.replaceChildren();
  Object.assign(el.style,{fontSize:(doc.fontSizePt??size)+'pt',color:fieldInk(source,color),fontWeight:bold?700:400,
    textAlign:doc.align||align,lineHeight:doc.lineHeight||''});
  el.dataset.list=doc.listType||'none';
  el.classList.toggle('blank',!plain(doc));
  for(const block of doc.blocks){
    const p=element(el,'div','para');
    if(block.listType||doc.listType)p.dataset.list=block.listType||doc.listType;
    if(!block.runs.length){
      if(block.fontPreset)Typography.render(p,block.fontPreset,source);
      colorRun(p,block.color);
      if(block.bold!=null)p.style.fontWeight=block.bold?700:400;
      if(block.italic)p.style.fontStyle='italic';
      if(block.underline)p.style.textDecoration='underline';
    }
    for(const r of DataBinding.segments(EquationNumbers.segments(block.runs),source.dataBindings)){
      if(r.type==='math'){
        const atom=element(p,'span','math');
        colorRun(atom,r.color);
        atom.contentEditable='false';
        atom.dataset.latex=r.latex;
        atom.dataset.display=String(!!r.displayMode);
        atom.title='点击编辑公式';
        renderMath(atom,r.latex,r.displayMode);
        if(r.numbered&&r.displayMode){
          atom.dataset.numbered='true';
          if(r.label)atom.dataset.label=r.label;
          const number=equationState.get(source)?.byRun.get(r);
          element(atom,'span','eqNumber','('+(number??'?')+')');
        }
      }else{
        let span=element(p,'span','run');
        if(r.fontPreset)Typography.render(span,r.fontPreset,source);
        if(r.bold!=null) span.style.fontWeight=r.bold?700:400;
        if(r.italic) span.style.fontStyle='italic';
        if(r.underline) span.style.textDecoration='underline';
        colorRun(span,r.color||(r.accent?'accent':null));
        if(r.sup||r.sub) span=element(span,r.sup?'sup':'sub');
        if(r.bindingKey){
          span.classList.add('boundValue');
          span.contentEditable='false';
          span.dataset.reference=r.text;
          span.textContent=source.dataBindings[r.bindingKey].formattedValue;
        }else if(r.ref){
          span.classList.add('eqRef');
          span.contentEditable='false';
          span.title=span.dataset.reference=r.text;
          span.textContent='('+(equationState.get(source)?.labels.get(r.ref)??'?')+')';
        }else span.textContent=r.text;
      }
    }
    if(!p.hasChildNodes()) p.append(document.createElement('br'));
  }
}

// Parse only supported marks. Never persist pasted HTML or KaTeX's internal tree.
function inspectField(root){
  const items=[], positions=[], offsets=new Map();
  /** @param {Record<string,boolean|string>} [style] */
  function visit(node,style={}){
    const start=items.length;
    if(node.nodeType===3){
      for(let i=0;i<node.length;i++){
        positions[items.length]=[node,i];
        const text=node.data[i];
        items.push(text==='\n'?null:{type:'text',text,...style});
      }
      positions[items.length]=[node,node.length];
      offsets.set(node,start);
      return;
    }
    if(node.nodeType!==1) return;
    if(node.matches('.math')){
      const atom={type:'math',latex:node.dataset.latex,displayMode:node.dataset.display==='true'};
      if(node.dataset.color) atom.color=node.dataset.color;
      if(node.dataset.numbered){
        atom.numbered=true;
        if(node.dataset.label)atom.label=node.dataset.label;
      }
      items.push(atom);
      offsets.set(node,start);
      return;
    }
    if(node.matches('br') && node.nextSibling) items.push(null);
    const next={...style};
    if(node!==root){
      if(node.style.fontWeight) next.bold=+node.style.fontWeight>=600 || node.style.fontWeight==='bold';
      if(node.matches('b,strong')) next.bold=true;
      if(node.matches('em,i') || node.style.fontStyle==='italic') next.italic=true;
      if(node.matches('u') || node.style.textDecoration.includes('underline')) next.underline=true;
      if(node.matches('sup')) next.sup=true;
      if(node.matches('sub')) next.sub=true;
      if(node.dataset.color) next.color=node.dataset.color;
      if(node.dataset.fontPreset) next.fontPreset=node.dataset.fontPreset;
    }
    if(node.dataset.reference){
      for(const text of node.dataset.reference.split(''))items.push({type:'text',text,...next});
      offsets.set(node,start);
      return;
    }
    if(node.classList.contains('para')) positions[start]=[node,0];
    const indices=[start];
    offsets.set(node,indices);
    for(const [i,child] of [...node.childNodes].entries()){
      if(i && ['DIV','P'].includes(child.tagName)) items.push(null);
      positions[items.length]??=[node,i];
      visit(child,next);
      indices.push(items.length);
      positions[items.length]??=[node,i+1];
    }
  }
  visit(root);
  const offset=(n,i)=>{
    const a=offsets.get(n);
    return Array.isArray(a)?a[i]:a+i;
  };
  return {items,positions,offset};
}
function remember(){
  const s=getSelection();
  if(!editing?.isConnected || !s?.rangeCount || !editing.contains(s.anchorNode) || !editing.contains(s.focusNode)) return;
  const {offset}=inspectField(editing);
  const pair=[offset(s.anchorNode,s.anchorOffset),offset(s.focusNode,s.focusOffset)];
  if(pair.every(Number.isFinite)) rangeAt=pair.sort((a,b)=>a-b);
}
function restore(pair){
  if(!editing?.isConnected) return;
  const el=editing;
  el.focus({preventScroll:true});
  const {positions}=inspectField(el);
  const pos=i=>positions[i]||positions.at(-1)||[el,0];
  const [a,start]=pos(pair[0]),[b,end]=pos(pair[1]);
  getSelection()?.setBaseAndExtent(a,start,b,end);
  rangeAt=pair;
  syncTools();
}
function storeField(el,doc){
  const {model,key}=el.binding;
  const hasNumbers=d=>d?.blocks?.some(b=>b.runs.some(r=>r.numbered));
  const reindex=hasNumbers(model[key])||hasNumbers(doc);
  model[key]=doc;
  if(model.type==='free-text')Insert43.onText(el,model);
  if(reindex)refreshEquations(project,null);
  if(key==='citation')$('citation').value=plain(doc);
  else AutoFit.touch(slide(),byCard(el));
  if(model.role==='cover-eyebrow'){
    const linked=project.footer.text===project.meta.meetingAndDate;
    project.meta.meetingAndDate=plain(doc);
    if(linked) editFooterText(plain(doc));
  }
  if(['cover-title','page-title'].includes(model.role)&&current===0){project.meta.title=plain(doc);syncMeta()}
  el.classList.toggle('blank',!plain(doc));
  changed(pages[current]);
}
function readField(el,type){
  const key=[slide().id,byCard(el)?.id,el.dataset.row,el.dataset.key].join('/');
  record(type?.startsWith('format')?'':key,'输入文字');
  const d=docOf(el),items=inspectField(el).items;
  const at=rangeAt[0],tail=el.closedBold;
  remember();
  // Chromium inserts into the previous span when the caret is at the
  // boundary. End Markdown bold at its delimiter, including IME input.
  const reset=tail?.doc===d&&at===tail.end&&rangeAt[1]>at&&type==='insertText';
  if(reset){
    for(const t of items.slice(at,rangeAt[1])){
      if(t?.type!=='text')continue;
      if(tail.bold==null)delete t.bold;
      else t.bold=tail.bold;
    }
  }
  const updated={...d,blocks:compactRuns(items,d,at)};
  storeField(el,updated);
  const closed=items[rangeAt[0]-1]?.text==='}'?plain(updated):'';
  if(reset||/\\ref\{[^{}]+\}/.test(closed)||project.dataBindings&&closed.includes('}}')){
    drawField(el);restore(rangeAt);
  }
  if(tail&&type==='insertCompositionText'&&tail.doc===d)tail.doc=updated;
  else delete el.closedBold;
  if(type==='insertText'&&el===editing&&rangeAt[0]===rangeAt[1])markdownShortcut(items,rangeAt[0]);
}
// Plain input has already reached the model, so the additional checkpoint
// restores the literal trigger and caret on Undo. Never parse past a formula.
function markdownShortcut(items,end){
  const last=items[end-1]?.text;
  if(last!=='*'&&last!==' '&&last!=='\u00a0')return;
  let start=end;
  while(start>0&&items[start-1]?.type==='text')start--;
  const raw=items.slice(start,end).map(t=>t.text).join('');
  const doc=docOf(editing),next={...doc};
  let to=end,name;
  if(/^(?:-|\*|1\.)[ \u00a0]$/.test(raw)&&!items[start-1]){
    const index=items.slice(0,start).filter(t=>!t).length;
    items.splice(start,end-start);
    to=start;
    const style=raw[0]==='1'?'number':'bullet';
    next.blocks=compactRuns(items,doc);
    if(next.blocks.length===1){next.listType=style;delete next.blocks[0].listType}
    else next.blocks[index].listType=style;
    name='转换为列表';
  }else if(last==='*'){
    const m=/(?<![\\*])\*\*([^*]+)\*\*$/.exec(raw);
    if(!m||!m[1].trim())return;
    const from=start+m.index;
    editing.closedBold={doc:next,end:end-4,bold:items[from].bold};
    items.splice(end-2,2);
    items.splice(from,2);
    to=end-4;
    for(let i=from;i<to;i++)items[i].bold=true;
    next.blocks=compactRuns(items,doc);
    name='转换为粗体';
  }else{
    const m=/(?<![\\$])\$([^$]+)\$[ \u00a0]$/.exec(raw);
    if(!m||!m[1].trim())return;
    const latex=m[1].trim();
    try{renderMath(document.createElement('span'),latex)}
    catch{return}
    const from=start+m.index;
    const atom={type:'math',latex,displayMode:false};
    if(items[from].color)atom.color=items[from].color;
    items.splice(from,end-from,atom);
    to=from+1;
    next.blocks=compactRuns(items,doc);
    name='转换为行内公式';
  }
  applyDoc(next,[to,to],name);
}
function applyDoc(doc,pair=rangeAt,name='设置文字格式'){
  if(!editing?.isConnected) return;
  const el=editing;
  record('',name);
  if(name==='设置文字格式')HumanEdits.mark(byCard(el),'style');
  storeField(el,doc);
  drawField(el);
  changed(pages[current]);
  restore(pair);
}
function insertItems(items,range=rangeAt){
  const doc=docOf(editing), list=units(doc);
  list.splice(range[0],range[1]-range[0],...items);
  const end=range[0]+items.length;
  applyDoc({...doc,blocks:compactRuns(list,doc,range[0])},[end,end],items.some(i=>i?.type==='math')?'插入公式':'编辑文字');
}
function insertText(text){
  const previous=units(docOf(editing))[rangeAt[0]-1];
  const style=previous?.type==='text'?previous:{type:'text'};
  insertItems(text.replace(/\r\n?/g,'\n').split('').map(t=>t==='\n'?null:{...style,text:t}));
}
function setFormat(key,value){
  const doc={...docOf(editing)};
  if(key==='fontSizePt')doc.autoFontSize=value==null;
  if(key==='listType')doc.blocks=doc.blocks.map(({listType,...b})=>b);
  if(value==null) delete doc[key];
  else doc[key]=value;
  applyDoc(doc);
}
function mark(key){
  const doc=docOf(editing), list=units(doc);
  const [start,end]=rangeAt;
  const chosen=(start===end?list:list.slice(start,end)).filter(r=>r?.type==='text');
  if(!chosen.length) return message('请先输入或选中文字。');
  const inherited=key==='bold' && editing.binding.bold;
  const on=!chosen.every(r=>r[key]??inherited);
  for(const r of chosen){
    if(on || inherited) r[key]=on;
    else delete r[key];
    if(key==='sup') delete r.sub;
    if(key==='sub') delete r.sup;
  }
  applyDoc({...doc,blocks:compactRuns(list,doc)});
}
function syncFontSize(){
  const input=$('size');
  if(!editing||document.activeElement===input)return;
  const doc=docOf(editing);
  input.value=parseFloat(editing.style.fontSize)||editing.binding.size;
  input.title=(doc.autoFontSize??(doc.fontSizePt==null))?'自动字号（pt）':'手动字号（pt）· 点击 ↺ 恢复自动';
}
function syncTools(){
  const live=editing?.isConnected && !preview;
  ContextBar.sync();
  $('textGroup').querySelectorAll('button:not(#painter,#moreFormat),input,select').forEach(b=>b.toggleAttribute('disabled',!live));
  if(!live){
    $('textColor').style.removeProperty('--ink');
    if($('fontMenu').matches(':popover-open')) $('fontMenu').hidePopover();
    if($('textPalette').matches(':popover-open')) $('textPalette').hidePopover();
    $('size').value='';$('size').title='字号（pt）';
    $('spacing').value='';
    $('textGroup').querySelectorAll('[aria-pressed]:not(#painter,#moreFormat)').forEach(b=>b.removeAttribute('aria-pressed'));
    return;
  }
  const doc=docOf(editing);
  syncFontSize();
  $('spacing').value=doc.lineHeight||'';
  const list=units(doc), pos=rangeAt[0];
  const run=list[pos]||list[pos-1];
  const currentList=doc.blocks[list.slice(0,pos).filter(x=>!x).length]?.listType||doc.listType;
  const currentColor=run?.color||(run?.accent?'accent':null);
  $('textColor').style.setProperty('--ink',currentColor==='accent'?'var(--accent)':currentColor||editing.binding.color);
  for(const b of $('textGroup').querySelectorAll('button')){
    const {mark,align,list}=b.dataset;
    if(mark) b.setAttribute('aria-pressed',run?.[mark]??(mark==='bold' && editing.binding.bold));
    if(align) b.setAttribute('aria-pressed',String(align===(doc.align||editing.binding.align)));
    if(list) b.setAttribute('aria-pressed',String(list===currentList));
  }
  $('tools').style.setProperty('--accent',getComputedStyle(editing).getPropertyValue('--accent'));
}
function clearEditing(){
  if(!editing && $('formula').disabled) return;
  editing=null;
  rangeAt=[0,0];
  syncTools();
}
function bindTools(){
  Typography.bind();
  bindTextPalette();
  const deck=$('deck');
  deck.addEventListener('compositionend',e=>{
    const el=eventElement(e);
    if(el!==editing)return;
    const tail=editing.closedBold;
    if(!e.data||!tail||docOf(el)!==tail.doc)return;
    rangeAt=[tail.end,tail.end];
    readField(el,'insertText');
  });
  deck.addEventListener('focusin',e=>{
    const el=/** @type {HTMLElement & {binding?:object} | null} */ (eventElement(e).closest('.field[contenteditable]'));
    if(!el?.binding) return;
    if(editing!==el){ group=''; rangeAt=[0,0] }
    editing=el;
    if(byCard(el)) select(byCard(el));
    else if(el.dataset.key==='citation'){choose([]);editing=el}
    syncTools();
  });
  document.addEventListener('selectionchange',()=>{if(editing && document.activeElement===editing){remember();syncTools()}});
  document.addEventListener('pointerdown',e=>{
    if(document.activeElement===$('size') && e.target!==$('size')) $('size').blur();
    if(!eventElement(e).closest('.field[contenteditable],#tools,#symbols,#textPalette,#fontMenu,#search,dialog') && editing){
      clearEditing();
    }
  });
  deck.addEventListener('keydown',e=>{
    if(e.isComposing || !editing || !eventElement(e).isContentEditable || eventElement(e).closest('.meeting')) return;
    remember();
    const key=e.key.toLowerCase();
    if(e.ctrlKey||e.metaKey){
      if(key==='m'){e.preventDefault();return openMath()}
      const cmd={b:'bold',i:'italic',u:'underline'}[key];
      if(cmd){e.preventDefault();return mark(cmd)}
    }
    if(key==='enter'){e.preventDefault();return insertItems([null])}
    if(['backspace','delete'].includes(key)){
      const [a,b]=rangeAt, pos=key==='backspace'?a-1:a;
      if(a===b && units(docOf(editing))[pos]?.type==='math'){
        e.preventDefault();insertItems([],[pos,pos+1]);
      }
    }
  });
  deck.addEventListener('beforeinput',e=>{
    remember();
    if(e.inputType.startsWith('history')){e.preventDefault();step(e.inputType==='historyRedo')}
    if(e.inputType.startsWith('format')) e.preventDefault();
  });
  $('tools').onmousedown=e=>{if(eventElement(e).closest('button')) e.preventDefault()};
  $('tools').onclick=e=>{
    const b=eventElement(e).closest('button');
    if(!b || !editing) return;
    remember();
    const {mark:k,align,list}=b.dataset;
    if(k) mark(k);
    if(align) setFormat('align',align);
    if(list) setFormat('listType',b.getAttribute('aria-pressed')==='true'?'none':list);
  };
  const size=value=>{
    const n=clamp(Math.round(value*2)/2,10,72);
    setFormat('fontSizePt',n);
    if(n<11) message('字号低于 11 pt，投影时可能不易看清。');
  };
  $('size').onchange=()=>{if(editing) size(Number($('size').value)||editing.binding.size)};
  $('size').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('size').blur()}};
  $('increase').onclick=()=>size(Number($('size').value)+.5);
  $('decrease').onclick=()=>size(Number($('size').value)-.5);
  $('resetSize').onclick=()=>setFormat('fontSizePt',null);
  $('spacing').onchange=()=>setFormat('lineHeight',Number($('spacing').value)||null);
  bindSymbols();
}

// A cursor colors one paragraph; a range may cross multiple paragraphs.
// Keep the range captured before focusing the native picker or HEX input.
function tintSelection(color,pair){
  if(!editing?.isConnected) return;
  const doc=docOf(editing),runs=units(doc);
  let [lo,hi]=pair;
  const paragraph=runs.slice(0,lo).filter(x=>!x).length;
  if(lo===hi){
    while(lo>0&&runs[lo-1]) lo--;
    while(hi<runs.length&&runs[hi]) hi++;
  }
  for(const r of runs.slice(lo,hi)){
    if(!r) continue;
    delete r.accent;
    if(color) r.color=color;
    else delete r.color;
  }
  const blocks=compactRuns(runs,doc);
  if(lo===hi&&color) blocks[paragraph].color=color;
  applyDoc({...doc,blocks},pair);
}
function bindTextPalette(){
  const trigger=$('tools').querySelector('[data-mark="accent"]');
  if(!(trigger instanceof HTMLButtonElement))throw Error('缺少文字颜色按钮');
  delete trigger.dataset.mark;
  trigger.id='textColor';
  trigger.title='文字颜色';
  trigger.setAttribute('aria-label',trigger.title);
  const pop=element($('workspace'),'div','editOnly');
  pop.id='textPalette';
  pop.popover='auto';
  pop.setAttribute('aria-label','文字颜色');
  trigger.popoverTargetElement=pop;
  trigger.onclick=()=>{
    if(!editing) return;
    remember();
    const target=editing,pair=[...rangeAt],doc=docOf(editing),runs=units(doc);
    const rect=trigger.getBoundingClientRect();
    Object.assign(pop.style,{left:clamp(rect.left-120,8,innerWidth-290)+'px',top:clamp(rect.bottom+8,8,innerHeight-375)+'px'});
    const run=runs[pair[0]]||runs[pair[0]-1];
    const color=run?.color||(run?.accent?'accent':null);
    const accent=getComputedStyle(target).getPropertyValue('--accent').trim()||project.theme.palette[0];
    const visible=color==='accent'?accent:color||target.binding.color;
    const pale='这个颜色在白底上偏浅，投影时可能不易看清。';
    const apply=value=>{
      if(editing!==target||!target.isConnected) return;
      const resolved=value==='accent'?accent:value;
      if(resolved&&!/^#[0-9a-f]{6}$/i.test(resolved)){
        $('textWarning').textContent='请输入六位 HEX 色值，例如 #005DCF。';
        $('textHex').focus();
        return;
      }
      pop.hidePopover();
      tintSelection(value,pair);
      if(resolved&&tooLight(resolved)) message(pale);
    };
    pop.replaceChildren();
    const heading=element(pop,'h2','','文字颜色');
    button(heading,'textReset','恢复默认色','恢复默认色',()=>apply());
    for(const [title,palette] of [
      ['标准灰阶',['#1D1D1F','#48484A','#626266','#717175','#8E8E93']],
      ['当前主题',project.theme.palette],
      ['科研高对比',['#C62828','#D84315','#B45309','#1B7A43','#005DCF','#6D28D9']]
    ]){
      element(pop,'h3','',title);
      const row=element(pop,'div','textSwatches');
      for(const hex of palette){
        const b=button(row,'',title+' '+hex+(tooLight(hex)?' · 白底偏浅':''),'',()=>apply(hex));
        b.dataset.color=hex;
        b.style.background=hex;
        b.setAttribute('aria-pressed',color===hex);
      }
      if(palette===project.theme.palette){
        const follow=button(pop,'textFollow','跟随便签彩线色','跟随便签彩线色',()=>apply('accent'));
        follow.style.setProperty('--link',accent);
        follow.setAttribute('aria-pressed',color==='accent');
      }
    }
    const custom=element(pop,'div','pick');
    const picker=element(custom,'input'),hex=element(custom,'input');
    picker.type='color';picker.id='textPicker';picker.value=visible;
    picker.setAttribute('aria-label','自定义文字颜色');
    hex.type='text';hex.id='textHex';hex.value=visible.toUpperCase();hex.spellcheck=false;
    hex.setAttribute('aria-label','文字颜色 HEX');
    const submit=()=>apply('#'+hex.value.trim().replace(/^#/,'').toUpperCase());
    button(custom,'textApply','应用文字颜色','应用',submit);
    const warning=element(pop,'p','warn');
    warning.id='textWarning';
    const update=()=>{
      const value='#'+hex.value.trim().replace(/^#/,'');
      const valid=/^#[0-9a-f]{6}$/i.test(value);
      if(valid&&document.activeElement!==picker) picker.value=value;
      warning.textContent=valid&&tooLight(value)?pale:'';
    };
    hex.oninput=update;
    hex.onfocus=()=>hex.select();
    hex.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit()}};
    picker.oninput=()=>{hex.value=picker.value.toUpperCase();update()};
    picker.onchange=()=>apply(picker.value.toUpperCase());
    update();
  };
  pop.onmousedown=e=>{if(eventElement(e).closest('button')) e.preventDefault()};
}
