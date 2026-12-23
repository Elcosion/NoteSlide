'use strict';
// Operations work on the expanded model only. The caller validates, renders
// and publishes the draft after guard() compares it to the opening revision.
const AIEdit=(()=>{
  function fail(reason,code='INVALID_EDIT'){
    throw Object.assign(Error(code+': '+reason),{code});
  }
  function checkRevision(expected,actual){
    if(expected!=null&&expected!==actual)fail('工程已变更，请重新 inspect；当前版本 '+actual,'CONFLICT_REVISION');
  }
  const cards=s=>s.elements.filter(n=>n.type==='card');
  function unique(nodes,key,alias){
    if(typeof key!=='string'||!key)fail('无效 ID');
    const exact=nodes.find(n=>n.id===key);
    if(exact)return exact;
    const hits=nodes.filter(n=>n[alias]===key);
    if(hits.length!==1)fail(hits.length?'别名重复，请改用永久 ID':'未找到对象 '+key);
    return hits[0];
  }
  function resolve(doc,e){
    const sid=e.slideId??e.slideKey,cid=e.cardId??e.cardKey;
    if(sid!=null)e.index=doc.slides.indexOf(unique(doc.slides,sid,'slideKey'))+1;
    if(cid!=null){
      if(e.index==null){
        const target=unique(doc.slides.flatMap(cards),cid,'cardKey');
        e.index=doc.slides.findIndex(s=>cards(s).includes(target))+1;
      }
      const s=doc.slides[e.index-1];
      if(!s)fail('未找到目标页');
      const c=unique(cards(s),cid,'cardKey');
      e.cardIndex=aiCards(s).indexOf(c)+1;
      if(!e.cardIndex&&e.action==='image')fail('结论条不支持换图');
    }
  }
  function target(s,c,e,type){
    let list=c?c.blocks:[...s.elements.filter(n=>n.type==='text'),...(s.freeElements||[])];
    if(!c&&e.elementId!=null)list=list.concat(cards(s).flatMap(n=>n.blocks));
    if(e.blockIndex!=null){
      if(!c||!Number.isSafeInteger(e.blockIndex)||e.blockIndex<1)fail('请指定便签和从 1 开始的块序号');
      list=list.slice(e.blockIndex-1,e.blockIndex);
    }
    if(e.elementId!=null)list=list.filter(n=>n.id===e.elementId||n.table?.id===e.elementId);
    else if(!c)fail('请指定 cardId 或 elementId');
    const hits=list.filter(n=>n.type===type||n.type==='free-'+type);
    if(hits.length!==1)fail(hits.length?'有多个匹配块，请指定 elementId 或 blockIndex':'未找到匹配的 '+type+' 元素');
    return hits[0].type==='free-table'?hits[0].table:hits[0];
  }
  function asText(value){
    if(typeof value!=='string'&&!Number.isFinite(value))fail('需要文本或有效数值');
    return String(value);
  }
  function cell(t,e){
    const i=e.row-1,j=e.col-1;
    if(!Number.isSafeInteger(e.row)||!Number.isSafeInteger(e.col)||!t.rows[i]?.[j])fail('row 和 col 从 1 开始，且必须在表内');
    const span=TableMerge.at(t,i,j);
    if(span&&(span.row!==i||span.col!==j))fail('请修改合并区域左上角的单元格');
    t.rows[i][j]={...t.rows[i][j],blocks:aiRich(asText(e.value)).blocks};
  }
  function tableDraft(node,e){
    const t={...node};
    if(e.table!=null){
      if(!Array.isArray(e.table)||!e.table.every(Array.isArray))fail('表格应为二维数组');
      const rows=e.table.map(row=>row.map(asText));
      const replacement=aiTable({...e,table:rows},makeTable);
      if(replacement.rows[0].length!==t.rows[0].length){
        t.colAligns=replacement.colAligns;t.colWeights=replacement.colWeights;
      }
      // Replacing cell content must not erase a curated cell background or ink.
      t.rows=replacement.rows.map((row,i)=>row.map((cell,j)=>({...t.rows[i]?.[j],blocks:cell.blocks})));
      if(t.rowHeightsPt)t.rowHeightsPt=Object.fromEntries(Object.entries(t.rowHeightsPt).filter(([i])=>+i<rows.length));
      if(t.highlightCols)t.highlightCols=t.highlightCols.filter(i=>i<rows[0].length);
      if(!TableMerge.valid(t.merges,rows.length,rows[0].length))t.merges=[];
      if(t.highlightRows)t.highlightRows=t.highlightRows.filter(i=>i<rows.length);
    }
    for(const k of ['hasHeaderRow','highlightRows','highlightCols','colAligns','colWeights','rowHeightsPt','striped','compact','merges','tableStyle','fontSizePt','verticalAlign']){
      if(e[k]!=null)t[k]=structuredClone(e[k]);
    }
    if(!validTable(t,()=>{}))fail('无效的表头、行索引、列设置或合并范围');
    return t;
  }
  function annotate(b,a){
    if(!b.imageAssetId||!['rect','arrow','label','magnifier'].includes(a?.type))fail('请指定有效的图片和标注类型');
    const lens=a.type==='magnifier',key=lens?'magnifiers':'annotations';
    const list=[...(b[key]||[])],id=a.id??uid();
    const i=list.findIndex(n=>n.id===id);
    const defaults=lens?{shape:'rect',lineWidthPt:1.5,borderColor:'#FF3B30',showConnectors:true}:
      {color:'#FF3B30',...(a.type==='label'?{fontSizePt:13}:{strokePt:2})};
    const item={...defaults,...list[i],...a,id};
    if(lens)delete item.type;
    list[i<0?list.length:i]=item;
    if(!(lens?Inset.valid(list):validAnnotations(list)))fail('标注需要有效颜色与 [0,1] 范围内的坐标');
    b[key]=list;
  }
  function setLayout(doc,s,c,e){
    if(e.layout!=null&&e.layout!==s.sourceTemplate){
      if(!Object.hasOwn(layouts,e.layout))fail('未知版式');
      switchLayout(s,e.layout,doc);
      if(c)c=unique(cards(s),c.id,'cardKey');
    }
    function auto(n){
      if(n?.type!=='split')return;
      n.autoLayout=e.autoLayout;
      n.children.forEach(auto);
    }
    if(e.autoLayout!=null){
      if(typeof e.autoLayout!=='boolean')fail('autoLayout 必须为布尔值');
      for(const item of c?[c]:cards(s))auto(item.contentTree);
    }
    if(e.weights!=null){
      const root=c?c.contentTree:s.bento;
      if(root?.type!=='split'||!Array.isArray(e.weights)||e.weights.length!==root.children.length||
        !e.weights.every(v=>Number.isFinite(v)&&v>0&&v<1e6))fail('权重数量应匹配根分割的子项数，且均为正数');
      root.weights=e.weights.slice();
      if(c)root.autoLayout=e.autoLayout??false;
    }
    if(c?.syncGroupId){
      function copy(src,dst){
        if(src?.type!=='split')return;
        dst.autoLayout=src.autoLayout;dst.weights=src.weights.slice();
        src.children.forEach((child,i)=>copy(child,dst.children[i]));
      }
      for(const peer of cards(s))if(peer!==c&&peer.syncGroupId===c.syncGroupId)copy(c.contentTree,peer.contentTree);
    }
    Bento.layout(s,doc.theme);
  }
  function theme(doc,e){
    if(e.surfacePreset!=null){
      doc.theme.surface=surfacePreset(e.surfacePreset);
      doc.typography=masterFonts(e.surfacePreset);
    }
    if(e.presetId!=null){
      const p=presets.find(n=>n.id===e.presetId);
      if(!p)fail('未知配色');
      if(p)Object.assign(doc.theme,{presetId:p.id,palette:p.palette.slice()});
    }
    if(e.palette!=null){
      if(!Array.isArray(e.palette)||e.palette.length!==6||!e.palette.every(x=>/^#[a-f0-9]{6}$/i.test(x)))fail('请提供六个 HEX 色值');
      doc.theme.palette=e.palette.slice();
    }
    if(e.typography!=null)doc.typography={...masterFonts(doc.theme.surface?.presetId),...doc.typography,...e.typography};
  }
  const inlineKeys=['bold','italic','underline','sup','sub','accent','color','fontPreset'];
  const marks=run=>Object.fromEntries(inlineKeys.filter(k=>run[k]!=null).map(k=>[k,run[k]]));
  function styleSignature(doc){
    if(!doc)return null;
    return [doc.fontSizePt,doc.autoFontSize,doc.fontPreset,doc.align,doc.lineHeight,doc.listType,
      doc.blocks.map(b=>[marks(b),b.listType,b.align,b.lineHeight,b.fontSizePt,
        b.runs.map(r=>JSON.stringify([r.type,marks(r)])).filter((v,i,a)=>!i||v!==a[i-1])])];
  }
  function textDraft(n,text,protectedStyle){
    const parsed=aiRich(asText(text)).blocks,old=n.doc.blocks;
    // Keep paragraph metrics and the live headerRow alias. For a manual
    // style, only one-to-one paragraphs with a single text style can be
    // safely reworded. A moving run boundary has no dependable new offset.
    const blocks=parsed.map((b,i)=>({...old[i],listType:undefined,...b}));
    if(!protectedStyle)return {blocks,unmappable:false};
    if(parsed.length!==old.length)return {blocks,unmappable:true};
    const mapped=[];
    for(const [i,b] of parsed.entries()){
      const prior=old[i],runs=prior.runs;
      if(b.listType&&b.listType!==prior.listType)return {blocks,unmappable:true};
      const single=runs.length&&runs.every(r=>r.type==='text'&&!differs(marks(r),marks(runs[0])));
      const plain=b.runs.every(r=>r.type==='text');
      if(!single||!plain||!b.runs.length){
        if(differs(runs,b.runs))return {blocks,unmappable:true};
        mapped.push(prior);continue;
      }
      const style=marks(runs[0]);
      if(b.runs.some(r=>Object.keys(marks(r)).some(k=>style[k]!==r[k])))return {blocks,unmappable:true};
      mapped.push({...prior,runs:b.runs.map(r=>({...r,...style}))});
    }
    return {blocks:mapped,unmappable:false};
  }
  function apply(doc,e){
    resolve(doc,e);
    if(e.action==='change_theme')return theme(doc,e);
    const s=doc.slides[e.index-1];
    if(!s)fail('请指定有效的 slideId');
    const cid=e.cardId??e.cardKey;
    const c=cid!=null?unique(cards(s),cid,'cardKey'):aiCards(s)[e.cardIndex-1];
    if(e.cardIndex!=null&&!c)fail('未找到指定便签');
    switch(e.action){
      case 'update_text':{
        const n=target(s,c,e,'text');
        const draft=textDraft(n,e.text,n.manualOverrides?.style||c?.manualOverrides?.style);
        if(draft.unmappable)fail('manual_style_unmappable','MANUAL_OVERRIDE');
        n.doc.blocks=draft.blocks;
        break;
      }
      case 'set_cell':cell(target(s,c,e,'table'),e);break;
      case 'update_table':{
        const n=target(s,c,e,'table');
        Object.assign(n,tableDraft(n,e));break;
      }
      case 'add_annotation':annotate(target(s,c,e,'image'),e.annotation);break;
      case 'set_layout':setLayout(doc,s,c,e);break;
      case 'move_card':{
        const t=unique(cards(s),e.targetCardId,'cardKey'),p=e.position??'swap';
        if(!c||!['swap','left','right','top','bottom'].includes(p)||!Bento.dock(s,c,t,p==='swap'?'center':p))fail('无法将便签移动到该位置');
        break;
      }
      default:fail('未知编辑操作');
    }
  }
  // Check the final model, not just the requested operation. Replacing pages,
  // restoring snapshots and indirect changes to sibling geometry must obey locks.
  const differs=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  const localCards=s=>allElements(s).filter(n=>n.type==='card');
  const members=n=>n.type==='card'?n.blocks:allCards(n);
  function text(n){
    return [n.notes,n.citation,members(n).filter(b=>b.doc||b.rows).map(b=>[b.id,b.doc,b.rows])];
  }
  function images(n,annotations=false){
    return members(n).filter(b=>b.type==='image'||b.type==='free-image').map(b=>annotations?
      [b.id,b.annotations,b.magnifiers]:[b.id,b.imageAssetId,b.imageCrop,b.imageTransform,b.imageSource,b.compareAssetId]);
  }
  // Ignore content and duplicated Bento views when checking a layout-only
  // lock. A new number in a cell is fine; adding an entire row is structural.
  const contentKeys=new Set(['doc','notes','citation','annotations','magnifiers','imageAssetId',
    'imageSource','imageCrop','imageTransform','headerRow','blocks','bannerLeft','bannerRight','cards']);
  function geometry(node){
    return JSON.stringify(node,(k,v)=>k==='rows'&&Array.isArray(v)?v.length:contentKeys.has(k)?undefined:v);
  }
  function guard(before,after,allowDataChange=false,respect=true){
    if(typeof AITransactions!=='undefined')AITransactions.protect(before,after,respect);
    const styles=differs([before.theme,before.typography],[after.theme,after.typography]);
    function verify(a,b,moved=false){
      const l=a.aiLock;
      if(!l||!(l.locked||l.lockText||l.lockLayout||l.lockImage||l.lockAnnotations))return;
      function denied(what){fail((a.type==='card'?'便签 ':'页面 ')+a.id+' 已锁定，不能修改'+what,'AI_LOCKED')}
      if(!b||differs(l,b.aiLock))denied('受保护的对象或锁定设置');
      if(l.locked&&(moved||styles||differs(a,b)))denied('内容或位置');
      if(l.lockText&&differs(text(a),text(b)))denied('文字或表格');
      if(l.lockAnnotations&&differs(images(a,true),images(b,true)))denied('标注');
      if(l.lockImage||l.locked){
        const ids=images(a);
        if(differs(ids,images(b))||ids.some(row=>[row[1],row.at(-1)].some(id=>id&&before.assets[id]?.src!==after.assets[id]?.src)))denied('图片');
      }
      if(l.lockLayout&&(moved||styles||geometry(a)!==geometry(b)))denied('排版');
    }
    const slides=new Map(after.slides.map((s,i)=>[s.id,{s,i}]));
    before.slides.forEach((s,i)=>{
      const next=slides.get(s.id);
      verify(s,next?.s,next?.i!==i);
      const all=localCards(s);
      if(!all.some(c=>c.aiLock))return;
      const byId=new Map(next?localCards(next.s).map(c=>[c.id,c]):[]);
      for(const c of all)if(c.aiLock)verify(c,byId.get(c.id),!!s.cards[c.id]!==!!next?.s.cards[c.id]);
    });
    // Rebuilds and snapshot restores may change content, never the active guard.
    if(before.aiGuard)after.aiGuard=structuredClone(before.aiGuard);
    else delete after.aiGuard;
    AIGuard.enforce(before,after,allowDataChange);
  }
  return {resolve,apply,guard,checkRevision,tableDraft,textDraft,styleSignature};
})();
