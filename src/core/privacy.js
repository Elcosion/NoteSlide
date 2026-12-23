'use strict';
// Work on the expanded model. A card is reachable through several aliases;
// preserve object identity so each crop is applied only once.
const Privacy=(()=>{
  const defaults={notes:true,backups:true,crops:true,paths:true,metadata:true,orphans:true,author:true,hidden:true};
  const hidden=['hiddenHeader','stash','stashedFooterCard','stashedFooterWeight'];
  const isPath=k=>/^(localPath|sourcePath|filePath|originalPath|absolutePath|linkedPath)$/i.test(k);
  const absolute=s=>typeof s==='string'&&/^(?:file:|[A-Z]:[\\/]|\\\\|\/(?:Users|home|tmp|mnt)\/)/i.test(s);
  function walk(root,fn){
    const seen=new Set();
    function visit(n){
      if(!n||typeof n!=='object'||seen.has(n))return;
      seen.add(n);
      fn(n);
      for(const v of Object.values(n))visit(v);
    }
    visit(root);
  }
  function refs(doc){
    const items=/** @type {any[]} */([]);
    walk(doc.slides,n=>{
      // Both views share the same normalized crop. Capture it before the
      // primary view is physically rebased and its crop is cleared.
      if(n.compareAssetId)items.push({
        get imageAssetId(){return n.compareAssetId},
        set imageAssetId(id){n.compareAssetId=id},
        imageCrop:n.imageCrop
      });
      if(n.imageAssetId)items.push(n);
    });
    return items;
  }
  function metadata(bytes){
    const at=(o,t)=>[...t].every((c,j)=>bytes[o+j]===c.charCodeAt(0));
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes[0]===137&&at(1,'PNG')){
      for(let i=8;i+12<=bytes.length;){
        if(['eXIf','tEXt','zTXt','iTXt','tIME','iCCP'].some(s=>at(i+4,s)))return true;
        i+=12+view.getUint32(i);
      }
    }else if(at(0,'RIFF')&&at(8,'WEBP')){
      for(let i=12;i+8<=bytes.length;){
        if(['EXIF','XMP ','ICCP'].some(s=>at(i,s)))return true;
        const size=view.getUint32(i+4,true);i+=8+size+size%2;
      }
    }else if(bytes[0]===255&&bytes[1]===216){
      for(let i=2;i+4<=bytes.length&&bytes[i]===255;){
        const tag=bytes[i+1];
        if(tag===218||tag===217)break;
        if(tag===254||tag>224&&tag<=239)return true;
        i+=2+view.getUint16(i+2);
      }
    }else{
      const body=new TextDecoder().decode(bytes);
      return /<(?:metadata|title|desc)\b|<!--/i.test(body)||
        /\s(?:display\s*=\s*['"]\s*none|visibility\s*=\s*['"]\s*hidden|opacity\s*=\s*['"]\s*0(?:\.0*)?['"])/i.test(body);
    }
    return false;
  }
  const personal=k=>/^(?:author|authors|creator|createdBy|lastModifiedBy|email|contact|phone|company|customProperties|customMetadata)$/i.test(k);
  function visibleLogo(doc){
    const l=doc.logo;
    return l?.enabled&&doc.slides.some(s=>!s.hideLogo&&(
      (s.sourceTemplate??s.layout)==='cover-minimal'?l.showOnCover:
      s.sourceTemplate==='thank-you-minimal'?l.showOnThankYou:l.showOnContent));
  }
  function hiddenFooter(doc){
    const f=doc.footer;
    return f?.text&&(!f.showFooterText||!doc.slides.some(s=>!s.hideFooter&&(!f.hideOnCover||(s.sourceTemplate??s.layout)!=='cover-minimal')));
  }
  // Only live fields can supply mirrors. Stashed headers and retained backup
  // slides must never become a public title or meeting line.
  function visibleField(s,roles){
    const n=s?.elements?.find(n=>n.type==='text'&&roles.includes(n.role));
    return plain(n?.doc);
  }
  function publicMeta(doc){
    const slides=doc.slides.filter(s=>!s.isBackup);
    const title=visibleField(slides[0],['cover-title','page-title','section-title','thanks-title']);
    const meeting=visibleField(slides.find(coverPage),['cover-eyebrow']);
    return {
      title:title.trim()&&!absolute(title)?title:'公开演示文稿',
      meetingAndDate:meeting.trim()&&!absolute(meeting)?meeting:''
    };
  }
  const dormant=(s,n)=>n.placement?.mode==='anchored'&&
    !s.elements?.some(c=>c.type==='card'&&c.id===n.placement.parentCardId);
  function audit(doc,bytes){
    const entries=refs(doc),used=new Set(entries.map(b=>b.imageAssetId));
    if(doc.logo?.assetId)used.add(doc.logo.assetId);
    if(doc.identity?.secondaryAssetId)used.add(doc.identity.secondaryAssetId);
    const result={notes:doc.slides.filter(s=>s.notes).length,backups:doc.slides.filter(s=>s.isBackup).length,
      crops:entries.filter(b=>b.imageCrop).length,paths:0,metadata:0,orphans:0,author:0,hidden:0,
      identity:[doc.logo?.assetId,doc.identity?.secondaryAssetId,doc.identity?.badge,doc.identity?.watermark!=='off'&&doc.identity?.watermark,doc.identity?.bar].filter(Boolean).length};
    walk(doc,n=>{
      if(n.hiddenParts||n.aiLock||n.aiPermissions||n.aiInstructions||n.manualOverrides||n.dataBindings||n.dataSnapshot||n.dataSource)result.hidden++;
      for(const k of Object.keys(n)){
        if(isPath(k)||absolute(n[k])&&!['text','latex','notes'].includes(k))result.paths++;
        if(personal(k)||n===doc.meta&&!['title','meetingAndDate'].includes(k))result.author++;
      }
    });
    // Detect stale metadata even after the corresponding private nodes
    // have vanished from the archive being checked.
    const visible=publicMeta(doc);
    for(const key of ['title','meetingAndDate']){
      if(doc.meta?.[key]&&doc.meta[key]!==visible[key])result.hidden++;
    }
    if(doc.logo?.assetId&&!visibleLogo(doc))result.hidden++;
    if(doc.identity?.secondaryAssetId&&!visibleLogo(doc))result.hidden++;
    if(doc.identity?.badge&&!doc.slides.some(s=>!s.hideLogo&&(!doc.identity.badgeCover||coverPage(s))))result.hidden++;
    if(hiddenFooter(doc))result.hidden++;
    for(const s of doc.slides)result.hidden+=(s.freeElements||[]).filter(n=>dormant(s,n)).length;
    for(const s of doc.slides)if(hidden.some(k=>Array.isArray(s[k])?s[k].length:s[k]))result.hidden++;
    for(const [id,asset] of Object.entries(doc.assets)){
      if(!used.has(id))result.orphans++;
      if(metadata(bytes(asset)))result.metadata++;
    }
    return result;
  }
  // Work on a clone. Traverse by schema position, not by the spelling of
  // arbitrary nested keys. Scalars cannot conceal a second object graph.
  function allowPublic(doc,options){
    const keep=(n,fields,objects='')=>{
      if(!n)return;
      const scalar=new Set(fields.split(' ')),nested=new Set(objects.split(' ').filter(Boolean));
      for(const k of Object.keys(n)){
        if(!nested.has(k)&&(!scalar.has(k)||n[k]!==null&&typeof n[k]==='object'))delete n[k];
      }
    };
    const list=(v,test)=>Array.isArray(v)?v.filter(test):[];
    const numbers=v=>list(v,Number.isFinite);
    const rect=n=>keep(n,'x y w h');
    const marks='bold italic underline sup sub accent color fontPreset';
    function text(d){
      if(!d)return;
      keep(d,'cellFill cellInk align listType lineHeight fontSizePt autoFontSize fontPreset','blocks');
      for(const b of d.blocks||[]){
        keep(b,marks,'runs');
        for(const r of b.runs||[])keep(r,r.type==='math'?'type latex displayMode numbered label':'type text '+marks);
      }
    }
    function accent(a){
      keep(a,'visible slot customColor orientation front','rect');rect(a?.rect);
    }
    function tree(n){
      if(!n)return;
      if(n.type==='split'){
        keep(n,'type id gap direction autoLayout','children weights inset');
        n.weights=numbers(n.weights);
        if(n.inset)n.inset=n.inset.map(numbers);
        for(const child of n.children)tree(child);
      }else if(n.type==='block'){
        keep(n,'type id','block');block(n.block);
      }else keep(n,'type id cardId');
    }
    const seen=new Set();
    function block(n){
      if(!n||seen.has(n))return;
      seen.add(n);
      const common='id type role cls kind zIndex verticalAlign radiusPt detachedId ';
      const nodes='rect insets placement ';
      rect(n.rect);
      if(n.insets)n.insets=numbers(n.insets);
      if(n.placement){
        keep(n.placement,'mode parentCardId','rect');rect(n.placement.rect);
      }
      if(n.detachedId&&n.type==='image'){
        keep(n,'id type detachedId','rect placement');
        return;
      }
      switch(n.type){
        case 'card':
          keep(n,common+'variant tinted stepLayout lineOffset bannerSplitRatio syncGroupId revealStep resizeMode',
            nodes+'blocks style accent step title stripe padding contentTree paperSize paperLook');
          keep(n.style,'fill borderColor borderWidthPt radiusPt shadow');
          keep(n.paperSize,'mode w h');keep(n.paperLook,'background border shadow');
          accent(n.accent);
          n.padding=numbers(n.padding);n.stripe=numbers(n.stripe);
          block(n.step);block(n.title);tree(n.contentTree);
          // views() regenerates headerRow, bannerLeft and bannerRight on save.
          for(const b of n.blocks||[])block(b);
          break;
        case 'text':case 'free-text':
          keep(n,common+'defaultFontSizePt color bold align accentSlot autoWidth paddingPt backgroundColor'+(n.label==='图注'?' label':''),nodes+'doc');
          text(n.doc);break;
        case 'free-table':
          keep(n,common,nodes+'table');block(n.table);break;
        case 'table':
          keep(n,common+'hasHeaderRow fontSizePt compact striped tableStyle',
            nodes+'colWeights colAligns rows highlightRows highlightCols rowHeightsPt merges');
          for(const k of ['colWeights','highlightRows','highlightCols'])if(n[k])n[k]=numbers(n[k]);
          n.colAligns=list(n.colAligns,v=>['left','center','right','decimal'].includes(v));
          if(n.rowHeightsPt)for(const [i,h] of Object.entries(n.rowHeightsPt))if(!/^\d+$/.test(i)||!Number.isFinite(h))delete n.rowHeightsPt[i];
          for(const m of n.merges||[])keep(m,'row col rowSpan colSpan');
          for(const [i,row] of n.rows.entries())for(const [j,cell] of row.entries()){
            const covered=n.merges?.some(m=>i>=m.row&&i<m.row+m.rowSpan&&j>=m.col&&j<m.col+m.colSpan&&(i!==m.row||j!==m.col));
            if(covered)row[j]={blocks:[{runs:[]}]};else text(cell);
          }
          break;
        case 'math':keep(n,common+'latex displayMode numbered label',nodes);break;
        default:
          keep(n,common+'imageAssetId compareAssetId compareSplit figureSync border shadow',
            nodes+'imageCrop imageTransform annotations magnifiers plotBox axisCalibration'+(!options.paths?' imageSource':''));
          keep(n.imageSource,'linked localPath fileHash mtimeMs pdfPage');
          keep(n.imageCrop,'left right top bottom');
          keep(n.imageTransform,'zoom offsetX offsetY');
          rect(n.plotBox);
          if(n.axisCalibration){
            keep(n.axisCalibration,'logX logY','points');
            for(const p of n.axisCalibration.points||[])keep(p,'x y valueX valueY');
          }
          for(const a of n.annotations||[])keep(a,'id type color strokePt fillAlpha x y w h x1 x2 y1 y2'+(a.type==='label'?' text fontSizePt':''));
          for(const m of n.magnifiers||[]){
            keep(m,'id shape borderColor lineWidthPt showConnectors targetCardId','source target');
            rect(m.source);rect(m.target);
          }
      }
    }
    keep(doc,'schemaVersion transition defaultRevealEnabled density','assets meta theme typography footer slides logo identity progressBar');
    keep(doc.meta,options.author?'title meetingAndDate':'title meetingAndDate author');
    keep(doc.theme,'presetId hideAllAccents density','surface palette');
    if(doc.theme){
      doc.theme.palette=list(doc.theme.palette,v=>/^#[a-f0-9]{6}$/i.test(v));
      keep(doc.theme.surface,'presetId canvasBg cardBg cardBorderColor cardBorderWidthPt cardRadiusPt cardShadow inkPrimary inkSecondary inkMuted dividerColor tableHeaderBg');
    }
    keep(doc.footer,'text align showFooterText showPageNumber hideOnCover pageNumberFormat');
    keep(doc.typography,'cjkFont latinFont');
    keep(doc.progressBar,'slot customColor enabled position hideOnCoverAndThanks');
    keep(doc.logo,'assetId enabled opacity showOnCover showOnThankYou showOnContent','rect');rect(doc.logo?.rect);
    keep(doc.identity,'secondaryAssetId layout badge badgeCover watermark bar');
    for(const s of doc.slides){
      keep(s,'id sourceTemplate layout hideFooter hideLogo revealEnabled hideAccents density fullFigure backgroundColor'+
        (!options.notes?' notes':'')+(!options.backups?' isBackup':'')+(!options.hidden?' stashedFooterWeight':''),
        'elements cards bento freeElements templateBounds headerConfig sectionAccent thankAccent citation figureLabeling'+
        (!options.hidden?' hiddenHeader stash stashedFooterCard':''));
      tree(s.bento);rect(s.templateBounds);
      keep(s.headerConfig,'heightPt placement');
      keep(s.figureLabeling,'enabled style position');
      accent(s.sectionAccent);accent(s.thankAccent);text(s.citation);
      for(const b of [...(s.elements||[]),...(s.freeElements||[]),...(s.hiddenHeader||[]),...(s.stash||[]),s.stashedFooterCard])block(b);
      if(s.cards)for(const [id,c] of Object.entries(s.cards)){
        if(!s.elements?.includes(c)||id!==c.id)delete s.cards[id];else block(c);
      }
    }
    return doc;
  }
  // Project a subset before export without losing the provenance of a
  // meeting line mirrored from a cover outside the selection.
  function subset(source,slides){
    const view={...source,slides};
    const text=source.footer?.text;
    if(text&&publicMeta(view).meetingAndDate!==text&&source.slides.some(s=>
      (s.isBackup||!slides.some(p=>p.id===s.id))&&coverPage(s)&&visibleField(s,['cover-eyebrow'])===text))
      view.footer={...source.footer,text:''};
    return view;
  }
  function prepare(source,options){
    const doc=structuredClone(source);
    if(typeof DataBinding!=='undefined')DataBinding.materialize(doc);
    if(doc.activeVariantId)doc.slides=VariantOrder.slides(doc);
    delete doc.variants;
    delete doc.activeVariantId;
    if(options.backups)doc.slides=doc.slides.filter(s=>!s.isBackup);
    if(!doc.slides.length)throw Error('全部为备用页，请保留备用页或先设置正文页。');
    for(const s of doc.slides){
      if(options.notes)delete s.notes;
      if(options.hidden){
        for(const k of hidden)delete s[k];
        if(s.freeElements)s.freeElements=s.freeElements.filter(n=>!dormant(s,n));
        // No historic payload is needed to reconstruct an attachment.
        for(const n of s.freeElements||[]){
          const p=n.placement;
          if(!p)continue;
          const {x,y,w,h}=p.rect||n.rect;
          n.placement=p.mode==='anchored'?{mode:'anchored',parentCardId:p.parentCardId,rect:{x,y,w,h}}:
            {mode:'free',rect:{...n.rect}};
        }
      }
    }
    if(options.identity){delete doc.logo;delete doc.identity}
    if(options.hidden&&!visibleLogo(doc)){
      delete doc.logo;
      if(doc.identity){delete doc.identity.secondaryAssetId;delete doc.identity.watermark}
    }
    if(options.hidden&&doc.identity?.badge&&!doc.slides.some(s=>!s.hideLogo&&(!doc.identity.badgeCover||coverPage(s))))delete doc.identity.badge;
    const visible=publicMeta(doc);
    // Cover edits can also populate the global footer. Drop that copy
    // when its cover is removed, preserving independently edited footers.
    if(doc.footer?.text){
      const linked=doc.footer.text!==visible.meetingAndDate&&source.slides.some(s=>
        (options.backups&&s.isBackup||source.activeVariantId&&!doc.slides.some(p=>p.id===s.id))&&
        coverPage(s)&&visibleField(s,['cover-eyebrow'])===doc.footer.text);
      if(linked||options.hidden&&hiddenFooter(doc))doc.footer.text='';
    }
    doc.meta=options.author?visible:{...doc.meta,...visible};
    walk(doc,n=>{
      if(options.paths)delete n.imageSource;
      if(options.hidden)delete n.hiddenParts;
      if(options.hidden&&n.placement?.mode==='flow')n.placement={mode:'flow'};
      for(const k of Object.keys(n)){
        if(options.paths&&(isPath(k)||absolute(n[k])&&!['text','latex','notes'].includes(k))||options.author&&personal(k))delete n[k];
      }
    });
    return allowPublic(doc,options);
  }
  // Convert original-image coordinates to the physically smaller pixel grid.
  function rebase(block,asset,crop){
    const x=t=>(t*asset.width-crop.left)/crop.width,y=t=>(t*asset.height-crop.top)/crop.height;
    const clip=v=>Math.max(0,Math.min(1,v));
    function rect(r){
      const a=clip(x(r.x)),b=clip(y(r.y)),w=clip(x(r.x+r.w))-a,h=clip(y(r.y+r.h))-b;
      return w>0&&h>0?{...r,x:a,y:b,w,h}:null;
    }
    if(block.annotations)block.annotations=block.annotations.map(a=>{
      if(a.type==='rect')return rect(a);
      if(a.type==='label'){
        const p=x(a.x),q=y(a.y);
        return p===clip(p)&&q===clip(q)?{...a,x:p,y:q}:null;
      }
      const x1=x(a.x1),x2=x(a.x2),y1=y(a.y1),y2=y(a.y2);
      let start=0,end=1;
      for(const [p,d] of [[x1,x2-x1],[y1,y2-y1]]){
        if(!d){if(clip(p)!==p)return null;continue}
        const from=-p/d,to=(1-p)/d;
        start=Math.max(start,Math.min(from,to));end=Math.min(end,Math.max(from,to));
      }
      return start<end?{...a,x1:clip(x1+start*(x2-x1)),y1:clip(y1+start*(y2-y1)),x2:clip(x1+end*(x2-x1)),y2:clip(y1+end*(y2-y1))}:null;
    }).filter(Boolean);
    if(block.magnifiers)block.magnifiers=block.magnifiers.map(m=>({...m,source:rect(m.source),target:rect(m.target)})).filter(m=>m.source&&m.target);
    if(block.plotBox){
      block.plotBox=rect(block.plotBox)??undefined;
      if(!block.plotBox&&block.imageTransform?.zoom<.7)block.imageTransform={zoom:1,offsetX:0,offsetY:0};
    }
    if(block.axisCalibration){
      const points=block.axisCalibration.points.map(p=>({...p,x:x(p.x),y:y(p.y)}));
      if(points.every(p=>p.x===clip(p.x)&&p.y===clip(p.y)))block.axisCalibration.points=points;
      else delete block.axisCalibration;
    }
    delete block.imageCrop;
  }
  return {defaults,refs,audit,prepare,subset,rebase,metadata};
})();
