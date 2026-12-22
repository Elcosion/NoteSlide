'use strict';
function prepareHandout(undo){return buildHandout(undo,project,cleanSheet)}
function textFits(scope=pages) {
  completeDeck();
  AutoFit.flush();
  const included=new Set(scope);
  for (const [index,page] of pages.entries()) {
    if(!included.has(page))continue;
    check(page);
    const outside=page.querySelector('.outside');
    if(outside){
      go(index);
      select(byCard(outside));
      message('第 '+(index+1)+' 页有元素超出画布，请调整位置或尺寸。');
      return false;
    }
    const bad = page.querySelector('.overflow');
    if (!bad) continue;
    go(index);
    bad.focus();
    message('第 '+(index+1)+' 页的'+bad.getAttribute('aria-label')+'超界，请精简后再预览或导出。');
    return false;
  }
  return true;
}

function togglePreview() {
  if(cropping) finishCrop(true);
  if (!preview && !textFits()) return;
  preview = !preview;
  document.body.classList.toggle('preview',preview);
  requireValue($('preview').lastElementChild).textContent = preview ? '返回编辑' : '放映';
  go(current);
  fit();
}

let printing=false;
async function printSlides(includeBackup=false,handout=false) {
  if(printing || isPresenting()) return;
  closeEfficiency();
  endAnnotations();
  if(document.querySelector('dialog[open]')) return;
  if(cropping) finishCrop(true);
  activeElement().blur();
  clearEditing();
  if (pending.size) return message('图片正在解码，请稍后导出。');
  completeDeck();
  const scope=pages.filter((_,i)=>includeBackup||!project.slides[i].isBackup);
  if(!scope.length)return message('当前工程仅有备用页，请选择导出全部 PDF。');
  if(project.logo?.enabled&&!project.assets[project.logo.assetId]) return message('全稿 Logo 原图缺失，请重新上传或移除。');
  message('正在准备 PDF…');
  const undo=[];
  printing=true;
  document.body.inert=true;
  try {
    await document.fonts.ready;
    const jobs=scope.flatMap(page=>Array.from(page.querySelectorAll('.picture img,.pageLogo img'),img=>prepareImage(img,undo,project,byCard)));
    if((await Promise.allSettled(jobs)).some(j=>j.status==='rejected')) throw Error('decode');
    if(!textFits(scope)) return;
    // Keep physical page offsets identical in both desktop exports. On the web
    // the print dialog cannot accept a page range, so use print CSS instead.
    const selected=new Set(scope),range=[];
    if(scope.length!==pages.length)pages.forEach((page,i)=>{
      if(selected.has(page))range.push(i+1);
      else if(!host.desktop)page.classList.add('omitFromPrint');
    });
    requireValue(getSelection()).removeAllRanges();
    if(!host.desktop)message('');
    if(handout)await prepareHandout(undo);
    await host.print(range,handout);
  }catch{
    message('图片加载失败或超出画布上限，请检查后再导出。');
  }finally{
    for(const p of pages)p.classList.remove('omitFromPrint');
    undo.forEach(fn=>fn());
    document.body.inert=false;
    printing=false;
  }
}
