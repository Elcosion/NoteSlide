'use strict';
function asDataURL(file){
  return new Promise((ok,fail)=>{
    const reader=new FileReader();
    reader.onload=()=>ok(reader.result);
    reader.onerror=fail;
    reader.readAsDataURL(file);
  });
}
async function rasterSlide(index,scale,card,{sheet,original,project,host,nodeEl,css,review=false,transparent=false}){
  let w=960,h=540;
  if(card){
    const el=[...sheet.querySelectorAll('[data-node]')].find(n=>n.dataset.node===card.id);
    if(!el)throw Error('找不到所选便签。');
    const pad=card.type==='card'?18:0;
    w=Math.ceil(card.rect.w+2*pad);h=Math.ceil(card.rect.h+2*pad);
    sheet.replaceChildren(el);
    Object.assign(sheet.style,{width:w+'pt',height:h+'pt'});
    el.style.left=el.style.top=pad+'pt';
  }
  if(transparent){
    sheet.style.setProperty('background','transparent','important');
    if(card?.type==='card')sheet.firstElementChild.style.setProperty('box-shadow','none','important');
  }
  if(!review&&(card?nodeEl(card):original).querySelector('.overflow,.outside'))throw Error('这一页有内容超出边界，请先调整。');
  if(project.logo?.enabled&&!project.assets[project.logo.assetId])throw Error('Logo 文件缺失。');
  await host.hydrate();
  await Promise.all([...sheet.querySelectorAll('img')].map(async img=>{
    const id=img.dataset.compare||img.dataset.logo||allCards(project.slides[index]).find(n=>n.id===img.closest('[data-node]')?.dataset.node)?.imageAssetId;
    if(id&&project.assets[id])img.src=frozenGraphic(host.source(project.assets[id]));
    if(!img.src.startsWith('data:'))throw Error('请检查图片。');
    await img.decode();
  }));
  await document.fonts.ready;
  // Draw a self-contained XHTML snapshot inside SVG. Chromium performs
  // text shaping, object-fit, nested SVG clipping and KaTeX at output DPI.
  sheet.classList.add("figureStatic");
  const outer=document.createElement('div');
  outer.className='preview';
  element(outer,'style','',css);
  outer.append(sheet);
  const xml=new XMLSerializer().serializeToString(outer);
  const width=w*scale,height=h*scale;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+(w*4/3)+' '+(h*4/3)+'">'+
    '<foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>';
  const data=await asDataURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  const image=new Image();
  image.src=data;
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:transparent,willReadFrequently:true});
  if(!ctx)throw Error('无法创建高清画布');
  // The outer SVG load event precedes Chromium's first font layout in
  // foreignObject. A single draw can silently omit every glyph. Force
  // layout, then require identical full-resolution pixels across frames.
  let last;
  for(let attempt=0;attempt<10;attempt++){
    if(transparent)ctx.clearRect(0,0,width,height);
    ctx.drawImage(image,0,0);
    const frame=new Uint32Array(ctx.getImageData(0,0,width,height).data.buffer);
    if(attempt>=2&&frame.every((v,i)=>v===last[i]))break;
    if(attempt===9)throw Error('渲染尚未稳定，请重新导出。');
    last=frame;
    await new Promise(ok=>setTimeout(ok,35));
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  canvas.width=canvas.height=0;
  if(!blob)throw Error('图片生成失败。');
  return blob;
}
