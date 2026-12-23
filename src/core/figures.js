'use strict';
const FigureModel=(()=>{
  function valid(s){
    return !!s&&typeof s.linked==='boolean'&&(s.localPath==null||typeof s.localPath==='string'&&s.localPath.length<32768)&&
      (s.fileHash==null||typeof s.fileHash==='string'&&/^[a-f0-9]{64}$/i.test(s.fileHash))&&
      (s.mtimeMs==null||Number.isFinite(s.mtimeMs))&&(s.pdfPage==null||Number.isSafeInteger(s.pdfPage)&&s.pdfPage>0);
  }
  function changed(source,next){
    return !!(source?.linked&&next&&source.localPath===next.localPath&&
      (source.fileHash?source.fileHash!==next.fileHash:source.mtimeMs!==next.mtimeMs));
  }
  function ratio(a,b){
    return !!(a?.width&&a.height&&b.width&&b.height&&Math.abs(b.width*a.height/(b.height*a.width)-1)>.0800000001);
  }
  const warning='新图比例变化较大，建议检查裁切框与标注位置';
  function apply(block,asset,source,trim,keep={crop:true,zoom:true,annotations:true}){
    block.imageAssetId=asset.id;
    if(source)block.imageSource=source;else delete block.imageSource;
    if(!keep.crop)delete block.imageCrop;
    else if(!block.imageCrop&&trim)block.imageCrop={...trim};
    if(!keep.zoom)delete block.imageTransform;
    if(!keep.annotations){delete block.axisCalibration;delete block.annotations;delete block.magnifiers}
  }
  return {valid,changed,ratio,warning,apply};
})();
