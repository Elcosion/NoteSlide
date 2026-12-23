'use strict';
// The caller supplies decoded assets and the same pure constructors as the GUI.
// No file access, browser measurement or input mutations in this layer.
function aiRich(source=''){
  if(typeof source!=='string')throw Error('文本字段必须为字符串');
  const blocks=source.replace(/\r\n?/g,'\n').split('\n').map(line=>{
    const item=line.match(/^\s*([-*]|\d+\.)\s+/);
    if(item)line=line.slice(item[0].length);
    const runs=/** @type {any[]} */([]);
    let bold=false;
    for(const part of line.split(/(\$\$[^$]+\$\$|\$[^$]+\$|\*\*)/g)){
      if(!part)continue;
      if(part==='**'){bold=!bold;continue}
      if(part.length>2&&part.startsWith('$')&&part.endsWith('$')){
        const n=part.startsWith('$$')?2:1;
        runs.push({type:'math',latex:part.slice(n,-n).trim(),displayMode:n===2});
      }else runs.push({type:'text',text:part.replace(/&#(10|32|35|36|38|42|45|46|62|91|93|123|124|96|60);/g,(_,v)=>String.fromCharCode(+v)),...(bold?{bold:true}:{})});
    }
    return {runs,...(item?{listType:item[1].endsWith('.')?'number':'bullet'}:{})};
  });
  return {blocks,autoFontSize:true};
}
// IDs are arbitrary safe archive keys, never object paths. Relink the leaf
// and card dictionary together so a compact/open cycle retains the aliases.
function aiIdentity(node,spec,kind,ids){
  const alias=kind+'Key',key=kind+'Id';
  if(spec.id!=null&&spec[key]!=null&&spec.id!==spec[key])throw Error('两个 ID 不一致');
  const id=spec[key]??spec.id??node.id;
  const valid=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x)&&!(x in Object.prototype);
  if(!valid(id)||ids.has(id))throw Error('无效或重复的 ID '+id);
  ids.add(id);node.id=id;
  if(spec[alias]!=null){
    if(!valid(spec[alias]))throw Error('无效的 '+alias);
    node[alias]=spec[alias];
  }
  if(spec.aiLock!=null){
    if(typeof spec.aiLock!=='object'||Array.isArray(spec.aiLock)||Object.entries(spec.aiLock).some(([k,v])=>
      !['locked','lockLayout','lockImage','lockAnnotations','lockText'].includes(k)||typeof v!=='boolean'))throw Error('无效的 AI 编辑锁');
    node.aiLock={...spec.aiLock};
  }
}
function aiIdentifyCards(s,items,cards,note,ids){
  const mapping=new Map();
  const update=(c,spec)=>{
    const old=c.id;aiIdentity(c,spec,'card',ids);mapping.set(old,c.id);
  };
  items.forEach((c,i)=>update(c,cards[i]||{}));
  const banner=aiBanner(s);
  if(banner&&note)update(banner,note);
  function visit(n){
    if(n?.type==='leaf')n.cardId=mapping.get(n.cardId)??n.cardId;
    else n?.children?.forEach(visit);
  }
  visit(s.bento);
  s.cards=Object.fromEntries(Object.values(s.cards).map(c=>[c.id,c]));
}
// An authored divider is reapplied only to matching layout branches.
function aiSplits(tree,splits){
  let i=0;
  function visit(n){
    if(n?.type!=='split')return;
    const spec=splits[i++];
    if(spec&&n.direction===spec.direction&&Array.isArray(spec.weights)&&spec.weights.length===n.children.length&&
      spec.weights.every(w=>Number.isFinite(w)&&w>0&&w<1e6)){
      n.weights=spec.weights.slice();
      if(typeof spec.autoLayout==='boolean')n.autoLayout=spec.autoLayout;
    }
    n.children.forEach(visit);
  }
  if(Array.isArray(splits))visit(tree);
}
function aiImage(block,input,media){
  const asset=media.get(input);
  if(!asset)throw Error('未解析的实验图');
  block.imageAssetId=asset.id;
  for(const key of ['imageCrop','imageTransform','plotBox','magnifiers'])if(input[key])block[key]=structuredClone(input[key]);
  if(input.imageSource)block.imageSource={...input.imageSource};else delete block.imageSource;
  if((input.autoTrim||input.pdfPage)&&!block.imageCrop&&asset.trim)block.imageCrop={...asset.trim};
  if(input.annotations||!block.annotations)block.annotations=(input.annotations||[]).map(a=>({
    color:'#FF3B30',...(a.type==='label'?{fontSizePt:13}:{strokePt:2}),...a,id:uid()
  }));
}
function aiTable(spec,makeTable,rect={x:0,y:0,w:240,h:90}){
  const rows=spec.table,cols=rows?.[0]?.length;
  if(!Array.isArray(rows)||!cols||rows.length*cols>10000||!rows.every(r=>Array.isArray(r)&&r.length===cols))throw Error('表格需为等宽二维数组');
  const table=makeTable({id:uid(),rect:{...rect}},rows.length,cols);
  table.rows=rows.map(r=>r.map(aiRich));
  if(!TableMerge.valid(spec.merges,rows.length,cols))throw Error('合并区域越界或重叠');
  if(spec.merges)table.merges=structuredClone(spec.merges);
  for(const k of ['hasHeaderRow','compact','striped'])if(spec[k]!=null){
    if(typeof spec[k]!=='boolean')throw Error('无效表格设置');
    table[k]=spec[k];
  }
  for(const k of ['colWeights','colAligns'])if(spec[k]!=null){
    const list=spec[k];
    if(!Array.isArray(list)||list.length!==cols||!list.every(v=>k==='colWeights'?Number.isFinite(v)&&v>0:['left','center','right','decimal'].includes(v)))throw Error('无效列设置');
    table[k]=list.slice();
  }
  if(spec.highlightRows!=null){
    if(!Array.isArray(spec.highlightRows)||spec.highlightRows.some(j=>!Number.isInteger(j)||j<0||j>=rows.length))
      throw Error('高亮行从 0 起且不能超出表格范围');
    table.highlightRows=Array.from(new Set(spec.highlightRows));
  }
  if(Number.isFinite(spec.fontSizePt)&&spec.fontSizePt>0&&spec.fontSizePt<=96)table.fontSizePt=spec.fontSizePt;
  if(spec.tableStyle!=null){
    if(!Object.hasOwn(TableStyle.presets,spec.tableStyle))throw Error('无效的表格风格');
    table.tableStyle=spec.tableStyle;
  }
  return table;
}
function aiFree(spec,index,media,makeTable){
  const {x,y,w,h}=spec.rect||{},zIndex=spec.zIndex??index;
  if(![x,y,w,h,zIndex].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>960||y+h>540)throw Error('自由元素超出画布');
  const n=/** @type {any} */({id:uid(),type:spec.type,rect:{x,y,w,h},zIndex,locked:!!spec.locked});
  const align=spec.verticalAlign??'auto';
  if(!['auto','top','middle','bottom'].includes(align))throw Error('无效的垂直对齐');
  if(n.type==='free-text'){
    n.doc=aiRich(spec.text??spec.body??'');
    n.verticalAlign=align;n.paddingPt=spec.paddingPt??6;n.defaultFontSizePt=spec.defaultFontSizePt??16;
    n.backgroundColor=spec.backgroundColor??'transparent';
    if(!/^(?:transparent|#[a-f0-9]{6})$/i.test(n.backgroundColor)||!Number.isFinite(n.paddingPt)||n.paddingPt<0||!Number.isFinite(n.defaultFontSizePt)||n.defaultFontSizePt<=0)throw Error('无效自由文本样式');
  }else if(n.type==='free-image'){
    aiImage(n,spec,media);n.border=!!spec.border;n.shadow=!!spec.shadow;n.radiusPt=spec.radiusPt??4;
    if(!Number.isFinite(n.radiusPt)||n.radiusPt<0)throw Error('无效圆角');
  }else if(n.type==='free-table'){
    n.table=aiTable(spec,makeTable,n.rect);n.table.verticalAlign=align;
  }else throw Error('未知自由元素');
  return n;
}
// Two side-by-side vertical-accent notes are ordinary cards. Only a
// full-width bottom leaf with two text slots represents the conclusion.
function aiBanner(s){
  const last=s.bento?.direction==='col'?s.bento.children.at(-1):s.bento;
  const c=last?.type==='leaf'?s.cards[last.cardId]:null;
  return c?.variant==='banner'&&c.blocks.length===2&&c.blocks.every(b=>b.type==='text')?c:null;
}
function aiCards(s){
  const banner=aiBanner(s);
  return s.elements.filter(n=>n.type==='card'&&n!==banner);
}
function compileAI(input,{template,media,presets,makeBlock,makeTable,makePaper}){
  if(!Array.isArray(input.slides)||!input.slides.length)throw Error('需要至少一页 slides');
  const pref=input.stylePreference||{};
  const meta={title:'未命名',meetingAndDate:'',...input.meta};
  const theme={...(!template?{hideAllAccents:true}:{}),...template?.theme,...input.theme};
  if(!template&&['compact','standard','spacious'].includes(pref.density))theme.density??=pref.density;
  if(!template&&pref.surface&&!theme.surface&&!theme.surfacePreset)theme.surfacePreset=pref.surface;
  if(!template&&pref.showAccents!=null&&input.theme?.hideAllAccents==null)theme.hideAllAccents=!pref.showAccents;
  if(theme.surfacePreset!=null||!theme.surface)theme.surface=surfacePreset(theme.surfacePreset);
  delete theme.surfacePreset;
  theme.presetId??='bright';
  if(!theme.palette||input.theme?.presetId&&!input.theme?.palette){
    const chosen=presets.find(p=>p.id===theme.presetId);
    if(!chosen)throw Error('未知配色方案');
    theme.palette=chosen.palette.slice();
  }
  const doc=/** @type {any} */({schemaVersion:4,meta,theme,assets:{},slides:[],
    footer:{text:meta.meetingAndDate,showFooterText:true,hideOnCover:true,showPageNumber:true,
      pageNumberFormat:'number-total',...template?.footer,...input.footer}});
  for(const key of ['typography','logo','identity','progressBar']){
    if(template?.[key]||input[key])doc[key]={...(key==='typography'?{cjkFont:'sans',latinFont:'sans'}:
      key==='progressBar'?{enabled:true,position:'bottom',slot:0}:{}),...structuredClone(template?.[key]),...input[key]};
  }
  doc.defaultRevealEnabled=input.defaultRevealEnabled??template?.defaultRevealEnabled??false;
  doc.transition=input.transition??template?.transition??'none';
  if(!['none','fade','push'].includes(doc.transition))throw Error('未知翻页动效');
  if(input.theme?.surfacePreset||!template?.typography)
    doc.typography={...masterFonts(theme.surface.presetId),...input.typography};
  const secondary=doc.identity?.secondaryAssetId;
  if(secondary&&template?.assets[secondary])doc.assets[secondary]=template.assets[secondary];
  const logo=doc.logo?.assetId;
  if(logo&&template?.assets[logo])doc.assets[logo]=template.assets[logo];
  for(const {trim,...asset} of media.values())doc.assets[asset.id]=asset;
  const ids=new Set();
  for(const source of input.slides){
    if(!Object.hasOwn(layouts,source.layout))throw Error('未知版式 '+source.layout);
    const s=Bento.createSlide(source.layout,!!source.subtitle,doc);
    aiIdentity(s,source,'slide',ids);
    doc.slides.push(s);
    if(source.freeElements)s.freeElements=source.freeElements.map((spec,i)=>{
      // Defer target resolution until all slide nodes have permanent IDs.
      const relative=spec.relativeTo!=null||spec.position!=null||spec.matchWidthOf!=null||spec.matchHeightOf!=null;
      if(!relative)return aiFree(spec,i,media,makeTable);
      const staged={...spec,rect:{x:0,y:0,w:1,h:1}};
      const draft=aiFree(staged,i,new Map([[staged,media.get(spec)]]),makeTable);
      return draft;
    });
    s.freeElements?.forEach((n,i)=>aiIdentity(n,source.freeElements[i],'element',ids));
    if(source.citation!=null){
      const cite=typeof source.citation==='string'?aiRich(source.citation):structuredClone(source.citation);
      if(!Array.isArray(cite?.blocks))throw Error('无效的文献来源');
      if(plain(cite).trim())s.citation=cite;
    }
    s.notes=source.notes??'';s.isBackup=source.isBackup??false;if(source.revealEnabled==null)delete s.revealEnabled;else s.revealEnabled=source.revealEnabled;
    const fixed=['cover-minimal','section-divider','thank-you-minimal'].includes(source.layout);
    if(!fixed){
      if(source.hideTitle)Bento.setHeader(s,'title',false);
      Bento.setHeader(s,'subtitle',!!source.subtitle);
      Bento.setHeader(s,'footer',!!source.footerNote);
    }
    for(const n of s.elements){
      if(n.type!=='text')continue;
      const key=(n.role||'').split('-').at(-1);
      const value=source[key]??(key==='lead'?source.subtitle:key==='ack'?source.thanks:undefined);
      if(value!=null)n.doc=aiRich(value);
    }
    const cards=source.cards||[];
    if(fixed&&cards.length)throw Error('固定版式不支持便签');
    let items=aiCards(s);
    if(cards.length&&items.length>cards.length)
      for(const c of items.slice(cards.length))Bento.remove(s,c);
    for(let i=items.length;i<cards.length;i++){
      const a=cards[i],paper=makePaper(a.table?10:a.image||a.svg?1:5);
      // Bento extracts a header during insertion. Adding it later would
      // append it below the body and give it half of the content area.
      if(!a.title)paper.blocks=paper.blocks.filter(b=>b.kind!=='title');
      else if(!paper.blocks.some(b=>b.kind==='title')){
        paper.blocks.unshift(makeBlock('title',paper.rect.w-76,30,59,10));
        const body=paper.blocks.find(b=>b.kind==='body');
        if(body){body.rect.h+=body.rect.y-51;body.rect.y=51}
      }
      if(!Bento.insert(s,paper))throw Error('版式空间不足');
    }
    items=aiCards(s);
    aiIdentifyCards(s,items,cards,source.footerNote,ids);
    items.forEach((c,i)=>{
      const spec=cards[i]||{};
      if(spec.tinted!=null){
        if(typeof spec.tinted!=='boolean')throw Error('微底色参数需为布尔值');
        c.tinted=spec.tinted;
      }
      if(spec.highlightRows!=null&&!spec.table)throw Error('只有表格可以高亮行');
      if(spec.step!=null||s.revealEnabled)c.revealStep=spec.step??i+1;
      if(c.revealStep!=null&&(!Number.isSafeInteger(c.revealStep)||c.revealStep<0))throw Error('显现步序必须是非负整数');
      const find=kind=>c.blocks.find(n=>n.kind===kind||n.type===kind);
      const add=kind=>{
        const b=makeBlock(kind,Math.max(16,c.rect.w-36),60);
        Bento.addBlock(c,b,null);return b;
      };
      const step=find('step');
      if(step)step.doc=aiRich(spec.stepLabel??(pref.showNumbers===false?'':String(i+1).padStart(2,'0')));
      if(pref.inlineNumbers!=null)c.stepLayout=pref.inlineNumbers?'inline':'stacked';
      if(spec.title!=null)(find('title')||add('title')).doc=aiRich(spec.title);
      if(spec.metric!=null)(find('metric')||add('metric')).doc=aiRich(spec.metric);
      const image=find('image');
      if(spec.image||spec.svg)aiImage(image||add('image'),spec,media);
      else if(image&&(spec.body||spec.table||spec.caption))Bento.removeBlock(c,image);
      if(spec.table){
        const table=aiTable(spec,makeTable);
        const old=find('table');
        if(old)Object.assign(old,table,{id:old.id,rect:old.rect});
        else Bento.addBlock(c,table,null);
        if(!spec.body&&!spec.caption)for(const b of [...c.blocks]){
          if(['body','caption'].includes(b.kind)&&!plain(b.doc).trim())Bento.removeBlock(c,b);
        }
      }
      const body=spec.body??spec.caption;
      if(body!=null)(find('body')||find('caption')||add(spec.caption!=null?'caption':'body')).doc=aiRich(body);
      if(spec.caption!=null&&spec.body!=null)add('caption').doc=aiRich(spec.caption);
      if(spec.verticalAlign!=null){
        if(!['auto','top','middle','bottom'].includes(spec.verticalAlign))throw Error('无效的垂直对齐');
        for(const b of c.blocks)if(b.type==='table'||(b.type==='text'&&b!==c.title&&b!==c.step))b.verticalAlign=spec.verticalAlign;
      }
      for(const extra of spec.extraBlocks||[]){
        if(extra.image||extra.svg)aiImage(add('image'),extra,media);
        else if(extra.table)Bento.addBlock(c,aiTable(extra,makeTable),null);
        else if(typeof extra.body==='string')add(extra.kind==='caption'?'caption':'body').doc=aiRich(extra.body);
        else throw Error('无效的附加内容块');
      }
      Bento.enableAuto(c);
      aiSplits(c.contentTree,spec.splits);
    });
    if(source.footerNote){
      const banner=aiBanner(s),note=source.footerNote;
      if(!banner)throw Error('当前版式不能添加结论条');
      banner.blocks[0].doc=aiRich(note.label??'结论');banner.blocks[0].defaultFontSizePt=17;
      banner.blocks[1].doc=aiRich(note.body);
      if(note.step!=null||s.revealEnabled)banner.revealStep=note.step??1+Math.max(0,...items.map(c=>c.revealStep||0));
    }
    aiSplits(s.bento,source.splits);
    const prefer=(n,spec)=>{
      if(n.type==='table'&&spec.tableStyle==null&&Object.hasOwn(TableStyle.presets,pref.tableStyle))n.tableStyle=pref.tableStyle;
      if(n.type.endsWith('image')&&spec.radiusPt==null&&Number.isFinite(pref.imageRadiusPt)&&pref.imageRadiusPt>=0)n.radiusPt=pref.imageRadiusPt;
      if((n.kind==='body'||n.type==='free-text')&&Number.isFinite(pref.minBodyPt)&&pref.minBodyPt>=11&&pref.minBodyPt<=96)
        n.defaultFontSizePt=Math.max(n.defaultFontSizePt||16,pref.minBodyPt);
    };
    if(input.stylePreference){
      items.forEach((c,i)=>c.blocks.forEach(n=>prefer(n,cards[i]||{})));
      s.freeElements?.forEach((n,i)=>prefer(n.table||n,source.freeElements[i]));
    }
    Bento.enableFonts(s);Bento.layout(s,theme);
    if(s.freeElements&&typeof RelativeLayout!=='undefined')RelativeLayout.compile(s,source.freeElements);
  }
  return doc;
}
