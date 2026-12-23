'use strict';
/** @param {number[]=} indices */
async function powerPointBytes(indices=undefined){
  completeDeck();await host.hydrate();
  await document.fonts.ready;
  AutoFit.flush();await document.fonts.ready;
  const css=globalThis.cliStyleSheet||(host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n'));
  const writePptx=await loadLocalModule('pptx-write');
  return writePptx(indices??VariantOrder.indices(project),{project,pages,css});
}
async function extractPowerPointTemplate(bytes){
  const reader=await loadLocalModule('pptx-read');
  const {theme,typography,logo,footer,summary}=await reader.readPptxStyle(bytes);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 220" width="720" height="220">'+
    theme.palette.map((color,i)=>'<rect x="'+(60+i*104)+'" y="'+(160-i*28)+'" width="80" height="'+(48+i*28)+'" fill="'+color+'" rx="9"/>').join('')+'</svg>';
  const input={theme,typography,meta:{title:'演示模板',meetingAndDate:footer},footer:{text:footer,showFooterText:!!footer},slides:[
    {layout:'cover-minimal',title:'研究进展报告',eyebrow:'RESEARCH   /   SEMINAR',authors:'报告人',affiliation:'研究单位'},
    {layout:'blank',title:'实验结果',cards:[{title:'分组对比',svg,caption:'示意图 · 六组样本'}]},
    {layout:'blank',title:'数据汇总',cards:[{title:'测量结果',table:[['样本','均值','标准差'],['A','12.4','0.6'],['B','17.2','0.5'],['C','21.3','0.8']]}]}
  ]};
  const doc=await globalThis.Headless.compile(input,null);
  if(logo){
    doc.assets[logo.asset.id]=logo.asset;
    doc.logo={...logoDefaults(),enabled:true,rect:logo.rect,assetId:logo.asset.id};
  }
  archive.validate(doc);
  return {doc,summary,data:archive.pack(doc,'template')};
}
async function pptxTemplateBytes(encoded){
  const {data,summary}=await extractPowerPointTemplate(Uint8Array.fromBase64(encoded));
  return {encoded:data.toBase64(),summary};
}
/** @param {number[]=} selection */
function savePowerPoint(ask=false,selection=undefined){
    const api=storage.api;
    closeEfficiency();
    if(cropping)finishCrop(true);
    activeElement().blur();clearEditing();
    host.run(async()=>{
      const bytes=await powerPointBytes(selection);
      if(api){if(!await api.pptx(bytes,host.exportOptions(ask)))return}
      else downloadBlob(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}),(project.meta.title||'演示文稿')+'.pptx');
      message('已导出 PowerPoint 演示文稿。');
    });
}
function bindPowerPoint(api,hide,previewTemplate){
  $('exportPptx').onclick=e=>{hide();savePowerPoint(e.shiftKey)};
  const picker=$('pptxFile');
  $('extractPptx').onclick=()=>{hide();picker.click()};
  picker.onchange=()=>{
    const file=picker.files?.[0];picker.value='';
    if(!file)return;
    host.run(async()=>{
      const {data,doc,summary}=await extractPowerPointTemplate(new Uint8Array(await file.arrayBuffer()));
      if(api){if(!await api.template(data))return}
      else downloadBlob(new Blob([data],{type:'application/zip'}),file.name.replace(/\.pptx$/i,'')+'.nstpl');
      await previewTemplate(doc);
      message(summary);
    });
  };
}
