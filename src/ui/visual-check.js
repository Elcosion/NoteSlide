'use strict';
const VisualCheck=(()=>{
  const area=r=>r.width*r.height;
  function overlap(a,b){
    const w=Math.min(a.right,b.right)-Math.max(a.left,b.left);
    const h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
    return Math.max(0,w)*Math.max(0,h)/Math.max(1,Math.min(area(a),area(b)));
  }
  function darkInk(img,crop){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=requireValue(canvas.getContext('2d'));
    ctx.drawImage(img,crop.left,crop.top,crop.width,crop.height,0,0,128,128);
    const data=ctx.getImageData(0,0,128,128).data;
    let transparent=0,ink=0,dark=0;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<48){transparent++;continue}
      ink++;
      if(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]<92)dark++;
    }
    return transparent>1024&&dark>40&&dark>ink*.18;
  }
  function checkPage(page,doc,warn){
    const fields=Array.from(page.querySelectorAll('.field:not(.blank)'));
    const bodies=fields.filter(el=>el.closest('.card')&&!el.hasAttribute('data-row')&&!/title|step/i.test(byCard(el)?.kind||''));
    const sizes=bodies.map(el=>parseFloat(getComputedStyle(el).fontSize)*.75).sort((a,b)=>a-b);
    for(const field of fields){
      const formula=field.querySelectorAll('.katex-display');
      if([...formula].some(el=>el.scrollWidth>field.clientWidth+1||el.querySelector('.katex-html')?.scrollWidth>field.clientWidth+1))
        warn(field,'FORMULA_OVERFLOW','行间公式超出文本框宽度','split_formula_or_widen');
      if(field.hasAttribute('data-row')&&(field.classList.contains('overflow')||parseFloat(getComputedStyle(field).fontSize)<13.33))
        warn(field,'DENSE_TABLE','表格文字拥挤或小于 10 pt','widen_column_or_split_table');
      if(!/title|标题/i.test([byCard(field)?.role,byCard(field)?.kind,field.getAttribute('aria-label')].join(' ')))continue;
      if(bodies.some(b=>b!==field&&overlap(b.getBoundingClientRect(),field.getBoundingClientRect())>.1))
        warn(field,'TITLE_OVERLAP','标题和正文发生重叠','adjust_header_height');
    }
    for(const free of page.querySelectorAll('.freeElement')){
      if(fields.some(f=>!f.closest('.freeElement')&&overlap(free.getBoundingClientRect(),f.getBoundingClientRect())>.38))
        warn(free,'FREE_OCCLUSION','自由元素可能遮挡正文','move_free_element');
    }
    for(const slot of page.querySelectorAll('.slot')){
      const b=byCard(slot),asset=doc.assets[b.imageAssetId],img=slot.querySelector('img');
      if(!asset||!img||!img.naturalWidth)continue;
      const rect=cropBox(asset,b.imageCrop);
      const dpi=Math.max(rect.width/b.rect.w,rect.height/b.rect.h)*72/(b.imageTransform?.zoom||1);
      if(dpi<96&&asset.mimeType!=='image/svg+xml')warn(slot,'LOW_DPI','有效分辨率约 '+Math.round(dpi)+' DPI','replace_with_higher_resolution');
      if(doc.theme.surface?.presetId==='dark-keynote'&&darkInk(img,rect))
        warn(slot,'LOW_CONTRAST','透明图片中存在深色线条，请检查暗底可读性','add_light_background');
    }
    return sizes[Math.floor(sizes.length/2)]||0;
  }
  return {checkPage};
})();
