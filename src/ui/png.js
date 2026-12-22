'use strict';
const PNGExport=(()=>{
  let css;
  async function raster(index,scale,card){
    const sheet=cleanSheet(index),original=pages[index];
    check(original);
    css??=host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n');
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
  function bind(){
    const context=element(document.body,'div','outputMenu editOnly');
    context.popover='auto';context.id='pageMenu';
    let target;
    const backup=button(context,'toggleBackup','','',()=>{
      context.hidePopover();setBackup([target],!project.slides[target].isBackup);
    });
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
      backup.textContent=project.slides[target].isBackup?'恢复为正文页':'设为备用页';
      backup.setAttribute('aria-label',backup.textContent);
      context.style.left=clamp(e.clientX,5,innerWidth-226)+'px';
      context.style.top=clamp(e.clientY,5,innerHeight-142)+'px';
      context.showPopover();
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
  return {save,bind,copy};
})();
function exportPNG(scale=2,index=current){return PNGExport.save(scale,index)}
function bindPNG(){PNGExport.bind()}
