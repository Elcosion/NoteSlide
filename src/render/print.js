'use strict';
function frozenGraphic(src){return sanitizeSvgSource(src,true)}
// Chromium can re-encode JPEGs with chroma subsampling. Freeze decoded RGB
// pixels in a full-size lossless image. Original bytes stay in project.assets.
async function prepareImage(img,undo,project,byCard) {
  await img.decode();
  const card = img.dataset.logo?{imageAssetId:img.dataset.logo}:byCard(img);
  const asset = project.assets[card.imageAssetId];
  if(asset.mimeType==='image/svg+xml'){
    const live=img.src,still=frozenGraphic(live);
    if(live!==still){undo.push(()=>{img.src=live});img.src=still;await img.decode()}
    return;
  }
  if(!card.imageCrop&&asset.mimeType==='image/png') return;
  const rect=cropBox(asset,card.imageCrop);
  const canvas = document.createElement('canvas');
  canvas.width=rect.width;canvas.height=rect.height;
  const context=canvas.getContext('2d');
  if(!context)throw Error('无法创建打印画布');
  context.drawImage(img,rect.left,rect.top,rect.width,rect.height,0,0,rect.width,rect.height);
  const data = canvas.toDataURL('image/png');
  canvas.width = 0;
  if (!data.startsWith('data:image/png;')) throw Error('Image exceeds canvas limit');
  const src=img.src,style=img.style.cssText;
  undo.push(()=>{img.src=src;img.style.cssText=style});
  if(card.imageCrop) img.style.cssText='';
  img.src = data;
  await img.decode();
}
