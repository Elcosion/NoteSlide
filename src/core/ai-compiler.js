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
      }else runs.push({type:'text',text:part,...(bold?{bold:true}:{})});
    }
    return {runs,...(item?{listType:item[1].endsWith('.')?'number':'bullet'}:{})};
  });
  return {blocks,autoFontSize:true};
}
function aiImage(block,input,media){
  const asset=media.get(input);
  if(!asset)throw Error('未解析的实验图');
  block.imageAssetId=asset.id;
  delete block.imageTransform;delete block.imageCrop;
  if(input.autoTrim&&asset.trim)block.imageCrop={...asset.trim};
  block.annotations=(input.annotations||[]).map(a=>({
    color:'#FF3B30',...(a.type==='label'?{fontSizePt:13}:{strokePt:2}),...a,id:uid()
  }));
}
function aiCards(s){return s.elements.filter(n=>n.type==='card'&&n.variant!=='banner')}
function compileAI(input,{template,media,presets,makeBlock,makeTable,makePaper}){
  if(!Array.isArray(input.slides)||!input.slides.length)throw Error('需要至少一页 slides');
  const meta={title:'未命名',meetingAndDate:'',...input.meta};
  const theme={...template?.theme,...input.theme};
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
  for(const key of ['typography','logo','progressBar']){
    if(template?.[key]||input[key])doc[key]={...(key==='typography'?{cjkFont:'sans',latinFont:'sans'}:
      key==='progressBar'?{enabled:true,position:'bottom',slot:0}:{}),...structuredClone(template?.[key]),...input[key]};
  }
  doc.transition=input.transition??template?.transition??'none';
  if(!['none','fade','push'].includes(doc.transition))throw Error('未知翻页动效');
  if(input.theme?.surfacePreset||!template?.typography)
    doc.typography={...masterFonts(theme.surface.presetId),...input.typography};
  const logo=doc.logo?.assetId;
  if(logo&&template?.assets[logo])doc.assets[logo]=template.assets[logo];
  for(const {trim,...asset} of media.values())doc.assets[asset.id]=asset;
  for(const source of input.slides){
    if(!Object.hasOwn(layouts,source.layout))throw Error('未知版式 '+source.layout);
    const s=Bento.createSlide(source.layout,!!source.subtitle,doc);
    doc.slides.push(s);
    if(source.citation!=null){
      const cite=typeof source.citation==='string'?aiRich(source.citation):structuredClone(source.citation);
      if(!Array.isArray(cite?.blocks))throw Error('无效的文献来源');
      if(plain(cite).trim())s.citation=cite;
    }
    s.notes=source.notes??'';s.isBackup=source.isBackup??false;s.revealEnabled=source.revealEnabled??false;
    const fixed=['cover-minimal','section-divider','thank-you-minimal'].includes(source.layout);
    if(!fixed){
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
      const a=cards[i];
      if(!Bento.insert(s,makePaper(a.table?10:a.image||a.svg?1:5)))throw Error('版式空间不足');
    }
    items=aiCards(s);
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
      if(step)step.doc=aiRich(spec.stepLabel??String(i+1).padStart(2,'0'));
      if(spec.title!=null)(find('title')||add('title')).doc=aiRich(spec.title);
      if(spec.metric!=null)(find('metric')||add('metric')).doc=aiRich(spec.metric);
      const image=find('image');
      if(spec.image||spec.svg)aiImage(image||add('image'),spec,media);
      else if(image&&(spec.body||spec.table||spec.caption))Bento.removeBlock(c,image);
      if(spec.table){
        const rows=spec.table,cols=rows[0]?.length;
        if(!cols||rows.length*cols>10000||!rows.every(row=>Array.isArray(row)&&row.length===cols))throw Error('表格需为等宽二维数组');
        const table=makeTable({id:uid(),rect:{x:0,y:0,w:240,h:90}},rows.length,cols);
        table.rows=rows.map(r=>r.map(aiRich));
        if(spec.highlightRows!=null){
          if(!Array.isArray(spec.highlightRows)||spec.highlightRows.some(j=>!Number.isInteger(j)||j<0||j>=rows.length))
            throw Error('高亮行从 0 起且不能超出表格范围');
          table.highlightRows=Array.from(new Set(spec.highlightRows));
        }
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
      Bento.enableAuto(c);
    });
    if(source.footerNote){
      const banner=s.elements.find(n=>n.variant==='banner'),note=source.footerNote;
      if(!banner)throw Error('当前版式不能添加结论条');
      banner.blocks[0].doc=aiRich(note.label??'结论');banner.blocks[0].defaultFontSizePt=17;
      banner.blocks[1].doc=aiRich(note.body);
      if(note.step!=null||s.revealEnabled)banner.revealStep=note.step??1+Math.max(0,...items.map(c=>c.revealStep||0));
    }
    Bento.enableFonts(s);Bento.layout(s,theme);
  }
  return doc;
}
