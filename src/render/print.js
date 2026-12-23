'use strict';
function frozenGraphic(src){return sanitizeSvgSource(src,true)}
// Each figure gets its own ID and CSS scope. A clonable shadow tree also
// follows the slide into an A4 handout without leaking styles to other plots.
function inlinePrintGraphic(img,asset,undo){
  const still=frozenGraphic(storage.source(asset));
  const xml=new TextDecoder().decode(Uint8Array.fromBase64(still.slice(still.indexOf(',')+1)));
  const svg=new DOMParser().parseFromString(xml,'image/svg+xml').documentElement;
  if(!(svg instanceof SVGSVGElement)||svg.querySelector('parsererror'))throw Error('SVG 无法解析');
  const host=document.createElement('span');
  host.className='printGraphic';
  host.style.cssText='display:block;width:100%;height:100%;pointer-events:none;'+img.style.cssText;
  // The outer viewport implements object-fit:contain. Preserve the inner
  // viewBox, original user units, aspect ratio, paths, text and clip paths.
  const frame=document.createElementNS('http://www.w3.org/2000/svg','svg');
  frame.setAttribute('viewBox','0 0 '+asset.width+' '+asset.height);
  frame.setAttribute('preserveAspectRatio',img.style.objectFit==='fill'?'none':'xMidYMid meet');
  frame.style.cssText='display:block;width:100%;height:100%;color:black;font:16px serif;overflow:hidden';
  svg.setAttribute('width',String(asset.width));svg.setAttribute('height',String(asset.height));
  frame.append(document.importNode(svg,true));
  host.attachShadow({mode:'open',clonable:true}).append(frame);
  img.replaceWith(host);
  undo.push(()=>host.replaceWith(img));
}
// Keep bitmap pixels at source resolution. Annotations stay in their own SVG.
async function prepareImage(img,undo,project,byCard) {
  await img.decode();
  const card=img.dataset.logo?{imageAssetId:img.dataset.logo}:byCard(img);
  const asset=project.assets[img.dataset.compare||card.imageAssetId];
  if(asset.mimeType==='image/svg+xml'){
    if(!asset.src.startsWith('data:'))await storage.hydrate(project);
    return inlinePrintGraphic(img,asset,undo);
  }
  const source=await FigureLinks.printSource(img,card,asset);
  if(!card.imageCrop&&asset.mimeType==='image/png'&&source===img)return;
  const src=img.src,style=img.style.cssText;
  let data=source.src;
  if(card.imageCrop||asset.mimeType!=='image/png'){
    const rect=cropBox({width:source.naturalWidth,height:source.naturalHeight},card.imageCrop);
    const canvas=document.createElement('canvas');
    canvas.width=rect.width;canvas.height=rect.height;
    try{
      const context=canvas.getContext('2d');
      if(!context)throw Error('无法创建打印画布');
      context.imageSmoothingEnabled=false;
      context.drawImage(source,rect.left,rect.top,rect.width,rect.height,0,0,rect.width,rect.height);
      data=canvas.toDataURL('image/png');
      if(!data.startsWith('data:image/png;'))throw Error('Image exceeds canvas limit');
    }finally{canvas.width=canvas.height=0}
  }
  undo.push(()=>{img.src=src;img.style.cssText=style;img.classList.remove('printRaster')});
  if(card.imageCrop){img.style.cssText='';img.classList.add('printRaster')}
  img.src=data;
  await img.decode();
}
