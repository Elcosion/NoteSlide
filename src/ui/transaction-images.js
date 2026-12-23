'use strict';
// The transaction core sees only data URLs, decoded dimensions and plot boxes.
// Never load arbitrary paths or issue a request on behalf of a selector.
const TransactionImages=(()=>{
  async function decode(url){
    if(typeof url!=='string'||!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[a-zA-Z0-9+/]+=*$/.test(url))
      throw Error('换图需要 PNG、JPEG、WebP 或 SVG 的 base64 dataUrl');
    const src=sanitizeSvgSource(url),img=new Image();
    img.src=frozenGraphic(src);
    await img.decode();
    const mimeType=src.slice(5,src.indexOf(';')),filename='figure.'+mimeType.slice(6).split('+')[0];
    return {id:uid(),src,width:img.naturalWidth,height:img.naturalHeight,filename,mimeType};
  }
  async function measure(asset,n,provided){
    const plotBox=provided??n.plotBox??await PlotTools.estimate(asset);
    if(!PlotBox.valid(plotBox))throw Error('无法识别绘图区 '+n.id);
    const {width,height,left,top}=cropBox(asset,n.imageCrop);
    const box={x:(plotBox.x*asset.width-left)/width,y:(plotBox.y*asset.height-top)/height,
      w:plotBox.w*asset.width/width,h:plotBox.h*asset.height/height};
    return {width,height,box,plotBox};
  }
  return {decode,measure};
})();
