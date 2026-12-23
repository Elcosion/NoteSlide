'use strict';
// Copy-on-write boundary for file and live edits. Only the caller publishes
// the final, validated model. Selection never walks hidden or detached slots.
const AITransactions=(()=>{
  const kinds={
    set_notes:'slide',set_citation:'slide',set_layout:'layout',move_card:'card',add_free_text:'slide',
    update_text:'text',update_table:'table',set_cell:'table',set_table_style:'table',
    replace_image:'image',add_annotation:'image',align_plots:'image',move_element:'free',
    set_style:'style',fix_overflow:'fit',change_theme:'theme'
  };
  const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  const marked=n=>Object.values(n?.manualOverrides||{}).some(Boolean);
  const typeOf=n=>n.type?.replace(/^free-/,'')||'slide';
  /** @returns {never} */
  function fail(reason,code='INVALID_OPERATION'){
    throw Object.assign(Error(code+': '+reason),{code});
  }
  function entries(s){
    const nodes=/** @type {any[]} */([{s,n:s,c:null}]);
    for(const n of s.elements){
      const c=n.type==='card'?n:null;
      nodes.push({s,n,c});
      if(c)for(const b of c.blocks)if(!b.detachedId)nodes.push({s,n:b,c});
    }
    for(const n of s.freeElements||[]){
      const c=n.placement?.mode==='anchored'?s.cards[n.placement.parentCardId]:null;
      nodes.push({s,n,c});
    }
    return nodes;
  }
  function conditional(selector,context){
    const tests=selector==null?[]:Array.isArray(selector)?selector:[selector];
    if(!tests.length&&selector!=null)fail('选择器不能为空');
    const overflow=new Set(context.overflowIds||[]);
    const conditions=tests.map(key=>{
      if(typeof key==='string'&&/^fontSize<\d+(\.\d+)?$/.test(key)){
        const threshold=Number(key.slice(9));
        return ({n})=>typeOf(n)==='text'&&(context.fontSizes?.[n.id]??n.doc?.fontSizePt??n.defaultFontSizePt)<threshold;
      }
      switch(key){
        case 'all_main_slides':return ({s})=>!s.isBackup;
        case 'all_backup_slides':return ({s})=>!!s.isBackup;
        case 'page.title':return ({n})=>['page-title','cover-title','thanks-title','section-title'].includes(n.role);
        case 'card.accent':return ({n})=>n.type==='card'&&!!n.accent;
        case 'type:table':case 'type:image':case 'type:card':case 'type:text':return ({n})=>typeOf(n)===key.slice(5);
        case 'has_overflow':return ({n})=>overflow.has(n.id)||overflow.has(n.table?.id);
        case 'missing_citation':return ({s})=>!s.citation||!plain(s.citation).trim();
        case 'linked_images':return ({n})=>typeOf(n)==='image'&&!!n.imageSource?.linked;
        case 'manual_override':return ({n,c})=>marked(n)||marked(c)||marked(n.table);
        case '!manual_override':return ({n,c})=>!marked(n)&&!marked(c)&&!marked(n.table);
        default:return fail('未知选择器 '+key);
      }
    });
    return item=>conditions.every(test=>test(item));
  }
  function select(doc,e,context){
    const kind=kinds[e.action];
    if(typeof e.action!=='string'||!Object.hasOwn(kinds,e.action))fail('未知操作 '+e.action);
    if(kind==='theme'){
      if(e.selector!=null||e.slideId!=null||e.index!=null||e.cardId!=null||e.elementId!=null)fail('全稿主题不能限定局部范围');
      return [{s:null,c:null,n:doc}];
    }
    AIEdit.resolve(doc,e);
    const add=e.action==='add_free_text';
    const target=add?null:e.elementId;
    if(e.index!=null&&(!Number.isSafeInteger(e.index)||!doc.slides[e.index-1]))fail('页号从 1 开始');
    if(e.index==null&&target==null&&e.selector==null)fail('请指定页、目标或选择器');
    const pages=e.index!=null?[doc.slides[e.index-1]]:doc.slides;
    const test=conditional(e.selector,context);
    const items=pages.flatMap(s=>{
      const card=e.cardId??e.cardKey??(e.cardIndex!=null?aiCards(s)[e.cardIndex-1]?.id:null);
      if(e.cardIndex!=null&&!card)fail('未找到指定便签');
      return entries(s).filter(item=>{
        const {n,c}=item,t=typeOf(n);
        if(card!=null&&card!==c?.id&&card!==c?.cardKey)return false;
        if(e.blockIndex!=null&&n!==c?.blocks[e.blockIndex-1])return false;
        if(target!=null&&![n.id,n.table?.id,n.elementKey].includes(target))return false;
        if(!test(item))return false;
        switch(kind){
          case 'slide':return n===s;
          case 'layout':return card?n===c:n===s;
          case 'free':return n.type?.startsWith('free-');
          case 'style':return e.slot!=null||e.tinted!=null||e.accentColor!=null||n.type==='card'&&e.color!=null?
            n.type==='card'&&e.fontSizePt==null:t==='text';
          case 'fit':return ['text','table'].includes(t)&&(target!=null||context.overflowIds?.includes(n.id)||context.overflowIds?.includes(n.table?.id));
          default:return t===kind;
        }
      });
    });
    if(!items.length&&(e.selector==null||target!=null||e.cardId!=null))fail('未找到目标 '+(target||e.cardId||e.index));
    if(items.length>1&&(target!=null||e.selector==null&&e.action!=='align_plots'&&e.action!=='fix_overflow'))fail('匹配到多个对象，请指定 elementId 或选择器');
    return items;
  }
  // A table's internal grid can change without moving its outer frame.
  // Compare the actual draft, including implicit changes from replacing rows.
  function tableState(n,style){
    if(!n)return [];
    const list=n.elements?allCards(n):n.type==='card'?n.blocks:[n.table||n];
    return list.filter(t=>t.type==='table').map(t=>style?
      [t.id,t.tableStyle,t.hasHeaderRow,t.highlightRows,t.highlightCols,t.colAligns,t.striped,
        t.verticalAlign,t.fontSizePt,t.compact,t.rows.flatMap((row,i)=>row.flatMap((cell,j)=>
          cell.cellFill||cell.cellInk?[[i,j,cell.cellFill,cell.cellInk]]:[]))]:
      [t.id,t.rows.map(row=>row.length),t.colWeights,t.rowHeightsPt,t.merges,t.compact,t.hasHeaderRow,t.fontSizePt]);
  }
  function tableDelta(a,b){
    const keys=[];
    if(changed(tableState(a,false),tableState(b,false)))keys.push('size');
    if(changed(tableState(a,true),tableState(b,true)))keys.push('style');
    return keys;
  }
  function relevant(e,item){
    const t=item.n.table||item.n;
    if(e.action==='update_table'){
      item.tableDraft=AIEdit.tableDraft(t,e);
      return tableDelta(t,item.tableDraft);
    }
    if(e.action==='fix_overflow'&&t.type==='table')return ['size','style'];
    switch(e.action){
      case 'move_element':case 'set_layout':case 'move_card':return ['position','size'];
      case 'align_plots':return ['position','size','crop'];
      case 'add_annotation':return ['annotations'];
      case 'set_style':case 'set_table_style':case 'fix_overflow':return ['style'];
      default:return [];
    }
  }
  function blocked(target,e,respect){
    const {s,c,n}=target,protectedKeys=relevant(e,target);
    let skip=false;
    for(const item of [s,c,n,n.table].filter(Boolean)){
      const p=item.aiPermissions,lock=item.aiLock;
      if(lock?.lockText&&['update_text','set_notes','set_citation','set_cell','update_table','add_free_text'].includes(e.action)||
        lock?.lockImage&&['replace_image','align_plots'].includes(e.action)||lock?.lockAnnotations&&e.action==='add_annotation')
        fail('操作受限 '+item.id,'AI_LOCKED');
      if(item.locked||lock?.locked)fail('对象已锁定 '+item.id,'AI_LOCKED');
      if((p?.lockGeometry||lock?.lockLayout)&&protectedKeys.some(k=>k==='position'||k==='size'))fail('禁止移动或调整尺寸 '+item.id,'AI_LOCKED');
      if(p?.allowText===false&&['update_text','set_citation','set_notes','set_cell','update_table','add_free_text'].includes(e.action))
        fail('禁止修改文字 '+item.id,'AI_LOCKED');
      if(respect&&protectedKeys.some(k=>item.manualOverrides?.[k]))skip=true;
    }
    return skip;
  }
  // Catch collateral edits as well, e.g. synchronized card weights, anchored
  // elements following another card, or a layout change moving a locked peer.
  function protect(before,after,respect=true){
    const byId=new Map(after.slides.map(s=>[s.id,s]));
    for(const s of before.slides){
      const list=entries(s).filter(({n})=>n.aiPermissions||n.locked||n.aiLock||marked(n)||marked(n.table)||n.table?.aiPermissions||n.table?.aiLock);
      if(!list.length)continue;
      const next=byId.get(s.id);
      const byNode=new Map(next?entries(next).map(({n})=>[n.id,n]):[]);
      for(const {n:a} of list){
        const b=byNode.get(a.id);
        if(!changed(a,b))continue;
        const deny=reason=>fail(a.id+' '+reason,'AI_LOCKED');
        if(a.locked||a.aiLock?.locked||a.table?.aiLock?.locked)deny('已锁定');
        const permissions=[a.aiPermissions,a.table?.aiPermissions];
        const p={lockData:permissions.some(v=>v?.lockData),allowText:!permissions.some(v=>v?.allowText===false),
          lockGeometry:permissions.some(v=>v?.lockGeometry)||a.aiLock?.lockLayout||a.table?.aiLock?.lockLayout};
        if(p?.lockData||p?.allowText===false){
          const asSlide=n=>n===s||n===next?n:{elements:n?[n]:[]};
          const result=AIGuard.inspect(asSlide(a),asSlide(b),{allowProseEdits:p.allowText!==false,
            protectNumbersAndUnits:!!p.lockData,protectFormulas:!!p.lockData,protectImages:!!p.lockData},before.assets,after.assets);
          if(p.lockData&&result.violations.some(v=>v.kind==='numbers'))
            AIGuard.reject(result.violations.map(v=>({...v,slideId:s.id,elementId:a.id})));
          if(!result.ok)deny('不允许更新文字或数据');
        }
        const delta=(...keys)=>keys.some(k=>changed(a[k],b?.[k]));
        const moved=a.rect?.x!==b?.rect?.x||a.rect?.y!==b?.rect?.y;
        const grid=tableDelta(a,b);
        const resized=a.rect?.w!==b?.rect?.w||a.rect?.h!==b?.rect?.h||grid.includes('size');
        if(p?.lockGeometry&&(moved||resized||delta('imageCrop','imageTransform','plotBox')||
          a.type==='card'&&changed(a.blocks.map(n=>n.rect),b?.blocks?.map(n=>n.rect))))deny('位置和尺寸已锁定');
        if(!respect)continue;
        if([a.manualOverrides,a.table?.manualOverrides].some(m=>m&&(m.position&&moved||m.size&&resized||
          m.crop&&delta('imageCrop','imageTransform','plotBox')||m.annotations&&delta('annotations','magnifiers')||
          m.style&&(grid.includes('style')||delta('style','accent','tinted')||changed(AIEdit.styleSignature(a.doc),AIEdit.styleSignature(b?.doc))))))
          fail(a.id+' 关联修改会覆盖人工调整','MANUAL_OVERRIDE');
      }
    }
  }
  function style(n,e){
    const color=e.accentColor??e.color;
    if(color!=null&&!/^#[\da-f]{6}$/i.test(color))fail('需要 HEX 色值');
    if(n.type==='card'){
      if(e.tinted!=null){
        if(typeof e.tinted!=='boolean')fail('tinted 必须是布尔值');
        n.tinted=e.tinted;
      }
      if(e.slot!=null){
        if(!Number.isSafeInteger(e.slot)||e.slot<0||e.slot>5)fail('slot 范围是 0–5');
        n.accent.slot=e.slot;delete n.accent.customColor;
      }
      if(color!=null)n.accent.customColor=color;
    }else{
      if(e.fontSizePt!=null){
        if(!Number.isFinite(e.fontSizePt)||e.fontSizePt<6||e.fontSizePt>200)fail('字号需在 6–200 pt 之间');
        n.doc.fontSizePt=e.fontSizePt;n.doc.autoFontSize=false;
      }
      if(color!=null)for(const b of n.doc.blocks)for(const r of b.runs)r.color=color;
    }
  }
  function update(doc,e,{s,c,n,tableDraft},asset){
    switch(e.action){
      case 'change_theme':AIEdit.apply(doc,e);break;
      case 'set_notes':
        if(typeof e.notes!=='string')fail('需要备注文本');
        s.notes=e.notes;break;
      case 'set_citation':
        if(typeof e.citation!=='string')fail('需要文献文本');
        if(e.citation.trim())s.citation=aiRich(e.citation);else delete s.citation;
        break;
      case 'replace_image':
        doc.assets[asset.id]=asset;
        FigureModel.apply(n,asset,null,null);
        break;
      case 'move_element':Placement.position(s,n,RelativeLayout.solve(s,e,{...n.rect,...e.rect}));break;
      case 'add_free_text':{
        if(typeof e.text!=='string')fail('需要文本内容');
        const rect=RelativeLayout.solve(s,e);
        const free=aiFree({...e,type:'free-text',rect},s.freeElements?.length||0,new Map(),null);
        const ids=new Set(doc.slides.flatMap(page=>[page.id,...allCards(page).map(x=>x.id),...(page.freeElements||[]).map(x=>x.id)]));
        aiIdentity(free,e,'element',ids);
        Placement.append(s,Placement.free(free));
        return free.id;
      }
      case 'update_table':Object.assign(n.table||n,tableDraft);break;
      case 'set_table_style':{
        if(!Object.hasOwn(TableStyle.presets,e.tableStyle))fail('未知表格样式');
        const t=n.table||n;
        t.tableStyle=e.tableStyle;delete t.striped;
        break;
      }
      case 'set_style':style(n,e);break;
      case 'fix_overflow':
        if(n.doc){
          n.doc.autoFontSize=true;
          n.doc.fontSizePt=Math.max(11,(n.doc.fontSizePt??n.defaultFontSizePt??16)-1);
        }else (n.table||n).compact=true;
        break;
      default:
        AIEdit.apply(doc,{...e,index:doc.slides.indexOf(s)+1,slideId:s.id,elementId:n.id,cardId:n.type?.startsWith('free-')?undefined:c?.id,cardKey:undefined,
          cardIndex:undefined,blockIndex:undefined});
    }
    return n.id;
  }
  // Validate an individual data edit before the next one runs. A later edit
  // restoring a forbidden number must not conceal the original violation.
  function dataSubject(action,n){
    switch(action){
      case 'set_notes':return {notes:n.notes};
      case 'set_citation':return {citation:n.citation};
      case 'update_text':case 'set_cell':case 'update_table':case 'add_annotation':case 'replace_image':
        return {elements:[n]};
    }
  }
  function applyChecked(doc,e,item,asset,allow,respect){
    const {n,c,s}=item;
    const locked=[n,c,s,n.table].some(x=>x?.aiPermissions?.lockData);
    const source=!allow||locked?dataSubject(e.action,n):null;
    const prior=source&&structuredClone(source);
    const draft=e.action==='update_text'?AIEdit.textDraft(n,e.text,respect&&[n,c,s].some(x=>x?.manualOverrides?.style)):null;
    const id=draft?n.id:update(doc,e,item,asset);
    if(prior){
      const next=dataSubject(e.action,draft?{...n,doc:{...n.doc,blocks:draft.blocks}}:n);
      const policy=locked?{...doc.aiGuard,protectNumbersAndUnits:true,protectFormulas:true,protectImages:true}:doc.aiGuard;
      const {ok,violations}=AIGuard.inspect(prior,next,policy);
      if(!ok){
        if(locked&&!violations.some(v=>v.kind==='numbers'))fail(n.id+' 不允许更改数据','AI_LOCKED');
        const info=violations.map(v=>({...v,slideId:s.id,slideIndex:doc.slides.indexOf(s)+1,elementId:n.id}));
        AIGuard.reject(info,true);
      }
    }
    if(draft?.unmappable)return null;
    if(draft)n.doc.blocks=draft.blocks;
    return id;
  }
  async function align(doc,e,items,images){
    const pages=new Map();
    for(const {n,s} of items){
      const asset=doc.assets[n.imageAssetId];
      if(!asset)fail('缺少实验图 '+n.id);
      const metrics=await images.measure(asset,n,e.plotBoxes?.[n.id]);
      if(!pages.has(s))pages.set(s,[]);
      pages.get(s).push({...metrics,n,rect:RelativeLayout.locate(s,n.id)});
    }
    for(const [s,rows] of pages){
      const fit=PlotBox.align(rows);
      if(!fit)return fail('无法对齐绘图区 '+s.id);
      rows.forEach(({n,plotBox},i)=>{n.plotBox=plotBox;n.imageTransform=fit.transforms[i]});
    }
  }
  async function apply(before,request,context=/** @type {any} */({})){
    if(context.deckRevision!=null)AIEdit.checkRevision(request.expectedRevision,context.deckRevision);
    if(!Array.isArray(request.operations)||!request.operations.length)fail('需要非空 operations');
    const doc=structuredClone(before),respect=request.respectManualOverrides!==false;
    const changes=/** @type {any[]} */([]),skipped=/** @type {any[]} */([]);
    let index=0;
    try{
      for(const operation of request.operations){
        index++;
        const e=structuredClone(operation);
        const action=e.action??=e.op;
        const items=select(doc,e,context).filter(item=>{
          if(!blocked(item,e,respect))return true;
          skipped.push({index,action,slideId:item.s?.id,elementId:item.n.id,reason:'manual_override'});
          return false;
        });
        if(!items.length)continue;
        const images=context.images??(typeof TransactionImages!=='undefined'?TransactionImages:null);
        const asset=action==='replace_image'?await images.decode(e.dataUrl):null;
        if(action==='align_plots')await align(doc,e,items,images);
        for(const item of items){
          const elementId=action==='align_plots'?item.n.id:applyChecked(doc,e,item,asset,request.allowDataChange===true,respect);
          if(elementId===null){
            skipped.push({index,action,slideId:item.s.id,elementId:item.n.id,reason:'manual_style_unmappable'});
            continue;
          }
          changes.push({index,action,slideId:item.s?.id,elementId});
        }
      }
      AIEdit.guard(before,doc,request.allowDataChange===true,respect);
      return {doc,changes,skipped};
    }catch(error){
      const v=error.violations?.[0];
      if(v&&!error.individual){
        const group=changes.filter(x=>x.slideId===v.slideId);
        index=group.find(x=>v.field.includes('#'+x.elementId))?.index??group[0]?.index??index;
      }
      if(!error.code)error.code='INVALID_OPERATION';
      error.operationIndex=index;
      error.message='operations['+(index-1)+'] '+error.message;
      throw error;
    }
  }
  return {apply,protect};
})();
