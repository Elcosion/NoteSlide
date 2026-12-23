'use strict';
// Use the measured, already typeset slide. CSS pixels, viewport zoom and
// nested card coordinates all cancel against the 960×540 pt sheet.
const PowerPointExport=(()=>{
  const cjk={sans:'Microsoft YaHei',serif:'SimSun',kai:'KaiTi',fangsong:'FangSong',round:'YouYuan'};
  const latin={sans:'Arial',serif:'Times New Roman',mono:'Consolas',calibri:'Calibri',georgia:'Georgia'};
  const rgb=hex=>hex.slice(1).match(/../g).map(n=>parseInt(n,16));
  const toHex=values=>values.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase();
  const mix=(fg,bg,a)=>toHex(rgb(fg).map((v,i)=>v*a+rgb(bg)[i]*(1-a)));
  // Resolve computed sRGB/color-mix via Chromium. Never read arbitrary style
  // text into OOXML attributes.
  function colors(){
    const c=document.createElement('canvas');
    c.width=c.height=1;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    if(!ctx)throw Error('无法读取颜色');
    const cache=new Map();
    return value=>{
      if(!cache.has(value)){
        ctx.clearRect(0,0,1,1);
        ctx.fillStyle=value;ctx.fillRect(0,0,1,1);
        const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
        cache.set(value,{color:toHex([r,g,b]),transparency:Math.round(100*(1-a/255))});
      }
      return cache.get(value);
    };
  }
  function fonts(project,preset){
    const [zh,en]=FontStyles.pair(preset),[fallbackZh,fallbackEn]=FontStyles.config(project);
    return [Object.hasOwn(cjk,zh)?cjk[zh]:cjk[fallbackZh],Object.hasOwn(latin,en)?latin[en]:latin[fallbackEn]];
  }
  function inches(sheet){
    const r=sheet.getBoundingClientRect(),unit=960/72/r.width;
    if(!Number.isFinite(unit)||unit<=0)throw Error('页面尚未完成排版');
    return el=>{
      const a=el.getBoundingClientRect();
      return {x:(a.left-r.left)*unit,y:(a.top-r.top)*unit,w:a.width*unit,h:a.height*unit};
    };
  }
  function place(box,asset,block){
    const crop=cropBox(asset,block.imageCrop);
    const t=block.imageTransform||original();
    const scale=Math.min(box.w/crop.width,box.h/crop.height)*t.zoom;
    const w=crop.width*scale,h=crop.height*scale;
    const x=(box.w-w)/2+(t.zoom===1?0:t.offsetX*box.w/100);
    const y=(box.h-h)/2+(t.zoom===1?0:t.offsetY*box.h/100);
    const l=Math.max(0,x),top=Math.max(0,y);
    const visibleW=Math.min(box.w,x+w)-l,visibleH=Math.min(box.h,y+h)-top;
    return {crop,w,h,scale,dx:x-l,dy:y-top,visible:{x:box.x+l,y:box.y+top,w:visibleW,h:visibleH}};
  }
  async function bitmap(url){
    const img=new Image();
    img.src=url;await img.decode();
    return img;
  }
  const svgURI=svg=>'data:image/svg+xml;base64,'+new TextEncoder().encode(svg).toBase64();
  const xml=el=>new XMLSerializer().serializeToString(el);
  function canvas(w,h){
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));
    const ctx=c.getContext('2d',{willReadFrequently:true});
    if(!ctx)throw Error('无法创建 PPTX 高清画布');
    return ctx;
  }
  function png(ctx){
    const data=ctx.canvas.toDataURL();
    ctx.canvas.width=ctx.canvas.height=0;
    if(!data.startsWith('data:image/png;'))throw Error('图片过大，请降低原图尺寸');
    return data;
  }
  function figureTag(slide,label,r,color='202026'){
    slide.addText(label,{...r,color,fontSize:11,bold:true,margin:0,align:'center',valign:'middle',
      fill:{color:'FFFFFF',transparency:4},fit:'shrink',wrap:false,objectName:'NoteSlide Figure Label'});
  }
  async function picture(slide,el,state){
    const {project,box}=state;
    if(el.querySelector('.linkedDetails')){
      for(const detail of el.querySelectorAll('.linkedDetail')){
        const r=box(detail),svg=detail.querySelector('svg').cloneNode(true);
        const ctx=canvas(r.w*288,r.h*288);
        svg.setAttribute('width',String(ctx.canvas.width));svg.setAttribute('height',String(ctx.canvas.height));
        ctx.drawImage(await bitmap(svgURI(xml(svg))),0,0);
        slide.addImage({...r,data:png(ctx),objectName:'NoteSlide ROI'});
        const tag=detail.querySelector('.detailNumber');
        figureTag(slide,tag.textContent,box(tag),state.color(getComputedStyle(tag).color).color);
      }
      return;
    }
    const r=box(el),second=el.querySelector('img[data-compare]');
    if(second){
      for(const [i,caption] of ['前','后'].entries()){
        const rect={...r,x:r.x+i*r.w*.51,w:r.w*.49};
        await picturePart(slide,el,project,rect,i?second:null);
        figureTag(slide,caption,{x:rect.x+rect.w/2-.15,y:r.y+r.h-.27,w:.3,h:.24});
      }
    }else await picturePart(slide,el,project,r,null);
    const tag=el.querySelector('.figureLabel');
    if(tag)figureTag(slide,tag.textContent,box(tag));
  }
  async function picturePart(slide,el,project,r,second){
    const logo=el.classList.contains('pageLogo');
    const img=second||el.querySelector('img');
    const block=logo?{assetId:img?.dataset.logo,opacity:Number(img?.style.opacity||1)}:el.nodeModel;
    const asset=project.assets[logo?block.assetId:second?.dataset.compare||block.imageAssetId];
    if(!asset||!img)return;
    const {crop,visible,w,h,dx,dy,scale}=place(r,asset,block);
    const overlay=!second&&el.querySelector('.annotationLayer');
    const vector=asset.mimeType==='image/svg+xml';
    if(!(visible.w>0&&visible.h>0))return;
    const opts={...visible,objectName:logo?'NoteSlide Logo':'NoteSlide Image',
      transparency:logo?100*(1-(block.opacity??1)):0};
    if(!logo&&(block.border||block.shadow))slide.addShape('roundRect',{
      ...r,rectRadius:(block.radiusPt??4)/72,fill:{transparency:100,color:'FFFFFF'},
      line:block.border?{color:'D2D2D7',width:.6}:{type:'none'},
      shadow:block.shadow?{type:'outer',blur:6,angle:90,offset:2,color:'000000',opacity:.18}:undefined});
    if(!overlay&&!block.imageCrop&&(!block.imageTransform||block.imageTransform.zoom===1)&&
      /^data:image\/(png|jpeg);base64,/.test(asset.src)){
      slide.addImage({...opts,data:asset.src});
      return;
    }
    const source=vector?await bitmap(frozenGraphic(asset.src)):img;
    if(!vector)await source.decode();
    const zoom=overlay||vector?Math.max(288,1/scale):1/scale;
    const ctx=canvas(visible.w*zoom,visible.h*zoom);
    const ix=ctx.canvas.width/visible.w,iy=ctx.canvas.height/visible.h;
    ctx.drawImage(source,crop.left,crop.top,crop.width,crop.height,dx*ix,dy*iy,w*ix,h*iy);
    if(overlay){
      const svg=overlay.cloneNode(true);
      svg.querySelectorAll('.editOnly').forEach(el=>el.remove());
      svg.removeAttribute('style');
      svg.setAttribute('width',String(Math.ceil(w*ix)));
      svg.setAttribute('height',String(Math.ceil(h*iy)));
      ctx.drawImage(await bitmap(svgURI(xml(svg))),dx*ix,dy*iy,w*ix,h*iy);
    }
    slide.addImage({...opts,data:png(ctx)});
  }

  // Isolate the math atom, embed only its KaTeX font faces, then capture
  // at four device pixels per point. Keep all surrounding text editable.
  async function formula(slide,atom,state){
    const tag=atom.querySelector('.eqNumber');
    if(tag)slide.addText(tag.textContent,{...state.box(tag),...textStyle(tag,state),margin:0,align:'right',fit:'shrink',wrap:false});
    const el=atom.querySelector('.katex')||atom,r=state.box(el),style=getComputedStyle(atom);
    const pad=2,w=r.w*72+pad*2,h=r.h*72+pad*2;
    const wrapper=document.createElement('div');
    wrapper.className='field';
    Object.assign(wrapper.style,{color:style.color,fontSize:style.fontSize,lineHeight:style.lineHeight,
      padding:pad+'pt',textAlign:'center',width:w+'pt',boxSizing:'border-box',whiteSpace:'nowrap'});
    const rules=document.createElement('style');
    rules.textContent=state.mathCSS;
    const content=el.cloneNode(true);
    wrapper.append(rules,content);
    const ctx=canvas(w*4,h*4);
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+ctx.canvas.width+'" height="'+ctx.canvas.height+
      '" viewBox="0 0 '+w*4/3+' '+h*4/3+'"><foreignObject width="100%" height="100%">'+xml(wrapper)+'</foreignObject></svg>';
    const img=await bitmap(svgURI(svg));
    // The first foreignObject pass can be blank while Chromium loads WOFF2.
    for(let i=0;i<3;i++){
      ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
      ctx.drawImage(img,0,0);
      if(i<2)await new Promise(ok=>setTimeout(ok,20));
    }
    slide.addImage({x:r.x-pad/72,y:r.y-pad/72,w:w/72,h:h/72,data:png(ctx),
      objectName:'NoteSlide Formula',altText:atom.dataset.latex});
  }
  function textStyle(el,state){
    const s=getComputedStyle(el),size=parseFloat(s.fontSize)*.75;
    const [ea,en]=fonts(state.project,el.closest('[data-font-preset]')?.dataset.fontPreset);
    return {fontSize:size,color:state.color(s.color).color,bold:Number(s.fontWeight)>=600,italic:s.fontStyle==='italic',
      underline:s.textDecorationLine.includes('underline')?{style:'sng'}:false,
      fontFace:/[\u2e80-\u9fff\uff00-\uffef]/u.test(el.textContent)?ea:en,
      subscript:!!el.querySelector('sub'),superscript:!!el.querySelector('sup')};
  }
  // Independent runs may share a visual line. Preserve author paragraphs and
  // insert explicit breaks only where Chromium actually wrapped the content.
  function fragments(el){
    const node=(el.querySelector('sup,sub')||el).firstChild;
    if(!node||node.nodeType!==3)return [];
    const range=document.createRange(),parts=/** @type {any[]} */([]);
    for(let start=0;start<node.length;){
      let lo=start+1,hi=node.length;
      range.setStart(node,start);
      while(lo<hi){
        const end=Math.ceil((lo+hi)/2);
        range.setEnd(node,end);
        if(range.getClientRects().length>1)hi=end-1;else lo=end;
      }
      if(lo<node.length&&/[\uDC00-\uDFFF]/.test(node.data[lo]))lo++;
      range.setEnd(node,lo);
      parts.push({text:node.data.slice(start,lo),rect:range.getBoundingClientRect()});
      start=lo;
    }
    return parts;
  }
  function fitRuns(text,width,pad,measure){
    let line=0,widest=0;
    for(const {text:value,options:o} of text){
      measure.font=(o.italic?'italic ':'')+(o.bold?'bold ':'')+o.fontSize+'pt "'+o.fontFace+'"';
      line+=measure.measureText(value).width*.75+(o.bullet?.indent||0);
      widest=Math.max(widest,line);
      if(o.breakLine)line=0;
    }
    const {inset,ratio}=pptxLineBudget(width,widest,pad);
    if(ratio<1)for(const run of text)run.options.fontSize=Math.floor(run.options.fontSize*ratio*100)/100;
    return inset;
  }
  function runs(field,state){
    const text=/** @type {Array<{text:string,options:ReturnType<typeof textStyle>&{breakLine?:boolean,bullet?:{type:string,indent:number}}}>} */([]);
    if(field.dataset.figurePrefix)text.push({text:field.dataset.figurePrefix+' ',options:{...textStyle(field,state),bold:true}});
    for(const p of field.querySelectorAll(':scope > .para')){
      const start=text.length;
      let previous;
      for(const el of p.children){
        const options=textStyle(el,state);
        if(el.classList.contains('math')){
          // Table math overlays an equivalent gap in a native cell.
          const width=state.box(el).w*72;
          text.push({text:'\u2002'.repeat(Math.max(1,Math.round(2*width/options.fontSize))),options});
        }else if(el.textContent){
          for(const part of fragments(el)){
            if(previous&&part.rect.top>=previous.bottom-.01)text[text.length-1].options.breakLine=true;
            text.push({text:part.text,options:{...options}});
            previous=part.rect;
          }
        }
      }
      if(text.length===start)text.push({text:' ',options:textStyle(p,state)});
      if(p.dataset.list==='bullet'||p.dataset.list==='number'){
        text[start].options.bullet={type:p.dataset.list==='number'?'number':'bullet',indent:parseFloat(getComputedStyle(p).fontSize)*.75*1.4};
      }
      if(p.nextElementSibling)text[text.length-1].options.breakLine=true;
    }
    return text.length?text:[{text:field.textContent,options:textStyle(field,state)}];
  }
  function textBox(slide,field,state){
    const r=state.box(field),s=getComputedStyle(field),t=textStyle(field,state);
    if(!(r.w>0&&r.h>0)||field.classList.contains('blank'))return;
    const align=s.textAlign==='start'?'left':s.textAlign;
    const opts={...t,subscript:false,superscript:false,align,margin:0,paraSpaceAfter:0,paraSpaceBefore:0,
      lang:'zh-CN',valign:'middle',fit:'shrink',objectName:field.classList.contains('meeting')?'NoteSlide Footer':'NoteSlide Text'};
    const first=field.querySelector(':scope > .para'),last=field.querySelector(':scope > .para:last-child');
    if(first&&last){
      const a=state.box(first),b=state.box(last);
      r.x=a.x;r.w=a.w;r.y=a.y;r.h=b.y+b.h-a.y;
    }
    if(!field.querySelector('.math')){
      const content=runs(field,state);
      fitRuns(content,r.w*72,0,state.measure);
      slide.addText(content,{...opts,...r,wrap:false,lineSpacing:parseFloat(s.lineHeight)*.75});
      return;
    }
    // Mixed equations use line fragments at Chromium's measured positions,
    // avoiding reflow into the transparent equation images in PowerPoint.
    if(field.dataset.figurePrefix&&first){
      const start=first.firstElementChild;
      const r=start?state.box(start):state.box(first),w=opts.fontSize*field.dataset.figurePrefix.length*.01;
      slide.addText(field.dataset.figurePrefix,{...opts,...r,x:r.x-w,w,align:'right',bold:true,wrap:false});
    }
    for(const para of field.querySelectorAll(':scope > .para')){
      const bullet=para.dataset.list;
      if(bullet==='number'||bullet==='bullet'){
        const label=bullet==='number'?Array.from(field.children).indexOf(para)+1+'.':'•';
        slide.addText(label,{...opts,...state.box(para),align:'left',valign:'top',wrap:false});
      }
      for(const run of para.querySelectorAll(':scope > .run')){
        const node=run.querySelector('sup,sub')||run;
        const str=node.textContent;
        if(!str||!node.firstChild)continue;
        const range=document.createRange(),format=textStyle(run,state);
        let start=0;
        while(start<str.length){
          let low=start+1,high=str.length;
          while(low<high){
            const middle=Math.ceil((low+high)/2);
            range.setStart(node.firstChild,start);range.setEnd(node.firstChild,middle);
            if(range.getClientRects().length>1)high=middle-1;else low=middle;
          }
          range.setStart(node.firstChild,start);range.setEnd(node.firstChild,low);
          const segment=state.box(range),value=str.slice(start,low);
          if(value.trim()&&segment.w>0)slide.addText(value,{...opts,...format,...segment,align:'left',wrap:false});
          start=low;
        }
      }
    }
  }

  async function table(slide,el,state){
    const grid=el.querySelector('.tableGrid'),n=el.nodeModel.table||el.nodeModel;
    const r=state.box(grid),total=n.colWeights.reduce((a,b)=>a+b,0);
    const base=state.color(getComputedStyle(el.closest('.card,.sheet')).backgroundColor);
    const bg=base.transparency===100?state.color(getComputedStyle(el.closest('.sheet')).backgroundColor).color:base.color;
    const none={type:'none',pt:0};
    const defaultPad=n.compact?3:6;
    const decimal=new Map(),measure=canvas(1,1);
    const rows=n.rows.map(()=>[]);
    for(const cell of grid.querySelectorAll('.cell')){
      const i=Number(cell.dataset.row),j=Number(cell.dataset.col);
      const span=n.merges?.find(m=>m.row===i&&m.col===j);
      const style=textStyle(cell,state),head=i===0&&n.hasHeaderRow;
      const css=getComputedStyle(cell),fill=state.color(css.backgroundColor);
      const border=(width,color)=>parseFloat(width)?{type:'solid',pt:parseFloat(width)*.75,color:state.color(color).color}:none;
      const text=runs(cell,state);
      const pad=fitRuns(text,state.box(cell).w*72,defaultPad,measure)/72;
      const options={...style,bold:head||style.bold,subscript:false,superscript:false,
        align:n.colAligns[j]==='decimal'?'center':n.colAligns[j],valign:'middle',rowspan:span?.rowSpan,colspan:span?.colSpan,
        fill:{color:mix('#'+fill.color,'#'+bg,1-fill.transparency/100)},
        margin:[0,pad,0,pad],border:[border(css.borderTopWidth,css.borderTopColor),none,border(css.borderBottomWidth,css.borderBottomColor),none]};
      rows[i].push({text,options});
      // Native cells have no decimal alignment in PowerPoint. Recompute a
      // left margin in the exported face and keep the number editable.
      const cut=cell.classList.contains('numberAligned')?TableNumbers.split(cell.textContent):null;
      if(cut!==null){
        const font=textStyle(cell.querySelector('.run')||cell,state);
        measure.font=(font.bold?'bold ':'')+font.fontSize+'pt "'+font.fontFace+'"';
        const left=measure.measureText(cell.textContent.slice(0,cut)).width/96;
        const right=measure.measureText(cell.textContent.slice(cut)).width/96;
        if(!decimal.has(j))decimal.set(j,[]);
        decimal.get(j).push({left,right,width:state.box(cell).w-2*pad,options});
      }
    }
    for(const group of decimal.values()){
      TableNumbers.offsets(group)?.forEach((inset,i)=>{
        const opts=group[i].options;
        opts.align='left';opts.margin[3]+=inset;
      });
    }
    slide.addTable(rows,{...r,objectName:'NoteSlide Table',autoPage:false,
      rowH:grid.dataset.heights.split(',').map(v=>Number(v)/72),colW:n.colWeights.map(w=>r.w*w/total),
      margin:0,paraSpaceAfter:0,paraSpaceBefore:0,fontSize:n.fontSizePt||12.5});
    for(const atom of grid.querySelectorAll('.math'))await formula(slide,atom,state);
  }
  function shape(slide,el,state,card=false){
    const r=state.box(el),s=getComputedStyle(el),st=el.nodeModel?.style;
    const t=state.project.theme.surface;
    const radius=Math.min(r.w/2,r.h/2,(parseFloat(s.borderTopLeftRadius)||0)/96);
    const border=s.boxShadow.includes('inset')?s.boxShadow.match(/rgb\([^)]*\)/)?.[0]||t?.cardBorderColor||st?.borderColor:null;
    slide.addShape(radius?'roundRect':'rect',{...r,objectName:card?'NoteSlide Card':'NoteSlide Accent',
      rectRadius:radius,fill:state.color(s.backgroundColor),
      line:card&&border?{color:state.color(border).color,width:t?.cardBorderWidthPt||st?.borderWidthPt||.5}:{type:'none'},
      shadow:card&&(el.nodeModel?.paperLook?.shadow??t?.cardShadow??st?.shadow)?{type:'outer',blur:9,angle:90,offset:2.7,color:'202020',opacity:.095}:undefined});
  }
  async function draw(slide,el,state){
    if(el.matches('.editOnly,[hidden]')||!el.getBoundingClientRect().width)return;
    if(el.matches('.card')){
      if(!el.classList.contains('fullFigure')&&(state.project.theme.surface?.presetId!=='pure-white'||el.nodeModel?.paperLook))shape(slide,el,state,true);
      for(const b of el.children)await draw(slide,b,state);
    }else if(el.matches('.slideProgress')){
      shape(slide,el,state);
      shape(slide,el.firstElementChild,state);
    }else if(el.matches('.orgBadge')){
      shape(slide,el,state);
      slide.addText(el.textContent,{...state.box(el),fontFace:fonts(state.project,null)[0],fontSize:9.5,
        margin:0,color:state.color(getComputedStyle(el).color).color,align:'center',valign:'middle',wrap:false,fit:'shrink'});
    }else if(el.matches('.stripe,.orgBar,.orgDivider'))shape(slide,el,state);
    else if(el.matches('.slot,.pageLogo'))await picture(slide,el,state);
    else if(el.matches('.dataTable'))await table(slide,el,state);
    else if(el.matches('.field')){
      if(el.matches('.freeElement')&&state.color(getComputedStyle(el).backgroundColor).transparency<100)shape(slide,el,state);
      textBox(slide,el,state);
      for(const atom of el.querySelectorAll('.math'))await formula(slide,atom,state);
    }
  }

  // PptxGenJS only exposes two Latin typefaces in its public theme API.
  // Store the portable palette, East Asian fonts and page background in
  // the actual Office theme/master parts for subsequent template extraction.
  async function packageDeck(pptx,project,bg){
    const bytes=new Uint8Array(await pptx.write({outputType:'uint8array'}));
    const files=fflate.unzipSync(bytes,{filter:()=>true});
    function edit(path,replace){
      const xml=new TextDecoder().decode(files[path]);
      files[path]=fflate.strToU8(replace(xml));
    }
    const [ea,en]=fonts(project,null);
    edit('ppt/theme/theme1.xml',xml=>{
      xml=xml.replace(/<a:ea typeface="[^"]*"/g,'<a:ea typeface="'+ea+'"')
        .replace(/<a:latin typeface="[^"]*"/g,'<a:latin typeface="'+en+'"')
        .replace(/<a:font script="Hans" typeface="[^"]*"/g,'<a:font script="Hans" typeface="'+ea+'"');
      project.theme.palette.forEach((value,i)=>{
        if(!/^#[0-9a-f]{6}$/i.test(value))return;
        const tag='a:accent'+(i+1);
        xml=xml.replace(new RegExp('<'+tag+'>[\\s\\S]*?</'+tag+'>'),
          '<'+tag+'><a:srgbClr val="'+value.slice(1).toUpperCase()+'"/></'+tag+'>');
      });
      return xml;
    });
    edit('ppt/slideMasters/slideMaster1.xml',xml=>xml.replace(/<p:bg>[\s\S]*?<\/p:bg>/,'')
      .replace(/<p:cSld[^>]*>/,'$&<p:bg><p:bgPr><a:solidFill><a:srgbClr val="'+bg+
        '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>'));
    // PptxGenJS emits empty bodyPr for table cells, inheriting Office wrap.
    // Cell text already carries explicit visual breaks and measured margins.
    for(const name of Object.keys(files))if(/^ppt\/slides\/slide\d+\.xml$/.test(name))
      edit(name,xml=>xml.replace(/<a:txBody><a:bodyPr\s*\/>/g,'<a:txBody><a:bodyPr wrap="none" lIns="0" rIns="0" tIns="0" bIns="0"/>'));
    return fflate.zipSync(files,{level:0});
  }
  async function write(indices,{project,pages,css}){
    const pptx=new PptxGenJS();
    pptx.defineLayout({name:'NoteSlide',width:960/72,height:540/72});
    pptx.layout='NoteSlide';pptx.author='NoteSlide';pptx.title=project.meta?.title||'NoteSlide';
    const color=colors();
    const mathCSS=css.split('}').filter(rule=>rule.includes('KaTeX')||rule.includes('.katex')).join('}')+'}'+
      '\n.field>.katex{font-size:1.06em}';
    let bg='';
    for(const i of indices){
      const sheet=pages[i],slide=pptx.addSlide(),state={project,color,measure:canvas(1,1),mathCSS,box:inches(sheet)};
      slide.background={color:color(getComputedStyle(sheet).backgroundColor).color};
      bg||=slide.background.color;
      for(const el of sheet.children)await draw(slide,el,state);
      slide.addNotes(project.slides[i].notes||'');
    }
    return packageDeck(pptx,project,bg);
  }
  return {write,place,packageDeck};
})();
async function exportPowerPoint(indices,{project,pages,css}){
  return PowerPointExport.write(indices??pages.map((_,i)=>i),{project,pages,css});
}

