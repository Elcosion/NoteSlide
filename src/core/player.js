'use strict';

function collectMaterials(doc,source,title){
  const parts=/** @type {Record<string,Uint8Array>} */({}),outline=[],formulas=[],seen=new Set(),used=new Set([doc.logo?.assetId,doc.identity?.secondaryAssetId]);
  const text=t=>new TextEncoder().encode(t);
  const value=field=>field?.blocks?.map(b=>b.runs.map(r=>r.type==='math'?r.latex:r.text).join('')).join('\n')||'';
  function csv(cell){
    let v=value(cell);
    if(/^\s*[=+@-]/.test(v)&&!/^[-+]?\d*\.?\d+(e[+-]?\d+)?$/i.test(v))v="'"+v;
    return '"'+v.replaceAll('"','""')+'"';
  }
  doc.slides.forEach((s,i)=>{
    const heading=title(s);
    outline.push((i+1)+'. '+heading);
    let tables=0;
    function visit(n){
      if(!n||typeof n!=='object'||seen.has(n))return;
      seen.add(n);
      if(n.imageAssetId)used.add(n.imageAssetId);
      if(n.compareAssetId)used.add(n.compareAssetId);
      if(n.type==='math')formulas.push('% Slide '+(i+1)+'\n'+n.latex);
      if(n.type==='table'){
        parts['table-'+(i+1)+'-'+(++tables)+'.csv']=text('\ufeff'+n.rows.map(row=>row.map(csv).join(',')).join('\r\n'));
      }
      if(n.doc?.blocks&&value(n.doc)&&value(n.doc)!==heading)outline.push('   '+value(n.doc));
      for(const child of Object.values(n))visit(child);
    }
    visit(s);
    outline.push('');
  });
  let i=0;
  for(const id of used){
    const asset=doc.assets[id];if(!asset)continue;
    const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg'}[asset.mimeType];
    if(!ext)throw Error('未知图像类型');
    parts['image-'+String(++i).padStart(3,'0')+'.'+ext]=Uint8Array.fromBase64(source(asset).split(',')[1]);
  }
  parts['outline.txt']=text(outline.join('\r\n'));
  parts['formulas.tex']=text(formulas.join('\n\n')+'\n');
  return parts;
}
function playerDocument(slides,styles,script){
  if(!slides.length)throw Error('无可放映的正文页');
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>NoteSlide · 放映</title><style>'+styles.replace(/<\/style/gi,'<\\/style')+'</style>'+
    '<body><main id="screen">'+slides.join('')+'</main><nav id="controls"><button id="back">‹</button><span id="count"></span>'+
    '<button id="next">›</button><button id="grid">总览 G</button><button id="laser">激光笔</button><button id="spot">聚光 L</button>'+
    '<button id="fullscreen">全屏 F</button></nav><script>'+script.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
}
