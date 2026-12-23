'use strict';
async function importedPowerPoint(bytes,mode,trim,title){
  const reader=await loadPptxImporter();
  const {input,stats}=reader.parse(bytes,fflate,b=>b.toBase64(),mode,trim);
  input.meta={title,meetingAndDate:''};
  const doc=reader.style(await globalThis.Headless.compile(input,null),input);
  archive.validate(doc);
  return {doc,stats};
}
async function pptxImportBytes(encoded,options){
  const {doc,stats}=await importedPowerPoint(Uint8Array.fromBase64(encoded),options.mode,options.trim,options.title);
  return {encoded:archive.pack(doc).toBase64(),stats};
}
function bindPptxImport(hide,open){
  const input=document.createElement('input');
  input.type='file';input.accept='.pptx';input.id='importPowerPointFile';input.hidden=true;
  document.body.append(input);
  $('importPptx').onclick=()=>{hide();input.click()};
  input.onchange=()=>{
    const file=input.files?.[0];input.value='';
    if(!file)return;
    if(!/\.pptx$/i.test(file.name)||file.size>256*1024*1024)return message('请选择不超过 256 MiB 的 .pptx 文件。');
    const dialog=element(document.body,'dialog');
    dialog.id='pptxMode';dialog.style.width='410px';
    dialog.onclose=()=>dialog.remove();
    element(dialog,'h2','','导入 PowerPoint');
    const title=element(dialog,'p','',file.name);
    title.style.cssText='margin:10px 0 16px;overflow-wrap:anywhere;color:var(--muted)';
    const options=element(dialog,'div');
    for(const [value,label,desc] of [
      ['bento','智能 Bento 重排','根据图表和正文重新组织便签，适合统一版式。'],
      ['native','原生转换','保留图文与表格的相对位置，转换为自由层对象。']
    ]){
      const row=element(options,'label');
      row.style.cssText='display:block;cursor:pointer;padding:12px;margin-bottom:8px;border-radius:12px;background:var(--soft)';
      const radio=element(row,'input');
      radio.type='radio';radio.name='mode';radio.value=value;radio.checked=value==='bento';
      element(row,'strong','',' '+label);
      const detail=element(row,'div','',desc);
      detail.style.cssText='color:var(--muted);font-size:12px;line-height:1.5;margin:5px 0 0 20px';
    }
    const line=element(dialog,'label'),trim=element(line,'input');
    trim.type='checkbox';trim.id='pptxTrim';element(line,'span','',' 自动去除图片白边');
    const actions=element(dialog,'div','dialogActions');
    button(actions,'','取消','取消',()=>dialog.close());
    button(actions,'startPptxImport','导入演示','导入',()=>{
      const mode=options.querySelector(':checked').value;
      dialog.close();
      host.run(async()=>{
        const {doc,stats}=await importedPowerPoint(new Uint8Array(await file.arrayBuffer()),mode,trim.checked,file.name.replace(/\.pptx$/i,''));
        await open(doc);
        const summary='已导入 '+stats.slides+' 页、'+stats.images+' 张图片、'+stats.tables+' 个表格和 '+stats.notes+' 页备注。';
        if(!stats.warnings.length)return message(summary);
        const result=element(document.body,'dialog');
        result.onclose=()=>result.remove();
        element(result,'h2','','导入完成');
        element(result,'p','',summary);
        const list=element(result,'div');
        list.style.cssText='margin-top:12px;color:var(--muted);line-height:1.65;max-height:38vh;overflow:auto';
        for(const warning of stats.warnings)element(list,'div','',warning);
        button(element(result,'div','dialogActions'),'','知道了','知道了',()=>result.close()).className='primary';
        result.showModal();
      });
    }).className='primary';
    dialog.showModal();
  };
}
