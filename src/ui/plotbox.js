'use strict';
const PlotTools=(()=>{
  async function estimate(asset){
    const img=new Image();
    img.src=frozenGraphic(host.source(asset));await img.decode();
    const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(asset.width,asset.height));
    canvas.width=Math.max(1,Math.round(asset.width*scale));canvas.height=Math.max(1,Math.round(asset.height*scale));
    const ctx=requireValue(canvas.getContext('2d',{willReadFrequently:true}));
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    try{return PlotBox.detect(ctx.getImageData(0,0,canvas.width,canvas.height))}
    finally{canvas.width=0}
  }
  async function align(){
    if(preview||!host.idle())return;
    endAnnotations();
    const page=slide(),doc=project;
    await host.run(async()=>{
      await host.hydrate();
      const rows=[];
      let missing=0;
      for(const el of pages[current].querySelectorAll('.slot')){
        const n=byCard(el),asset=doc.assets[n.imageAssetId];
        if(!asset||isLocked(n))continue;
        const box=n.plotBox||await estimate(asset);
        if(!box){missing++;continue}
        const crop=cropBox(asset,n.imageCrop);
        const visible={x:(box.x*asset.width-crop.left)/crop.width,y:(box.y*asset.height-crop.top)/crop.height,
          w:box.w*asset.width/crop.width,h:box.h*asset.height/crop.height};
        if(!PlotBox.valid(visible)){missing++;continue}
        const p=parentOf(n)?.rect;
        const rect={...n.rect,x:n.rect.x+(p?.x||0),y:n.rect.y+(p?.y||0)};
        rows.push({block:n,plotBox:box,rect,box:visible,width:crop.width,height:crop.height});
      }
      if(page!==slide()||doc!==project)return;
      const result=PlotBox.align(rows);
      if(!result)return message('需要同排或同列的两张图，请手动标出完整绘图区。');
      mutate(()=>{
        rows.forEach(({block,plotBox},i)=>{
          HumanEdits.mark(block,'crop');block.plotBox=plotBox;block.imageTransform=result.transforms[i];
        });
      },'对齐多图绘图区');
      message('已对齐 '+rows.length+' 张图'+(result.exact?'':'，比例不同，优先对齐左轴和底轴')+(missing?'。另有 '+missing+' 张需手动标出绘图区':''));
    });
  }
  async function edit(n){
    const asset=project.assets[n?.imageAssetId],page=slide();
    if(!asset||preview||!host.idle()||isLocked(n))return;
    endAnnotations();
    await host.run(async()=>{
      await host.hydrate();
      const found=await estimate(asset);
      if(page!==slide()||asset!==project.assets[n.imageAssetId])return;
      const modal=element(document.body,'dialog','plotEditor editOnly');
      modal.id='plotEditor';modal.onclose=()=>modal.remove();
      element(modal,'h2','','标出绘图区');
      element(modal,'p','','将红色虚线贴合原图的四条坐标轴，保留轴外刻度与标签。');
      const view=element(modal,'div','plotPreview'),img=element(view,'img');
      img.src=frozenGraphic(host.source(asset));img.draggable=false;
      view.style.aspectRatio=String(asset.width/asset.height);
      view.style.width='min(100%, '+Math.max(80,asset.width/asset.height*52)+'vh)';
      const area=element(view,'div','plotFrame');
      let bounds=n.plotBox||found||{x:.12,y:.1,w:.8,h:.75};
      const controls=element(modal,'div','plotNumbers');
      function update(){
        const {x,y,w,h}=bounds;
        Object.assign(area.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
        controls.textContent='左 '+(x*100).toFixed(1)+'%　上 '+(y*100).toFixed(1)+'%　宽 '+(w*100).toFixed(1)+'%　高 '+(h*100).toFixed(1)+'%';
      }
      for(const key of ['nw','n','ne','e','se','s','sw','w']){
        const dot=element(area,'i');dot.dataset.edge=key;
        Object.assign(dot.style,{cursor:key+'-resize',left:key.includes('w')?'0':key.includes('e')?'100%':'50%',
          top:key.includes('n')?'0':key.includes('s')?'100%':'50%'});
      }
      area.onpointerdown=e=>{
        if(e.button!==0)return;
        e.preventDefault();
        const key=eventElement(e).dataset.edge;
        const {x,y,w,h}=bounds,r=view.getBoundingClientRect();
        area.setPointerCapture(e.pointerId);
        area.onpointermove=move=>{
          const dx=(move.clientX-e.clientX)/r.width,dy=(move.clientY-e.clientY)/r.height;
          const left=key?.includes('w')?clamp(x+dx,0,x+w-.025):x;
          const top=key?.includes('n')?clamp(y+dy,0,y+h-.025):y;
          const right=key?.includes('e')?clamp(x+w+dx,x+.025,1):x+w;
          const bottom=key?.includes('s')?clamp(y+h+dy,y+.025,1):y+h;
          bounds=key?{x:left,y:top,w:right-left,h:bottom-top}:{x:clamp(x+dx,0,1-w),y:clamp(y+dy,0,1-h),w,h};
          update();
        };
        area.onlostpointercapture=()=>area.onpointermove=null;
      };
      const actions=element(modal,'div','dialogActions');
      button(actions,'','恢复自动识别结果','自动识别',()=>{bounds=found;update()}).disabled=!found;
      button(actions,'','取消','取消',()=>modal.close());
      button(actions,'plotConfirm','保存原图中的绘图区','保存绘图区',()=>{
        modal.close();
        if(page===slide()&&asset===project.assets[n.imageAssetId])mutate(()=>{HumanEdits.mark(n,'crop');n.plotBox=bounds},'标记绘图区');
      }).className='primary';
      modal.showModal();update();
    });
  }
  function bind(){
    const row=element($('images'),'div','actionsRow plotTools');
    button(row,'plotEdit','标记或微调原图上的绘图区','微调绘图区',()=>edit(selected));
    button(row,'plotAlign','识别本页的科研图并对齐绘图区，保留外围刻度','对齐多图绘图区',align);
  }
  return {bind,align,estimate};
})();
