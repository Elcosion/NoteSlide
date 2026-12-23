'use strict';
// Weights remain ordinary v4 geometry. A missing autoLayout flag is a
// pre-M6 snapshot. Do not reflow such a snapshot just because it was opened.
const AutoFit=(()=>{
  const pending=new Set();
  const active=n=>n?.type==='split'&&((n.direction==='col'&&n.autoLayout)||n.children.some(active));
  const {envelope,solve}=HeightFit;
  function enable(doc){
    for(const s of doc.slides){
      for(const c of Object.values(s.cards))Bento.enableAuto(c);
      Bento.enableFonts(s);
    }
  }
  function touch(s,block){
    if(!block||!['text','table'].includes(block.type))return;
    Bento.enableFont(block);
    const cards=Object.values(s.cards),c=cards.find(c=>c.blocks.includes(block));
    if(!c)return;
    Bento.enableAuto(c);
    if(c.syncGroupId)for(const other of cards)if(other.syncGroupId===c.syncGroupId)Bento.enableAuto(other);
  }

  // Make the same-width text fields and their single-line minima in one
  // detached sheet. Preserve font variables, paragraph spacing, numbering,
  // per-run typography and the actual KaTeX boxes; never clone image data.
  function measure(page,cards){
    const probes=[],metrics=new Map(),sheet=page.cloneNode(false);
    sheet.inert=true;
    Object.assign(sheet.style,{position:'fixed',left:'-20000px',top:'0',visibility:'hidden',
      pointerEvents:'none',contain:'strict',transform:'none'});
    for(const c of cards){
      const box=nodeEl(c).cloneNode(false);
      sheet.append(box);
      for(const b of c.blocks){
        if(b.type!=='text'||b===c.step||b===c.title)continue;
        const body=nodeEl(b).cloneNode(true);
        body.removeAttribute('contenteditable');
        body.classList.remove('overflow','selected','blank');
        // Always request space at the design size, never the last fitted
        // value. Otherwise deletion or resizing cannot recover larger type.
        const base=b.doc.fontSizePt??b.defaultFontSizePt;
        Object.assign(body.style,{height:'auto',alignContent:'start',overflow:'visible',fontSize:base+'pt'});
        const line=body.cloneNode(false);
        const para=body.querySelector('.para')?.cloneNode(false)||document.createElement('div');
        para.className='para';para.textContent='字';
        line.append(para);
        box.append(body,line);
        probes.push({b,body,line});
      }
    }
    if(!probes.length)return metrics;
    document.body.append(sheet);
    // CSS pt -> px = 4/3. Use the unscaled, subpixel box height for lines,
    // and also include any inline ink overflowing the normal line box.
    const height=el=>Math.max(el.getBoundingClientRect().height,el.scrollHeight)*.75;
    try{
      for(const {b,body,line} of probes){
        const min=Math.max(8,height(line));
        metrics.set(b,{min,need:Math.max(min,height(body)),flex:false});
      }
    }finally{sheet.remove()}
    return metrics;
  }

  function sizeText(page,s){
    const fields=[],elements=[],initial=[];
    // Same structure implies the same depth-first block order, including
    // step labels and inline headings. Table cells match by row and column.
    function add(el,role,c,index){
      const doc=docOf(el);
      if(!(doc.autoFontSize??(doc.fontSizePt==null)))return;
      const slot=c?.syncGroupId?JSON.stringify([c.syncGroupId,index,el.dataset.row,el.dataset.col]):undefined;
      // The warning border and scrollbar must not reduce the available box while probing.
      el.classList.remove('overflow');
      fields.push({base:doc.fontSizePt??el.binding.size,role,slot});
      elements.push(el);
      initial.push(el.style.fontSize);
    }
    for(const n of s.elements){
      if(n.type==='text'){
        if(n.doc.autoFontSize)add(nodeEl(n),n.role);
        continue;
      }
      n.blocks.forEach((b,index)=>{
        if(b.type==='text'&&b.doc.autoFontSize)add(nodeEl(b),b.role||b.kind,n,index);
        if(b.type==='table')for(const el of nodeEl(b).querySelectorAll('.cell'))add(el,'cell',n,index);
      });
    }
    for(const n of s.freeElements||[]){
      if(n.type==='free-text')add(nodeEl(n),'body',null,0);
      if(n.type==='free-table')for(const el of nodeEl(n.table).querySelectorAll('.cell'))add(el,'cell',null,0);
    }
    const setSize=(i,pt)=>{
      const el=elements[i],value=pt+'pt';
      if(el.style.fontSize!==value)el.style.fontSize=value;
    };
    const result=FontFit.solve(fields,batch=>{
      for(const {index,pt} of batch)setSize(index,pt);
      return batch.map(({index})=>{
        const el=elements[index];
        return el.classList.contains('blank')||
          (el.scrollHeight<=el.clientHeight&&el.scrollWidth<=el.clientWidth);
      });
    });
    result.forEach((pt,i)=>setSize(i,pt));
    if(editing&&page.contains(editing))syncFontSize();
    return elements.some((el,i)=>el.style.fontSize!==initial[i]);
  }
  // Remove the previous inset before measuring, otherwise it feeds back
  // into both the minimum-height and the font-size probes on every edit.
  function alignmentSlots(page,s){
    const groups=new Map();
    for(const card of Object.values(s.cards)){
      card.blocks.forEach((b,index)=>{
        if(b.type!=='text'&&b.type!=='table')return;
        if(!b.verticalAlign&&!page.doc.theme.surface)return;
        const el=nodeEl(b);
        if(!el)return;
        const table=b.type==='table',mode=b.verticalAlign||'auto';
        // Older explicit text settings are already rendered by drawSlide.
        if(!table&&mode!=='auto'&&!page.doc.theme.surface)return;
        const target=table?el.firstElementChild:el;
        const key=card.syncGroupId?JSON.stringify([card.syncGroupId,index,mode]):b;
        if(!groups.has(key))groups.set(key,[]);
        const prop=table?'top':'paddingTop';
        groups.get(key).push({el,target,table,prop,mode,block:b,previous:target.style[prop]});
        if(!table){el.style.alignContent='start';el.style.paddingTop=''}
      });
    }
    for(const n of s.freeElements||[]){
      if(n.type!=='free-table')continue;
      const el=nodeEl(n),target=el.firstElementChild;
      groups.set(n,[{el,target,table:true,prop:'top',mode:n.table.verticalAlign||'auto',block:n,previous:target.style.top}]);
    }
    return groups;
  }
  function alignBlocks(groups){
    // DOM reads precede all writes. Ratios cancel the current stage zoom.
    for(const slots of groups.values())for(const item of slots){
      const {el,target,table,block}=item;
      const height=item.height=block.rect.h;
      const slot=el.getBoundingClientRect().height;
      const actual=table?target.getBoundingClientRect().height:
        el.firstElementChild?el.lastElementChild.getBoundingClientRect().bottom-
          el.firstElementChild.getBoundingClientRect().top:0;
      item.content=slot?height*actual/slot:0;
    }
    let dirty=false;
    for(const slots of groups.values()){
      const inset=HeightFit.align(slots,slots[0].mode);
      for(const {target,prop,previous} of slots){
        target.style[prop]=inset>0?inset+'pt':'';
        if(previous!==target.style[prop])dirty=true;
      }
    }
    return dirty;
  }
  function fitPage(page){
    const s=page.doc.slides[+page.dataset.index];
    const groups=new Map();
    // Re-evaluate intrinsic boxes on edits even when a card has no inner split.
    const fitted=Object.values(s.cards).filter(c=>c.paperSize?.mode==='fit');
    let resizedCard=false;
    if(fitted.length){
      const previous=fitted.map(c=>c.rect);
      const positions=Bento.layout(s,page.doc.theme);
      resizedCard=fitted.some((c,i)=>previous[i].w!==c.rect.w||previous[i].h!==c.rect.h);
      if(resizedCard){
        projectPills(page,s,positions);
        if(s===slide())showQuick();
      }
    }
    for(const c of Object.values(s.cards)){
      if(!active(c.contentTree))continue;
      const id=c.syncGroupId||c;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(c);
    }
    const alignments=alignmentSlots(page,s);
    const metrics=measure(page,[...groups.values()].flat());
    let dirty=false;
    for(const cards of groups.values()){
      const group=cards.map(c=>{
        const [,top,,bottom]=Bento.contentPadding(c,s,page.doc.theme);
        const padding=top+bottom,h=c.rect.h;
        return {node:c.contentTree,h:h-padding*Math.min(1,h/(padding+10)),m:envelope(c.contentTree,metrics)};
      });
      if(solve(group))dirty=true;
    }
    if(dirty)projectPills(page,s,Bento.layout(s,page.doc.theme));
    const decimals=page.querySelectorAll('.decimalCell');
    for(const el of decimals){el.classList.remove('numberAligned');el.style.removeProperty('--number-inset')}
    const resized=sizeText(page,s);
    if(decimals.length)alignTableNumbers(decimals);
    const aligned=alignBlocks(alignments);
    for(const c of Object.values(s.cards))if(c.step)alignStepNumber(c,nodeEl(c));
    return resizedCard||aligned||resized||dirty;
  }
  function flush(target){
    for(const page of target?[target]:[...pending]){
      if(!pending.delete(page))continue;
      clearTimeout(page.autoTimer);
      if(!page.isConnected||page.deferred||page.doc!==project||pages[page.dataset.index]!==page)continue;
      if(fitPage(page)){
        page.autoProjecting=true;
        try{changed(page,0)}finally{delete page.autoProjecting}
      }
    }
  }
  function queue(page,delay){
    if(page.autoProjecting||page.deferred||page.doc!==project)return;
    const s=project.slides[+page.dataset.index];
    if(!s||!s.freeElements?.length&&!s.elements.some(n=>n.type==='text'?n.doc.autoFontSize:
      active(n.contentTree)||n.blocks.some(b=>b.doc?.autoFontSize||b.type==='table'||b.verticalAlign==='auto'||(b.type==='text'&&page.doc.theme.surface))))return;
    pending.add(page);
    clearTimeout(page.autoTimer);
    if(!delay&&!dragging)return flush(page);
    page.autoTimer=setTimeout(()=>{
      if(page.isConnected&&page===pages[current]&&(dragging||cropping))return queue(page,true);
      flush(page);
    },120);
  }
  document.fonts.addEventListener('loadingdone',()=>{for(const p of pages)queue(p,true)});
  return {enable,touch,changed:queue,flush,fitPage};
})();
