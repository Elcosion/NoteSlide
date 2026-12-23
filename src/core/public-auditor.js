'use strict';
// This parser runs against the actual ZIP bytes, outside the editor. Never call
// a loader or sanitizer here: either can normalize away evidence of a leak.
function auditPublic(bytes,unzipSync){
  const issues=/** @type {Array<{code:string,location:string}>} */([]),counts={};
  const report=()=>({ok:issues.length===0,issues,counts});
  const flag=(code,location)=>{
    counts[code]=(counts[code]||0)+1;
    if(issues.length<300)issues.push({code,location});
  };
  const decode=data=>new TextDecoder('utf-8',{fatal:true}).decode(data);
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const privateString=(s,path)=>{
    if(/(?:file:\/\/|(?:^|[^\w])(?:[A-Z]:[\\/]|\\\\[\w.-]+\\|\/(?:Users|home|root|Volumes|mnt|tmp|private|var|opt)\/))/i.test(s))flag('LOCAL_PATH',path);
    if(!/(?:^|\.)[\w]*[Ii]d$/.test(path)&&!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s)&&/(?:mailto:|[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:^|\D)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)|\+\d{1,3}[- (]\d[\d ()-]{6,}\d)/i.test(s))flag('CONTACT',path);
  };
  const fields=(obj,allowed,path)=>{
    const keys=new Set(allowed.split(' '));
    for(const k of Object.keys(obj||{}))if(!keys.has(k))flag('UNDECLARED_FIELD',path+'.'+k);
  };
  function inspectImage(b,path){
    const v=view(b);
    const sig=(o,s)=>Array.from(s).every((ch,i)=>b[o+i]===String(ch).charCodeAt(0));
    const bad=()=>flag('INVALID_MEDIA',path),exif=()=>flag('IMAGE_METADATA',path);
    if(path.endsWith('.svg')){
      const s=decode(b);
      if(!/<svg[\s/>]/i.test(s))bad();
      privateString(s,path);
      if(/<!--|<(?:\w+:)?(?:metadata|title|desc|script|foreignObject)\b/i.test(s))exif();
      // A momentary fade in @keyframes isn't an invisible static layer.
      const staticText=s.replace(/@(?:-webkit-)?keyframes\s+[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/gi,'');
      if(/(?:^|[\s;{"'])(?:display\s*[:=]\s*["']?\s*none\b|visibility\s*[:=]\s*["']?\s*(?:hidden|collapse)\b|opacity\s*[:=]\s*["']?\s*[+-]?(?:0+(?:\.0*)?|\.0+)%?(?=[\s;}"'!]|$))/i.test(staticText))flag('SVG_HIDDEN',path);
    }else if(path.endsWith('.png')&&b[0]===137&&sig(1,'PNG')){
      let i=8;
      for(;i+12<=b.length;){
        if(['eXIf','iTXt','zTXt','tEXt','iCCP','tIME'].some(t=>sig(i+4,t)))exif();
        const end=sig(i+4,'IEND');i+=v.getUint32(i)+12;
        if(end){if(i!==b.length)bad();return}
      }
      bad();
    }else if(path.endsWith('.webp')&&sig(0,'RIFF')&&sig(8,'WEBP')){
      if(v.getUint32(4,true)+8!==b.length)bad();
      for(let i=12;i+8<=b.length;){
        if(['EXIF','ICCP','XMP '].some(t=>sig(i,t)))exif();
        const n=v.getUint32(i+4,true);i+=8+n+n%2;
      }
    }else if(/\.jpe?g$/.test(path)&&b[0]===255&&b[1]===216){
      for(let i=2;i+4<=b.length&&b[i]===255;){
        const marker=b[i+1];
        if(marker===218||marker===217)break;
        if(marker===254||marker>=225&&marker<=239)exif();
        i+=v.getUint16(i+2)+2;
      }
      if(b.at(-2)!==255||b.at(-1)!==217)bad();
    }else bad();
  }
  if(bytes[0]===60){
    try{
      const html=decode(bytes),script=html.match(/<script>([\s\S]*?)<\/script><\/body><\/html>$/)?.[1];
      const digest=script&&require('node:crypto').createHash('sha256').update(script).digest('base64');
      if(!digest||!html.startsWith('<!doctype html>')||!html.includes("default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-"+digest+"'; base-uri 'none'; form-action 'none'")||
        (html.match(/<script\b/gi)||[]).length!==1)flag('INVALID_PLAYER','script');
      const body=html.split('<script>')[0];
      if(!body.includes('<main id="screen"><article')||/<!--|<(?:iframe|embed|object|template)\b|\s(?:on\w+|contenteditable|data-source|data-filename|data-asset)=|\b(?:meetingAndDate|isBackup|aiInstructions|manualOverrides|imageSource|localPath|speakerNotes)\b|"(?:notes|assets|slides)"\s*:/i.test(body))flag('PRIVATE_PAYLOAD','html');
      let index=0;
      const clean=body.replace(/data:image\/(png|jpeg|webp|svg\+xml);base64,([a-z0-9+/=]+)/gi,(_,type,data)=>{
        inspectImage(Buffer.from(data,'base64'),'inline/'+(++index)+'.'+(type==='svg+xml'?'svg':type));
        return '#';
      }).replace(/data:font\/[\w.-]+;base64,[\w+/=]+/gi,'#');
      if(/(?:src|href)\s*=\s*["'](?!#)|@import\b|url\(["']?(?:https?:|file:|\/\/)/i.test(clean))flag('EXTERNAL_RESOURCE','html');
      privateString(clean.replace(/&#(?:x([a-f\d]+)|(\d+));/gi,(_,hex,num)=>String.fromCodePoint(hex?parseInt(hex,16):Number(num))),'html');
      return {...report(),format:'html',images:index,pages:(body.match(/<article\b/g)||[]).length};
    }catch{flag('INVALID_PLAYER','html');return report()}
  }
  function directory(raw){
    const v=view(raw),end=raw.length-22;
    if(raw.length>268435456||v.getUint32(end,true)!==0x06054b50||v.getUint16(end+20,true)!==0)throw Error('ZIP');
    const size=v.getUint16(end+10,true);
    if(size>4096)throw Error('ZIP');
    let index=v.getUint32(end+16,true),total=0;
    const records=new Map(),ranges=/** @type {number[][]} */([]);
    for(let i=0;i<size;i++){
      if(v.getUint32(index,true)!==0x02014b50)throw Error('ZIP');
      const len=v.getUint16(index+28,true),extra=v.getUint16(index+30,true),comment=v.getUint16(index+32,true);
      const name=decode(raw.subarray(index+46,index+46+len));
      const offset=v.getUint32(index+42,true),length=v.getUint32(index+24,true),compressed=v.getUint32(index+20,true);
      if(v.getUint32(offset,true)!==0x04034b50||records.has(name)||(total+=length)>268435456)throw Error('ZIP');
      const nl=v.getUint16(offset+26,true),ex=v.getUint16(offset+28,true);
      if(decode(raw.subarray(offset+30,offset+30+nl))!==name||extra||comment||ex)flag('ZIP_METADATA','entry '+i);
      if(!/^(?:manifest\.json|project\.json|assets\/[\w-]{1,128}\.(?:png|jpe?g|svg|webp))$/.test(name))flag('UNEXPECTED_ENTRY','entry '+i);
      records.set(name,{length,crc:v.getUint32(index+16,true)});
      ranges.push([offset,offset+30+nl+ex+compressed]);
      index+=46+len+extra+comment;
    }
    let cursor=0;
    for(const [from,to] of ranges.sort((a,b)=>a[0]-b[0])){
      if(from!==cursor)flag('UNTRACKED_BYTES','ZIP');
      cursor=to;
    }
    if(index!==end||cursor!==v.getUint32(end+16,true))flag('UNTRACKED_BYTES','ZIP');
    return records;
  }
  try{
    const records=directory(bytes);
    const files=unzipSync(bytes,{filter:entry=>records.has(entry.name)&&entry.name!=='__proto__'});
    const table=Array.from({length:256},(_,x)=>{
      for(let i=0;i<8;i++)x=x&1?0xedb88320^(x>>>1):x>>>1;
      return x;
    });
    for(const [file,r] of records){
      if(!Object.hasOwn(files,file)){flag('INVALID_ENTRY','ZIP');continue}
      const body=files[file];
      let crc=-1;
      for(const byte of body)crc=table[(crc^byte)&255]^(crc>>>8);
      if(r.length!==body.length||(~crc>>>0)!==r.crc)flag('INVALID_ENTRY',file);
      if(file.startsWith('assets/'))inspectImage(body,file);
    }
    const manifest=JSON.parse(decode(files['manifest.json'])),doc=JSON.parse(decode(files['project.json']));
    fields(manifest,'kind appVersion formatVersion schemaVersion slideCount savedAt','manifest');
    fields(doc,'schemaVersion meta theme footer slides assets typography defaultRevealEnabled transition density progressBar','project');
    fields(doc.meta,'title meetingAndDate','meta');
    if(manifest.kind!=='deck'||manifest.schemaVersion!==4||doc.schemaVersion!==4||manifest.slideCount!==doc.slides.length||!doc.slides.length)flag('INVALID_DECK','manifest');
    const field=(s,roles)=>s?.elements?.find(el=>el.type==='text'&&roles.includes(el.role))?.doc?.blocks.map(b=>
      b.runs.map(r=>r.type==='math'?r.latex:r.text).join('')).join('\n')||'';
    const slides=doc.slides.filter(s=>!s.isBackup);
    const title=field(slides[0],['page-title','cover-title','section-title','thanks-title']);
    const meeting=field(slides.find(s=>s.sourceTemplate==='cover-minimal'),['cover-eyebrow']);
    if(doc.meta.title!==title&&doc.meta.title!=='公开演示文稿'||doc.meta.meetingAndDate&&doc.meta.meetingAndDate!==meeting)flag('STALE_MIRROR','meta');
    if(doc.footer?.text&&(!doc.footer.showFooterText||!slides.some(s=>!s.hideFooter&&(!doc.footer.hideOnCover||s.sourceTemplate!=='cover-minimal'))))flag('HIDDEN_FOOTER','footer');
    const refs=new Set(),media=new Set();
    const privateKeys=/^(?:localPath|sourcePath|imageSource|dataSource|dataBindings|dataSnapshot|aiLock|hiddenParts|hiddenHeader|stash|stashedFooterCard|stashedFooterWeight|author|creator|company|email|phone|contact|customMetadata|originalPath|private.*)$/i;
    // Independent compact-file vocabulary. Do not depend on rendering aliases:
    // card.blocks and header text can be regenerated on open.
    const rect='x y w h',marks='bold italic underline sup sub accent color fontPreset';
    const common='id type role cls kind zIndex verticalAlign radiusPt detachedId rect insets placement ';
    const image=common+'imageAssetId compareAssetId compareSplit figureSync border shadow imageTransform annotations magnifiers plotBox axisCalibration';
    const text=common+'defaultFontSizePt color bold align accentSlot autoWidth paddingPt backgroundColor label doc';
    const nodes={
      card:common+'variant tinted stepLayout lineOffset bannerSplitRatio syncGroupId revealStep resizeMode style accent step title stripe padding contentTree paperSize paperLook headerRow bannerLeft bannerRight',
      text,'free-text':text,image,'free-image':image,
      table:common+'hasHeaderRow fontSizePt compact striped tableStyle colWeights colAligns rows highlightRows highlightCols rowHeightsPt merges',
      'free-table':common+'table',math:'type latex displayMode numbered label',
      block:'id type block',leaf:'id type cardId',split:'id type gap direction autoLayout children weights inset'
    };
    const detail={
      theme:'presetId hideAllAccents density surface palette',
      surface:'presetId canvasBg cardBg cardBorderColor cardBorderWidthPt cardRadiusPt cardShadow inkPrimary inkSecondary inkMuted dividerColor tableHeaderBg',
      footer:'text align showFooterText showPageNumber hideOnCover pageNumberFormat',
      typography:'cjkFont latinFont',progressBar:'slot customColor enabled position hideOnCoverAndThanks',
      figureLabeling:'enabled style position',headerConfig:'heightPt placement',
      placement:'mode parentCardId rect',headerRow:'showStepLabel stepLabel title titlePlacement',
      paperSize:'mode w h',paperLook:'background border shadow',style:'fill borderColor borderWidthPt radiusPt shadow',
      rect,templateBounds:rect,plotBox:rect,source:rect,target:rect,imageTransform:'zoom offsetX offsetY',
      annotations:'id type color strokePt fillAlpha x y w h x1 x2 y1 y2 text fontSizePt',
      magnifiers:'id shape borderColor lineWidthPt showConnectors targetCardId source target',
      axisCalibration:'logX logY points',points:'x y valueX valueY',merges:'row col rowSpan colSpan'
    };
    function nested(n,path,field){
      if(Array.isArray(n))return;
      if(Object.hasOwn(detail,field))fields(n,detail[field],path);
      else if(['accent','sectionAccent','thankAccent'].includes(field))fields(n,'visible slot customColor orientation front rect',path);
      else if(field==='runs'&&n.type==='text')fields(n,'type text '+marks,path);
      else if(n.type&&Object.hasOwn(nodes,n.type))fields(n,nodes[n.type],path);
      else if(n.runs)fields(n,'runs '+marks,path);
      else if(n.blocks)fields(n,'cellFill cellInk align listType lineHeight fontSizePt autoFontSize fontPreset blocks',path);
      if(n.detachedId&&(n.type!=='image'||n.imageAssetId||n.compareAssetId||n.annotations))flag('HIDDEN_PAYLOAD',path);
      if(n.type==='table')for(const [i,row] of n.rows.entries())for(const [j,cell] of row.entries()){
        if(cell.blocks.some(b=>b.runs.length)&&n.merges?.some(m=>i>=m.row&&i<m.row+m.rowSpan&&j>=m.col&&j<m.col+m.colSpan&&(i!==m.row||j!==m.col)))flag('MERGED_CELL',path);
      }
    }
    function walk(n,path,field=''){
      if(typeof n==='string'){
        const ref=/^project\.assets\.([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\.(filename|src)$/i.exec(path);
        // Generated UUID basenames can contain eleven consecutive digits.
        // Exempt only the exact generated path for this asset, never free text.
        if(ref&&/\.(png|jpe?g|webp|svg)$/.test(n)&&n.slice(0,n.lastIndexOf('.'))===(ref[2]==='src'?'assets/':'figure-')+ref[1])return;
        return privateString(n,path);
      }
      if(!n||typeof n!=='object')return;
      nested(n,path,field);
      if(n.type==='image'||n.type==='free-image'){
        if(n.imageAssetId)refs.add(n.imageAssetId);
        if(n.compareAssetId)refs.add(n.compareAssetId);
      }
      for(const [k,v] of Object.entries(n)){
        if(privateKeys.test(k))flag('PRIVATE_FIELD',path+'.'+k);
        if(k==='notes'&&v)flag('NOTES',path);
        if(k==='isBackup'&&v)flag('BACKUP',path);
        if(k==='imageCrop'&&v)flag('CROP',path);
        walk(v,path+'.'+k,Array.isArray(n)?field:k);
      }
    }
    walk(doc,'project');walk(manifest,'manifest');
    for(const [i,s] of doc.slides.entries()){
      fields(s,'id sourceTemplate layout hideFooter hideLogo revealEnabled hideAccents density fullFigure backgroundColor elements cards bento freeElements templateBounds headerConfig sectionAccent thankAccent citation figureLabeling','slide '+(i+1));
      const active=new Set();
      function mark(tree){
        if(!tree)return;
        if(tree.type==='leaf')active.add(tree.cardId);
        else tree.children?.forEach(mark);
      }
      mark(s.bento);
      for(const id of Object.keys(s.cards||{}))if(!active.has(id))flag('DORMANT_CARD','slide '+(i+1));
      for(const n of s.freeElements||[])if(n.placement?.mode==='anchored'&&!active.has(n.placement.parentCardId))flag('DORMANT_ANCHOR','slide '+(i+1));
    }
    for(const [id,a] of Object.entries(doc.assets)){
      fields(a,'id mimeType width height src filename','asset');
      if(!refs.has(id))flag('ORPHAN_ASSET','assets.'+id);
      if(a.id!==id||!a.src?.startsWith('assets/'+id+'.')||!Object.hasOwn(files,a.src))flag('INVALID_ASSET','assets.'+id);
      media.add(a.src);
    }
    for(const id of refs)if(!Object.hasOwn(doc.assets,id))flag('MISSING_ASSET','assets');
    for(const name of records.keys())if(name.startsWith('assets/')&&!media.has(name))flag('ORPHAN_ENTRY',name);
  }catch{flag('INVALID_ARCHIVE','ZIP')}
  return report();
}
module.exports={auditPublic};
