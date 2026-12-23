'use strict';
const PNGExport=(()=>{
  let css;
  async function raster(index,scale,card){
    const sheet=cleanSheet(index),original=pages[index];
    check(original);
    css??=globalThis.cliStyleSheet||(host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n'));
    return rasterSlide(index,scale,card,{sheet,original,project,host,nodeEl,css});
  }
  async function save(scale=2,index=current){
    if(![2,3].includes(scale)||!pages[index]||!host.idle())return false;
    closeEfficiency();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    return host.run(async()=>{
      const blob=await raster(index,scale);
      if(host.desktop){
        if(!await host.savePNG(new Uint8Array(await blob.arrayBuffer()),index,scale)){message('已取消 PNG 导出。');return false}
      }else{
        downloadBlob(blob,'第'+(index+1)+'页-'+scale+'x.png');
      }
      message('已导出高清 PNG · '+(960*scale)+' × '+(540*scale));
      return true;
    });
  }
  async function all(scale,backup){
    if(!host.idle()||![2,3].includes(scale))return;
    const indexes=project.slides.map((s,i)=>backup||!s.isBackup?i:-1).filter(i=>i>=0);
    if(!indexes.length)return message('没有可导出的正文页。');
    closeEfficiency();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    return host.run(async()=>{
      if(host.desktop&&!await host.batch('start'))return;
      const files=/** @type {Record<string,Uint8Array>} */ ({}),digits=Math.max(2,String(indexes.length).length);
      let count=0;
      try{
        await host.hydrate();await document.fonts.ready;
        for(const index of indexes){
          const slide=project.slides[index];
          const title=slide.sourceTemplate==='cover-minimal'?'封面':slideTitle(slide);
          const clean=Array.from(title.replace(/[<>:"/\\|?*\x00-\x1F]+/g,'_').trim()).slice(0,80).join('')||'未命名';
          const filename=String(count+1).padStart(digits,'0')+'_'+clean+'.png';
          message('正在导出 PNG　'+(count+1)+' / '+indexes.length);
          const blob=await raster(index,scale),bytes=new Uint8Array(await blob.arrayBuffer());
          if(host.desktop)await host.batch('file',filename,bytes);
          else files[filename]=bytes;
          count++;
        }
        if(!host.desktop)downloadBlob(new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'}),'NoteSlide-'+scale+'x.zip');
        message('已导出 '+count+' 页高清 PNG。');
      }catch(e){throw Error((host.desktop?'已保存 '+count+' 页。':'')+e.message)}
      finally{if(host.desktop)await host.batch('end')}
    });
  }
  function bind(){
    const context=element(document.body,'div','outputMenu editOnly');
    context.popover='auto';context.id='pageMenu';
    let target;
    const configure=ThumbSet.menu(context,button(context,'toggleBackup','','',()=>{}));
    for(const scale of [2,3]){
      $('png'+scale).onclick=()=>save(scale);
      button(context,'','高清 PNG','导出此页高清 PNG · '+scale+'×',()=>{
        context.hidePopover();save(scale,target);
      }).dataset.png=scale;
    }
    $('pages').addEventListener('contextmenu',e=>{
      const thumb=eventElement(e).closest('.thumb');if(!thumb)return;
      e.preventDefault();
      target=thumbs.findIndex(t=>thumb.contains(t));
      configure(target);
      context.style.left=clamp(e.clientX,5,innerWidth-226)+'px';
      context.showPopover();
      context.style.top=clamp(e.clientY,5,innerHeight-context.offsetHeight-5)+'px';
    });
  }
  async function copy(card){
    return host.run(async()=>{
      const blob=await raster(current,2,card);
      if(host.desktop)await host.copyCard(new Uint8Array(await blob.arrayBuffer()));
      else await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      message('已复制高清便签 PNG。');
    });
  }
  return {save,bind,copy,all,raster};
})();
function exportPNG(scale=2,index=current){return PNGExport.save(scale,index)}
function bindPNG(){PNGExport.bind()}
