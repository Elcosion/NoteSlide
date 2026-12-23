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
    walk(doc.slides,n=>{if(n.imageAssetId)items.push(n)});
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
    }else return /<(?:metadata|title|desc)\b|<!--/i.test(new TextDecoder().decode(bytes));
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
  function audit(doc,bytes){
    const entries=refs(doc),used=new Set(entries.map(b=>b.imageAssetId));
    if(doc.logo?.assetId)used.add(doc.logo.assetId);
    const result={notes:doc.slides.filter(s=>s.notes).length,backups:doc.slides.filter(s=>s.isBackup).length,
      crops:entries.filter(b=>b.imageCrop).length,paths:0,metadata:0,orphans:0,author:0,hidden:0};
    walk(doc,n=>{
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
    if(hiddenFooter(doc))result.hidden++;
    for(const s of doc.slides)if(hidden.some(k=>Array.isArray(s[k])?s[k].length:s[k]))result.hidden++;
    for(const [id,asset] of Object.entries(doc.assets)){
      if(!used.has(id))result.orphans++;
      if(metadata(bytes(asset)))result.metadata++;
    }
    return result;
  }
  function prepare(source,options){
    const doc=structuredClone(source);
    if(options.backups)doc.slides=doc.slides.filter(s=>!s.isBackup);
    if(!doc.slides.length)throw Error('全部为备用页，请保留备用页或先设置正文页。');
    for(const s of doc.slides){
      if(options.notes)delete s.notes;
      if(options.hidden)for(const k of hidden)delete s[k];
    }
    if(options.hidden&&doc.logo&&!visibleLogo(doc))delete doc.logo;
    const visible=publicMeta(doc);
    // Cover edits can also populate the global footer. Drop that copy
    // when its cover is removed, preserving independently edited footers.
    if(doc.footer?.text){
      const linked=options.backups&&doc.footer.text!==visible.meetingAndDate&&
        source.slides.some(s=>s.isBackup&&coverPage(s)&&visibleField(s,['cover-eyebrow'])===doc.footer.text);
      if(linked||options.hidden&&hiddenFooter(doc))doc.footer.text='';
    }
    doc.meta=options.author?visible:{...doc.meta,...visible};
    walk(doc,n=>{
      if(options.paths)delete n.imageSource;
      for(const k of Object.keys(n)){
        if(options.paths&&(isPath(k)||absolute(n[k])&&!['text','latex','notes'].includes(k))||options.author&&personal(k))delete n[k];
      }
    });
    return doc;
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
    delete block.imageCrop;
  }
  return {defaults,refs,audit,prepare,rebase,metadata};
})();
