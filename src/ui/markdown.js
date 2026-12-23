'use strict';
function bindMarkdown(api,hide){
  $('exportMarkdown').onclick=e=>{
    hide();closeEfficiency();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    host.run(async()=>{
      await host.hydrate();
      const data=MarkdownExport.files(VariantOrder.projectDeck(project),'assets',storage.source);
      if(api){
        if(!await api.markdown(data,host.exportOptions(e.shiftKey)))return;
      }else{
        const name=(project.meta.title||'演示文稿').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80);
        if(!data.assets.length)downloadBlob(new Blob([data.markdown],{type:'text/markdown;charset=utf-8'}),name+'.md');
        else{
          const parts={[name+'.md']:fflate.strToU8(data.markdown)};
          for(const {name,base64} of data.assets)parts['assets/'+name]=Uint8Array.fromBase64(base64);
          downloadBlob(new Blob([fflate.zipSync(parts,{level:0})],{type:'application/zip'}),name+'.zip');
        }
      }
      message('已导出 Markdown'+(data.assets.length?' 和 '+data.assets.length+' 张原图':'')+'。');
    });
  };
}
