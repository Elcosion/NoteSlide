'use strict';
// Decode inside the same network-isolated Chromium partition as deck images.
const AssetScanner=(()=>{
  function groups(files){
    const groups=new Map();
    for(const f of files){
      const stem=f.filename.replace(/\.[^.]+$/,'').toLowerCase();
      const key=stem.replace(/(?:before|after|处理前|处理后)/gi,'@pair').replace(/\d+/g,'#').replace(/[-_ ]+/g,'-');
      const prefix=stem.match(/^(.{3,}?)[_-][^_-]+$/)?.[1];
      const tags=new Set([stem,key]);
      if(prefix&&key===stem)tags.add(prefix+'-*');
      for(const tag of tags){
        if(!groups.has(tag))groups.set(tag,new Set());
        groups.get(tag).add(f.relativePath);
      }
    }
    return [...groups].filter(([,items])=>items.size>1).map(([key,items])=>({key,files:[...items]}));
  }
  async function decode(url,format,thumbnail){
    let width,height,source,unit='px';
    if(format==='pdf'){
      const job=(await pdfLibrary()).getDocument({data:Uint8Array.fromBase64(url.split(',')[1]),isEvalSupported:false,
        disableAutoFetch:true,disableStream:true,disableRange:true,verbosity:0});
      job.onPassword=()=>{void job.destroy()};
      try{
        const page=await (await job.promise).getPage(1);
        ({width,height}=page.getViewport({scale:1}));unit='pt';
        if(thumbnail){
          const viewport=page.getViewport({scale:Math.min(640/width,360/height)});
          source=document.createElement('canvas');source.width=Math.ceil(viewport.width);source.height=Math.ceil(viewport.height);
          await page.render({canvasContext:source.getContext('2d'),viewport,background:'#fff'}).promise;
        }
      }finally{await job.destroy()}
    }else{
      source=new Image();source.src=sanitizeSvgSource(url,true);await source.decode();
      width=source.naturalWidth;height=source.naturalHeight;
    }
    if(!(width>0&&height>0))throw Error('无有效尺寸');
    const aspectRatio=width/height,orientation=aspectRatio>1.2?'wide':aspectRatio<.83?'tall':'square';
    const info={width,height,unit,aspectRatio,orientation,recommendedPerSlide:aspectRatio>2?1:orientation==='tall'?3:2,
      estimatedDpiAt432Pt:['pdf','svg'].includes(format)?null:Math.round(width/6)};
    if(!thumbnail)return info;
    const c=document.createElement('canvas');c.width=640;c.height=360;
    const ctx=requireValue(c.getContext('2d'));
    const k=Math.min(640/width,360/height);
    ctx.fillStyle='white';ctx.fillRect(0,0,640,360);
    ctx.drawImage(requireValue(source),(640-width*k)/2,(360-height*k)/2,width*k,height*k);
    return {...info,thumb:c.toDataURL('image/png')};
  }
  async function sheet(files){
    const cols=Math.min(3,files.length),rows=Math.ceil(files.length/cols);
    if(!cols||rows*240>30000)throw Error('没有可预览素材或拼图过大，请分目录扫描');
    const canvas=document.createElement('canvas');canvas.width=cols*360;canvas.height=rows*240;
    const ctx=requireValue(canvas.getContext('2d'));
    ctx.fillStyle='#e9eff5';ctx.fillRect(0,0,canvas.width,canvas.height);
    for(const [i,f] of files.entries()){
      const x=i%cols*360+10,y=Math.floor(i/cols)*240+10;
      const image=new Image();image.src=f.thumb;await image.decode();
      ctx.fillStyle='white';ctx.fillRect(x,y,340,220);
      ctx.drawImage(image,x+10,y,320,180);
      ctx.fillStyle='#122f4c';ctx.font='600 15px "Microsoft YaHei", sans-serif';
      ctx.fillText(f.filename,x+12,y+205,242);
      ctx.fillStyle='#115e59';ctx.beginPath();ctx.roundRect(x+262,y+183,68,30,8);ctx.fill();
      ctx.fillStyle='white';ctx.font='bold 16px Arial';ctx.fillText(f.aspectRatio.toFixed(2),x+277,y+204,45);
    }
    return canvas.toDataURL().split(',')[1];
  }
  return {decode,groups,sheet};
})();
