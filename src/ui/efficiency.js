'use strict';
const formatPainter=(()=>{
  let copied,armed=false,locked=false;
  function stop(){
    armed=locked=false;
    document.body.classList.remove('paintStyle');
    $('painter').setAttribute('aria-pressed',String('false'));
    $('painter').title='格式刷 · 单击刷一次，双击连续刷（Ctrl+Shift+C / V）';
  }
  const paragraph=['autoFontSize','fontSizePt','align','lineHeight','listType'];
  const inline=['bold','italic','underline','color','fontPreset'];
  function assign(target,source,keys){
    for(const k of keys){
      if(source[k]==null)delete target[k];
      else target[k]=source[k];
    }
  }
  function currentField(){
    return editing?.isConnected?editing:selected?.type==='text'?nodeEl(selected):null;
  }
  function styleOf(el){
    const doc=docOf(el),list=units(doc);
    const [start,end]=el===editing?rangeAt:[0,0];
    const run=start!==end?list.slice(start,end).find(r=>r?.type==='text'):list[start]||list[start-1];
    const {size,color,bold,align}=el.binding;
    return {
      autoFontSize:doc.autoFontSize??(doc.fontSizePt==null),fontSizePt:doc.fontSizePt??size,
      align:doc.align||align,
      lineHeight:doc.lineHeight??(el.classList.contains('cell')?1.22:el.classList.contains('top')?1.36:el.classList.contains('headline')?1.13:1.3),
      listType:doc.blocks[list.slice(0,start).filter(r=>!r).length]?.listType||doc.listType,
      fontPreset:run?.fontPreset||doc.fontPreset,
      bold:run?.bold??!!bold,
      italic:run?.italic,underline:run?.underline,
      color:run?.color||(run?.accent?'accent':color)
    };
  }
  // Match text roles, not array offsets. An image or table in the source
  // cannot accidentally transfer its position or contents to a text block.
  const defaults=['defaultFontSizePt','color','bold','align'];
  function eachText(card,visit){
    const seen=new Map();
    for(const n of card.blocks){
      if(n.type!=='text')continue;
      const kind=n.kind||n.role||'body',index=seen.get(kind)||0;
      visit(n,kind+'/'+index);
      seen.set(kind,index+1);
    }
  }
  function copy(){
    remember();
    const el=currentField();
    if(el?.binding){
      copied={kind:'text',style:styleOf(el)};
    }else if(selected?.type==='card'){
      const styles=new Map(),accent={};
      assign(accent,selected.accent,['visible','slot','customColor']);
      eachText(selected,(n,key)=>{
        const style={};
        assign(style,n,defaults);
        assign(style,n.doc,[...paragraph,'fontPreset']);
        styles.set(key,style);
      });
      copied={kind:'card',accent,styles};
    }else{
      message('请先选中文字或一张便签。');
      return false;
    }
    return true;
  }
  function applyText(el,range){
    if(!el?.binding||isLocked(byCard(el)))return false;
    record('','应用文字样式');
    const doc=docOf(el),style=copied.style,list=units(doc);
    assign(doc,style,paragraph);
    const from=range&&range[0]!==range[1]?range[0]:0;
    const to=range&&range[0]!==range[1]?range[1]:list.length;
    const all=from===0&&to===list.length;
    if(all)assign(doc,style,['fontPreset']);
    else if(!style.fontPreset&&doc.fontPreset){
      for(const item of list)if(item?.type==='text')item.fontPreset??=doc.fontPreset;
      delete doc.fontPreset;
    }
    for(const run of list.slice(from,to)){
      if(!run||run.type!=='text')continue;
      delete run.accent;
      assign(run,style,inline);
      if(all)delete run.fontPreset;
    }
    doc.blocks=compactRuns(list);
    for(const block of doc.blocks)if(!block.runs.length)assign(block,style,inline);
    AutoFit.touch(slide(),byCard(el));
    drawField(el);
    changed(pages[current]);
    if(editing===el&&range)restore(range);
    else{
      activeElement().blur();clearEditing();
      select(byCard(el));
      $('stage').focus({preventScroll:true});
    }
    return true;
  }
  function applyCard(cards){
    if(!cards.length||cards.some(isLocked))return false;
    record('','应用便签样式');
    for(const c of cards){
      assign(c.accent,copied.accent,['visible','slot','customColor']);
      eachText(c,(n,key)=>{
        const style=copied.styles.get(key);
        if(!style)return;
        AutoFit.touch(slide(),n);
        assign(n,style,defaults);
        assign(n.doc,style,[...paragraph,'fontPreset']);
      });
    }
    paint(current);choose(cards);
    $('stage').focus({preventScroll:true});
    return true;
  }
  function paste(target){
    if(!copied)return message('请先按 Ctrl+Shift+C 拷贝样式。');
    if(!target)remember();
    const card=target?.closest('.card')?.nodeModel;
    const ok=copied.kind==='card'
      ?applyCard(target?(card?[card]:[]):cardTargets())
      :applyText(target?target.closest('.field'):currentField(),target||!editing?null:[...rangeAt]);
    if(!ok)return message(copied.kind==='card'?'请点击一张便签。':'请点击文字或表格单元格。');
    if(!locked)stop();
    message(locked?'已应用样式，按 Esc 退出连续格式刷。':'已应用样式。');
  }
  function bind(){
    stop();
    const btn=$('painter');
    btn.onclick=e=>{
      if(e.detail===2&&armed){
        locked=true;btn.title='连续格式刷 · 单击或按 Esc 退出';
        return message('连续格式刷已开启，按 Esc 退出。');
      }
      if(armed)return stop();
      if(!copy())return;
      armed=true;
      btn.setAttribute('aria-pressed',String('true'));
      document.body.classList.add('paintStyle');
      message(copied.kind==='text'?'点击目标文字或表格单元格。':'点击目标便签以应用样式。');
    };
    const deck=$('deck');
    deck.addEventListener('pointerdown',e=>{
      if(!armed||e.button!==0||!eventElement(e).closest('.sheet.active'))return;
      e.preventDefault();e.stopImmediatePropagation();
      paste(e.target);
    },true);
    window.addEventListener('keydown',e=>{
      if(e.isComposing||preview||isPresenting()||document.querySelector('dialog[open],#overview:popover-open'))return;
      if(e.key==='Escape'&&armed){
        e.preventDefault();e.stopImmediatePropagation();stop();return;
      }
      if(!e.shiftKey||!(e.ctrlKey||e.metaKey)||e.altKey||eventElement(e).matches('input,textarea,select'))return;
      const key=e.key.toLowerCase();
      if(!['c','v'].includes(key)||!host.idle()||cropping)return;
      e.preventDefault();e.stopImmediatePropagation();
      stop();
      if(key==='v')paste();
      else if(copy())message('已拷贝样式，选中目标后按 Ctrl+Shift+V。');
    },true);
  }
  return {bind,stop};
})();

// A match never crosses a paragraph, field or math atom. Offsets count UTF-16
// units to fit DOM Range, with one unit per paragraph break or formula.
const deckFinder=(()=>{
  let bar,hits=[],index=-1,mirror,openedNotes=false;
  const active=()=>bar&&!bar.hidden;
  function clearMarks(){
    CSS.highlights.delete('ns-match');
    CSS.highlights.delete('ns-current');
    mirror?.remove();
    mirror=null;
    bar?.classList.remove('below');
  }
  function close(){
    if(!active())return;
    clearMarks();
    bar.hidden=true;
    hits=[];index=-1;
    if(openedNotes&&!$('notes').hidden){
      $('notes').hidden=true;
      $('notesToggle').setAttribute('aria-expanded',String('false'));
    }
    openedNotes=false;
  }
  function matches(){
    const q=$('findQuery').value;
    if(!q)return [];
    const regex=new RegExp(q.replace(/[.*+?^$()|[\]\\]/g,'\\$&'),$('findCase').checked?'gu':'giu');
    const out=[];
    function append(source,text,offset=0){
      for(const m of text.matchAll(regex))out.push({source,start:m.index+offset,end:m.index+offset+m[0].length});
    }
    function richMatches(i,n,doc,row,col){
      const source={i,n,doc,row,col};
      let pos=0;
      for(const block of doc.blocks){
        let segment='';
        for(const run of block.runs){
          if(run.type==='math'){
            append(source,segment,pos);
            pos+=segment.length+1;
            segment='';
          }else segment+=run.text;
        }
        append(source,segment,pos);
        pos+=segment.length+1;
      }
    }
    const f=project.footer;
    // A shared footer is one editable value, regardless of the number of
    // visible copies. Use its first visible page as a navigation anchor.
    let footer=project.slides.findIndex(s=>f.showFooterText&&!s.hideFooter&&!(f.hideOnCover&&coverPage(s)));
    const hidden=footer<0;
    if(hidden)footer=0;
    project.slides.forEach((s,i)=>{
      for(const item of [...s.elements,...(s.freeElements||[]).map(b=>b.table||b)]){
        for(const n of item.type==='card'?item.blocks:[item]){
          if(n.type==='text'||n.type==='free-text')richMatches(i,n,n.doc);
          if(n.type==='table')n.rows.forEach((r,row)=>r.forEach((d,col)=>richMatches(i,n,d,row,col)));
        }
      }
      if(i===footer)append({i,footer:true,hidden},f.text);
      if($('findNotes').checked&&s.notes)append({i,notes:true},s.notes);
    });
    return out;
  }
  function mirrorNotes(chosen){
    const notes=$('notes');
    if(notes.hidden){
      if(!chosen?.source.notes)return;
      openedNotes=true;
      $('notesToggle').click();
    }
    const list=hits.filter(h=>h.source.notes&&h.source.i===current);
    if(!list.length)return;
    mirror=element($('bottom'),'div','editOnly');
    mirror.id='findNotesLayer';mirror.setAttribute('aria-hidden','true');
    const style=getComputedStyle(notes);
    for(const key of ['font','padding','lineHeight','letterSpacing','whiteSpace','overflowWrap','wordBreak','tabSize','textIndent'])
      mirror.style[key]=style[key];
    const place=()=>{
      Object.assign(mirror.style,{left:notes.offsetLeft+notes.clientLeft+'px',top:notes.offsetTop+notes.clientTop+'px',
        width:notes.clientWidth+'px',height:notes.clientHeight+'px'});
    };
    place();
    let at=0,focus;
    for(const h of list){
      mirror.append(notes.value.slice(at,h.start));
      const mark=element(mirror,'mark',h===chosen?'here':'',notes.value.slice(h.start,h.end));
      if(h===chosen)focus=mark;
      at=h.end;
    }
    mirror.append(notes.value.slice(at));
    if(focus)notes.scrollTop=focus.offsetTop-notes.clientHeight/2;
    mirror.scrollTop=notes.scrollTop;
  }
  function show(){
    clearMarks();
    const chosen=hits[index];
    $('findCount').textContent=(index+1)+' / '+hits.length;
    for(const id of ['findPrev','findNext','replaceCurrent','replaceAll'])(/** @type {HTMLButtonElement} */($(id))).disabled=!chosen;
    $('findScope').textContent='';
    const excerpt=$('findExcerpt');
    excerpt.hidden=true;
    excerpt.replaceChildren();
    if(!chosen)return;
    const {i,notes,footer,n}=chosen.source;
    const label=footer?'全稿页脚':notes?'演讲者备注':n.type==='table'?'表格':n.label||'文字';
    $('findScope').textContent='第 '+pageLabel(i)+' 页 · '+label;
    if(chosen.source.hidden){
      const value=project.footer.text;
      excerpt.hidden=false;
      excerpt.append('已隐藏的页脚 · '+value.slice(Math.max(0,chosen.start-10),chosen.start));
      element(excerpt,'mark','',value.slice(chosen.start,chosen.end));
      excerpt.append(value.slice(chosen.end,chosen.end+10));
    }
    const input=bar.contains(document.activeElement)?activeElement():null;
    if(i!==current)go(i);
    mirrorNotes(chosen);
    const all=new Highlight(),focus=new Highlight(),cache=new Map();
    let currentRange;
    for(const h of hits){
      const src=h.source;
      if(src.notes||(!src.footer&&src.i!==current))continue;
      let pos=cache.get(src);
      if(!pos){
        if(src.footer){
          const node=pages[current].querySelector('.meeting')?.firstChild;
          if(!node)continue;
          pos=k=>[node,k];
        }else{
          const parent=nodeEl(src.n);
          const field=src.row==null?parent:parent?.querySelector('.cell[data-row="'+src.row+'"][data-col="'+src.col+'"]');
          if(!field)continue;
          const {positions}=inspectField(field);
          pos=k=>positions[k];
        }
        cache.set(src,pos);
      }
      const start=pos(h.start),end=pos(h.end);
      if(!start||!end)continue;
      const range=new Range();
      range.setStart(start[0],start[1]);range.setEnd(end[0],end[1]);
      if(h===chosen){focus.add(range);currentRange=range}
      else all.add(range);
    }
    CSS.highlights.set('ns-match',all);
    CSS.highlights.set('ns-current',focus);
    if(currentRange){
      const el=currentRange.startContainer.parentElement?.closest('.overflow');
      if(el){
        const outer=el.getBoundingClientRect(),inner=currentRange.getBoundingClientRect();
        el.scrollTop+=(inner.top-outer.top-outer.height/2)*el.offsetHeight/outer.height;
      }
      const r=currentRange.getBoundingClientRect(),b=bar.getBoundingClientRect();
      bar.classList.toggle('below',r.top<b.bottom+3&&r.right>b.left);
    }
    if(input&&document.activeElement!==input)input.focus({preventScroll:true});
  }
  function scan(from=0){
    hits=matches();
    index=hits.length?from%hits.length:-1;
    show();
  }
  function stepBy(delta){
    if(!hits.length)return;
    index=(index+delta+hits.length)%hits.length;
    show();
  }
  function replace(all){
    if(!hits.length)return;
    // Keyboard focus may have left the floating panel. Check references
    // and offsets again before writing into the deck or creating history.
    const fresh=matches();
    if(fresh.length!==hits.length||fresh.some(({source,start,end},j)=>{
      const old=hits[j];
      return old.start!==start||old.end!==end||source.doc!==old.source.doc||source.i!==old.source.i||
        source.notes!==old.source.notes||source.footer!==old.source.footer;
    })){
      scan();message('文稿已更新，请核对匹配项后再替换。');return;
    }
    const targets=all?hits:[hits[index]],bySource=new Map(),touched=new Set();
    const value=$('replaceInput').value;
    for(const h of targets){
      if(!bySource.has(h.source))bySource.set(h.source,[]);
      bySource.get(h.source).push(h);
    }
    record('',all?'全部替换':'替换文字');
    for(const [src,spans] of bySource){
      const {i,n,doc,footer,notes}=src,s=project.slides[i];
      const unitsBefore=doc?units(doc):null,original=doc?null:footer?project.footer.text:s.notes;
      let offset=0;
      const parts=[];
      for(const {start,end} of spans){
        if(doc){
          const mark=unitsBefore[start];
          parts.push(unitsBefore.slice(offset,start),value.split('').map(text=>({...mark,text})));
        }else parts.push(original.slice(offset,start),value);
        offset=end;
      }
      if(doc){
        parts.push(unitsBefore.slice(offset));
        const blocks=compactRuns(parts.flat());
        doc.blocks.forEach((b,j)=>b.runs=blocks[j].runs);
        if(n.role==='cover-eyebrow')project.meta.meetingAndDate=plain(doc);
        if(i===0&&['cover-title','page-title'].includes(n.role)){project.meta.title=plain(doc);syncMeta()}
        AutoFit.touch(s,n);
        touched.add(i);
      }else{
        parts.push(original.slice(offset));
        const text=parts.join('');
        if(notes)s.notes=text;
        else editFooterText(text);
      }
    }
    for(const i of touched)if(!pages[i].deferred)paint(i);
    workspaceSync();
    const h=targets[0];
    hits=matches();
    // Skip a newly inserted copy of the query when advancing one replacement.
    const old=index;
    index=hits.length?0:-1;
    if(!all&&hits.length){
      const same=src=>src.i===h.source.i&&src.n===h.source.n&&src.doc===h.source.doc&&
        src.notes===h.source.notes&&src.footer===h.source.footer;
      let next=old;
      while(next<hits.length&&same(hits[next].source)&&hits[next].start<h.start+value.length)next++;
      index=next%hits.length;
    }
    show();message('已替换 '+targets.length+' 处，可按 Ctrl+Z 撤销。');
  }
  function expanded(value){
    $('replaceRow').hidden=!value;
    $('toggleReplace').setAttribute('aria-expanded',String(value));
    $('toggleReplace').title=value?'收起替换':'展开替换';
  }
  function open(replaceMode){
    if(!host.idle()||preview||isPresenting()||dragging)return;
    formatPainter.stop();
    if(cropping)finishCrop(true);
    endAnnotations();
    const sel=requireValue(getSelection());
    const term=editing?.contains(sel.anchorNode)&&editing.contains(sel.focusNode)?sel.toString():'';
    activeElement().blur();clearEditing();select(null);
    bar.hidden=false;expanded(replaceMode);
    const input=$('findQuery');
    if(term&&!term.includes('\n')&&term.length<100)input.value=term;
    input.focus();input.select();
    scan();
  }
  function bind(){
    bar=element($('workspace'),'div','editOnly');
    bar.id='findBar';bar.hidden=true;
    bar.setAttribute('role','search');
    bar.innerHTML='<div class="findLine">'+
      '<button id="toggleReplace" aria-label="展开替换"></button>'+
      '<input type="text" id="findQuery" placeholder="查找全稿" aria-label="查找全稿" spellcheck="false">'+
      '<output id="findCount" aria-live="polite"></output>'+
      '<button id="findPrev" title="上一处 · Shift+Enter"></button><button id="findNext" title="下一处 · Enter"></button>'+
      '<button id="closeFind" title="关闭 · Esc"></button></div>'+
      '<div class="findLine" id="replaceRow"><input type="text" id="replaceInput" placeholder="替换为" aria-label="替换为" spellcheck="false">'+
      '<button id="replaceCurrent">替换当前</button><button id="replaceAll">全部替换</button></div>'+
      '<div class="findLine findOptions"><label><input id="findCase" type="checkbox">区分大小写</label>'+
      '<label><input id="findNotes" type="checkbox">含备注</label><span id="findScope"></span></div><div id="findExcerpt" hidden></div>';
    iconText($('findPrev'),'upArrow');iconText($('findNext'),'downArrow');
    iconText($('toggleReplace'),'right');iconText($('closeFind'),'close');
    $('findPrev').onclick=()=>stepBy(-1);
    $('findNext').onclick=()=>stepBy(1);
    $('closeFind').onclick=close;
    $('toggleReplace').onclick=()=>{expanded($('replaceRow').hidden);show()};
    $('findQuery').oninput=e=>{if(!(e instanceof InputEvent&&e.isComposing))scan()};
    $('findQuery').addEventListener('compositionend',()=>scan());
    $('findCase').onchange=$('findNotes').onchange=()=>scan();
    $('replaceCurrent').onclick=()=>replace(false);
    $('replaceAll').onclick=()=>replace(true);
    $('notes').addEventListener('scroll',()=>{if(mirror)mirror.scrollTop=$('notes').scrollTop});
    bar.addEventListener('mousedown',e=>{if(eventElement(e).closest('button'))e.preventDefault()});
    window.addEventListener('pointerdown',e=>{
      if(e.target===$('notes'))openedNotes=false;
      if(active()&&!bar.contains(e.target))close();
    },true);
    window.addEventListener('resize',()=>{if(active())show()});
    window.addEventListener('keydown',e=>{
      if(e.isComposing||preview||isPresenting()||document.querySelector('dialog[open],#overview:popover-open'))return;
      const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
      if(mod&&!e.shiftKey&&!e.altKey&&(key==='f'||key==='h')){
        e.preventDefault();e.stopImmediatePropagation();
        open(key==='h');return;
      }
      if(!active())return;
      if(key==='escape'||key==='enter'&&bar.contains(e.target)&&!eventElement(e).matches('button')){
        e.preventDefault();e.stopImmediatePropagation();
        if(key==='escape')close();
        else stepBy(e.shiftKey?-1:1);
      }
    },true);
  }
  return {bind,close};
})();
function closeEfficiency(){
  formatPainter.stop();deckFinder.close();
}
function bindEfficiency(){
  formatPainter.bind();deckFinder.bind();
}
