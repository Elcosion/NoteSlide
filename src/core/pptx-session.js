'use strict';
// This cache never enters the project archive. An import cannot bring its
// original paths, notes or cropped-out content into a later public copy.
const PptxSession=(()=>{
  function warning(name,size){
    if(/\.ppt$/i.test(name))return '这是旧版 .ppt 文件。请先用 PowerPoint 另存为 .pptx，再打开。';
    if(!/\.pptx$/i.test(name)||size>256*1024*1024)return '请选择不超过 256 MiB 的 .pptx 文件。';
    return '';
  }
  function snapshot(page,assets){
    const used={};
    for(const n of allCards(page))for(const id of [n.imageAssetId,n.compareAssetId]){
      if(id&&assets[id])used[id]=assets[id];
    }
    return {slides:[structuredClone(page)],assets:used};
  }
  function restore(page,mode,doc){
    const next=structuredClone(doc.slides[0]);
    for(const key of ['id','notes','isBackup','hideFooter','hideLogo','citation','aiLock','density','slideKey','revealEnabled','hideAccents','figureLabeling']){
      if(key in page)next[key]=page[key];
    }
    next.pptxMode=mode;
    return next;
  }
  // Recompute the first Bento conversion from the currently edited native
  // elements, including their rich text, filled-in table cells and image IDs.
  function nativeItems(page,source){
    return (page.freeElements||[]).map(n=>{
      const ref=source.originals.get(n.id),rect={...n.rect};
      if(n.type==='free-text')return {rect,rich:n.doc,defaultFontSizePt:n.defaultFontSizePt,
        isTitle:ref?.isTitle,ph:ref?.ph};
      if(n.type==='free-image')return {rect,image:n.imageAssetId,owner:n};
      return {rect,table:n.table.rows.map(row=>row.map(plain)),richRows:n.table.rows,owner:n.table};
    });
  }
  return {warning,snapshot,restore,nativeItems};
})();