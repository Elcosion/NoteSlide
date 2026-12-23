'use strict';
const AcademicLint=(()=>{
  const blocked=new Set(['OVERFLOW','TEXT_OVERFLOW','TABLE_OVERFLOW','FORMULA_OVERFLOW','MISSING_IMAGE','FORMULA_INVALID','DATA_INTEGRITY_VIOLATION','SVG_TEXT_CLIPPED']);
  const advisory=new Set(['REPEATED_LAYOUT','EXCESS_WHITESPACE','SVG_DECORATION']);
  const level=code=>blocked.has(code)?'error':advisory.has(code)?'info':'warning';
  function prose(text,codes){
    const cleaned=text.replace(/\$\$?[^$]*\$\$?|\([a-f]\)(?:\s*[-–]\s*\([a-f]\))?|\b(?:L-BFGS-B|BFGS|FFT|CNN|SVM|PCA|AdamW|ResNet-?\d+)\b|[([（](?:[munμkMG]?s|[kmcμn]?m|[kMG]?Hz|[mun]?V|kg|K|°C|%|dB|Pa|eV|J)(?:[²³]|\s*\/\s*s[²³]?)?[)\]）]/gi,' ');
    return /[;；]/.test(cleaned)||codes.some(code=>cleaned.includes(code));
  }
  function regression(before,after,min){
    if(!before)return [];
    const map=new Map(after.map(n=>[JSON.stringify([n.slideId,n.elementId]),n]));
    const result=/** @type {any[]} */([]);
    for(const n of before){
      const v=map.get(JSON.stringify([n.slideId,n.elementId]));
      if(n.type==='page'&&n.chars&&(v?.chars||0)<.75*n.chars)
        result.push({slideId:n.slideId,detail:'有效字符减少超过 25%，请复核是否拆页、删减证据或限定条件。'});
      if(v?.fontSizePt<n.fontSizePt&&v.fontSizePt<min)
        result.push({slideId:n.slideId,elementId:n.elementId,detail:'字号从 '+n.fontSizePt+' 压至 '+v.fontSizePt+' pt，请复核。'});
    }
    return result;
  }
  function check(doc,frames,base,profile,prior,snapshot,projected=false){
    const {minFontSizePt:min,minDpi,maxChars,internalCodes}=profile;
    const diagnostics=base.filter(d=>d.code!=='LOW_DPI').map(d=>({...d,severity:level(d.code)}));
    const svgMetrics=/** @type {any[]} */([]);
    const push=(i,code,detail,el=/** @type {any} */(null),extra={})=>{
      const s=doc.slides[i],cardId=el?.closest('.card')?.dataset.card;
      diagnostics.push({slideIndex:i+1,slideId:s.id,slideTitle:slideTitle(s),elementId:el?.dataset.node,cardId,
        cardIndex:aiCards(s).findIndex(c=>c.id===cardId)+1,code,severity:level(code),detail,...extra});
    };
    let last='',streak=0;
    for(const [i,page] of frames.entries()){
      const s=doc.slides[i],layout=s.sourceTemplate||s.layout;
      const pattern=JSON.stringify([layout,aiCards(s).map(c=>Object.values(c.rect).map(Math.round))]);
      streak=pattern===last?streak+1:1;last=pattern;
      if(streak>=3)push(i,'REPEATED_LAYOUT','连续三页构图相同，可在叙事转折处换版。');
      let chars=0,occupied=0;
      for(const field of page.querySelectorAll('.field:not(.blank)')){
        if(!field.offsetWidth||field.hidden)continue;
        const n=byCard(field),body=['body','caption'].includes(n?.kind)||n?.type==='free-text';
        const text=[...field.querySelectorAll('.run')].map(r=>r.textContent).join('');
        chars+=text.length;
        const pt=parseFloat(getComputedStyle(field).fontSize)*.75;
        occupied+=text.length*pt*pt;
        if(body&&pt<min-.01)push(i,'BODY_FONT_SMALL','正文 '+pt.toFixed(1)+' pt 低于 '+min+' pt。',field,{actualFontSizePt:pt});
        if(prose(text,internalCodes))push(i,'ACADEMIC_FORMAT','复核正文分号或内部代号，保留公式、单位及标准算法名称。',field);
      }
      for(const grid of page.querySelectorAll('.dataTable')){
        occupied+=grid.firstElementChild.offsetHeight*grid.clientWidth*.75**2;
        if(grid.firstElementChild.offsetHeight>grid.clientHeight+1)push(i,'TABLE_OVERFLOW','表格超出分配高度。',grid);
      }
      for(const el of page.querySelectorAll('.slot')){
        const n=byCard(el),a=doc.assets[n.imageAssetId];
        if(!a||!n.rect?.w||!n.rect.h)continue;
        const crop=cropBox(a,n.imageCrop),k=SvgMetrics.scale(crop,n.rect,n.imageTransform?.zoom);
        occupied+=Math.min(n.rect.w,crop.width*k)*Math.min(n.rect.h,crop.height*k);
        const metrics=SvgMetrics.measure(a,n,n.rect,min);
        if(metrics){
          svgMetrics.push({slideId:s.id,elementId:n.id,...metrics});
          if(metrics.clipped)push(i,'SVG_TEXT_CLIPPED','图中文字被裁切，检查视窗与裁边。',el);
          if(metrics.hasSmallTextWarning)push(i,'SVG_FONT_SMALL','图中文字低至 '+Number(metrics.minEffectiveFontSizePt).toFixed(1)+' pt，建议放大图幅。',el,metrics);
          const raw=new TextDecoder().decode(Uint8Array.fromBase64(storage.source(a).split(',')[1]));
          if(new Set(raw.match(/#[\da-f]{6}\b/gi)).size>8||/drop-shadow\(/i.test(raw))push(i,'SVG_DECORATION','复核色相数量与阴影，保留有定量意义的色阶。',el);
        }else if(72/k<minDpi)push(i,'LOW_DPI','有效分辨率约 '+Math.round(72/k)+' DPI。',el);
      }
      if(chars>maxChars)push(i,'DENSE_PAGE','本页有 '+chars+' 个字符，建议按论点拆页。');
      if(occupied<960*540*.045&&!['cover-minimal','thank-you-minimal','section-divider'].includes(layout))
        push(i,'EXCESS_WHITESPACE','内容占比偏低，检查图幅或是否刻意留白。');
    }
    for(const issue of regression(prior,snapshot,min)){
      const i=doc.slides.findIndex(s=>s.id===issue.slideId);
      if(i<0&&projected)continue;
      push(Math.max(i,0),'ANTI_CHEAT_WARNING',issue.detail,null,issue);
    }
    const list=profile.name==='minimal'?diagnostics.filter(d=>d.severity==='error'||d.code==='ANTI_CHEAT_WARNING'):diagnostics;
    return {ok:!list.some(d=>d.severity==='error'),profile:profile.name,antiCheat:profile.antiCheat,diagnostics:list,svgMetrics};
  }
  return {check,regression,level,prose};
})();
