'use strict';
const PNGExport=(()=>{
  let css,transparent=false,annotations=true;
  async function raster(index,scale,card,copying=false){
    const sheet=cleanSheet(index),original=pages[index];
    check(original);
    css??=globalThis.cliStyleSheet||(host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n'));
    if(copying&&!annotations)sheet.querySelectorAll('.annotationLayer,.figureLabel,.detailSample').forEach(n=>n.remove());
    return rasterSlide(index,scale,card,{sheet,original,project,host,nodeEl,css,transparent:copying&&transparent});
  }
  function pageName(index,ordinal=index+1,digits=2){
    const s=project.slides[index],title=s.sourceTemplate==='cover-minimal'?'封面':slideTitle(s);
    const clean=Array.from(title.replace(/[<>:"/\\|?*\x00-\x1F]+/g,'_').trim()).slice(0,80).join('')||'未命名';
    return {title:clean,filename:String(ordinal).padStart(digits,'0')+'_'+clean+'.png'};
  }
  async function save(scale=2,index=current,ask=false){
    if(![1,2,3,4].includes(scale)||!pages[index]||!host.idle())return false;
    closeEfficiency();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    return host.run(async()=>{
      const ordinal=VariantOrder.indices(project).indexOf(index);
      const {filename,title}=pageName(index,ordinal+1);
      const blob=await raster(index,scale);
      if(host.desktop){
        if(!await host.savePNG(new Uint8Array(await blob.arrayBuffer()),ordinal,scale,{...host.exportOptions(ask),title})){message('已取消 PNG 导出。');return false}
      }else{
        downloadBlob(blob,filename);
      }
      message('已导出高清 PNG · '+(960*scale)+' × '+(540*scale));
      return true;
    });
  }
  /** @param {number[]=} selection */
  async function all(scale,backup,ask=false,selection=undefined){
    if(!host.idle()||![1,2,3,4].includes(scale))return;
    const indexes=VariantOrder.indices(project).filter(i=>selection?selection.includes(i):backup||!project.slides[i].isBackup);
    if(!indexes.length)return message('没有可导出的正文页。');
    closeEfficiency();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    return host.run(async()=>{
      if(host.desktop&&!await host.batch('start',host.exportOptions(ask)))return;
      const files=/** @type {Record<string,Uint8Array>} */ ({}),digits=Math.max(2,String(indexes.length).length);
      let count=0;
      try{
        await host.hydrate();await document.fonts.ready;
        for(const index of indexes){
          const {filename}=pageName(index,count+1,digits);
          message('正在导出 PNG　'+(count+1)+' / '+indexes.length);
          const blob=await raster(index,scale),bytes=new Uint8Array(await blob.arrayBuffer());
          if(host.desktop)await host.batch('file',filename,bytes);
          else files[filename]=bytes;
          count++;
        }
        if(!host.desktop)downloadBlob(new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'}),'NoteSlide-'+scale+'x.zip');
        message('已导出 '+count+' 页高清 PNG。');
      }catch(e){throw Error((host.desktop?'已保存 '+count+' 页。':'')+e.message)}
      finally{if(host.desktop)await host.batch('end',count===indexes.length)}
    });
  }
  function bind(){
    const context=element(document.body,'div','outputMenu editOnly');
    context.popover='auto';context.id='pageMenu';
    let target;
    const configure=ThumbSet.menu(context,button(context,'toggleBackup','','',()=>{}));
    const choices=['PDF','PNG','PPTX'].map(format=>button(context,'exportSelection'+format,'导出选中页','',e=>{
      const list=pageSet.slice();
      context.hidePopover();
      if(format==='PDF')printSlides(true,false,e.shiftKey,list);
      else if(format==='PNG'){
        const scale=ExportBar.getScale();
        if(list.length===1)save(scale,list[0],e.shiftKey);
        else all(scale,true,e.shiftKey,list);
      }else savePowerPoint(e.shiftKey,list);
    }));
    const pageCopy=button(context,'copyPagePNG','复制为高清图片','复制为高清图片',()=>{
      context.hidePopover();copy(null,target);
    });
    const opts=copyOptions(context);
    $('pages').addEventListener('contextmenu',e=>{
      const thumb=eventElement(e).closest('.thumb');if(!thumb)return;
      e.preventDefault();
      target=thumbs.findIndex(t=>thumb.contains(t));
      configure(target);
      pageCopy.hidden=opts.hidden=pageSet.length>1;
      for(const [i,b] of choices.entries()){
        b.textContent='导出选中的 '+pageSet.length+' 页为 '+['PDF','PNG','PPTX'][i];
        b.setAttribute('aria-label',b.textContent);
      }
      context.style.left=clamp(e.clientX,5,innerWidth-226)+'px';
      context.showPopover();
      context.style.top=clamp(e.clientY,5,innerHeight-context.offsetHeight-5)+'px';
    });
  }
  function copyOptions(menu){
    const row=element(menu,'div','copyOptions');
    const annotation=element(element(row,'label','','带标注'),'input');
    const alpha=element(element(row,'label','','透明底'),'input');
    alpha.type=annotation.type='checkbox';
    const sync=()=>{annotation.checked=annotations;alpha.checked=transparent};
    alpha.onchange=()=>transparent=alpha.checked;annotation.onchange=()=>annotations=annotation.checked;
    sync();
    if(menu.id==='pageMenu')menu.addEventListener('toggle',sync);
    return row;
  }
  async function copy(card=null,index=current){
    return host.run(async()=>{
      const blob=await raster(index,Math.max(2,ExportBar.getScale()),card,true);
      if(host.desktop)await host.copyCard(new Uint8Array(await blob.arrayBuffer()));
      else await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      message('已复制高清 PNG。');
    });
  }
  return {save,bind,copy,all,raster,copyOptions};
})();
function exportPNG(scale=2,index=current){return PNGExport.save(scale,index)}
function bindPNG(){PNGExport.bind()}
