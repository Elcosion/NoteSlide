'use strict';
// Measurements and crops are in 960 × 540 pt page space, independent of editor zoom.
const AIVision=(()=>{
  const round=n=>Math.round(n*100)/100;
  function summary(s,i){
    return {index:i+1,slideId:s.id,title:DataBinding.expand(slideTitle(s),project.dataBindings),
      layout:s.sourceTemplate||s.layout,isBackup:!!s.isBackup,cardCount:Object.keys(s.cards).length,hasNotes:!!s.notes};
  }
  function outline(){
    const {palette,surface,hideAllAccents}=project.theme;
    const slides=project.slides.map((s,i)=>{
      // Stable across processes; do not leak full page contents in a directory listing.
      const text=JSON.stringify(s);
      let hash=2166136261;
      for(let j=0;j<text.length;j++)hash=Math.imul(hash^text.charCodeAt(j),16777619);
      return {...summary(s,i),revision:(hash>>>0).toString(16).padStart(8,'0')};
    });
    return {meta:{title:project.meta.title,meetingAndDate:project.meta.meetingAndDate},
      theme:{palette,surface:surface?.presetId||'apple-light',hideAllAccents:!!hideAllAccents},slideCount:slides.length,slides};
  }
  function items(s){
    const result=/** @type {any[]} */([]),counts={};
    function add(n,parent=/** @type {any} */(null)){
      if(!n.rect||n.detachedId)return;
      const group={card:'C',image:'I',text:'T',table:'B'}[n.type]||'F';
      counts[group]=(counts[group]||0)+1;
      const target=n.table||n,el=nodeEl(target);
      const r=parent?Placement.absolute(parent,n):{...n.rect};
      const owner=parent||(n.placement?.mode==='anchored'&&s.cards[n.placement.parentCardId]);
      const locked=[s,owner,n,target].some(a=>a?.locked||Object.values(a?.aiLock||{}).some(Boolean));
      result.push({n,target,el,rect:r,locked,label:'['+group+counts[group]+']',elementId:n.id,type:n.type,cardId:owner?.id||(n.type==='card'?n.id:null)});
    }
    for(const c of s.elements){
      add(c);
      for(const b of c.blocks||[])add(b,c);
    }
    for(const n of s.freeElements||[])if(n.placement?.mode!=='anchored'||s.cards[n.placement.parentCardId])add(n);
    return result;
  }
  function imageData(item){
    const {n,rect}=item,a=project.assets[n.imageAssetId];
    if(!a||rect.w<=0||rect.h<=0)return {effectiveDpi:null};
    const crop=cropBox(a,n.imageCrop),t=n.imageTransform||original();
    const effectiveDpi=a.mimeType==='image/svg+xml'?null:FigureAnalysis.dpi(crop,rect,t.zoom)?.value??null;
    if(!PlotBox.valid(n.plotBox))return {effectiveDpi};
    const k=Math.min(rect.w/crop.width,rect.h/crop.height)*t.zoom;
    const x=rect.x+rect.w*(.5+(t.zoom===1?0:t.offsetX||0)/100)-crop.width*k/2;
    const y=rect.y+rect.h*(.5+(t.zoom===1?0:t.offsetY||0)/100)-crop.height*k/2;
    const p=n.plotBox;
    return {effectiveDpi,plotRect:{x:x+(p.x*a.width-crop.left)*k,y:y+(p.y*a.height-crop.top)*k,w:p.w*a.width*k,h:p.h*a.height*k}};
  }
  const exceeds=el=>!!el&&(el.matches('.overflow,.outside')||!!el.querySelector('.overflow,.outside')||
    el.classList.contains('dataTable')&&el.firstElementChild.offsetHeight>el.clientHeight+1);
  function measure(item){
    const {el,rect,target}=item;
    if(!el)throw Error('ELEMENT_HIDDEN: 对象未显示');
    const text=el.classList.contains('field'),field=text?el:target.type==='table'?el.querySelector('.cell'):null;
    const style=field?getComputedStyle(field):null;
    const actual=style?round(parseFloat(style.fontSize)*.75):null;
    const base=target.doc?.fontSizePt??target.fontSizePt??target.defaultFontSizePt??field?.binding?.size??actual;
    const pad=text&&style?(parseFloat(style.paddingTop)+parseFloat(style.paddingBottom))*.75:0;
    const available=Math.max(0,rect.h-pad);
    let height=rect.h,lines=0;
    if(text&&style){
      height=0;
      if(!el.classList.contains('blank')){
        const paragraphs=[...el.querySelectorAll(':scope>.para')];
        if(paragraphs.length){
          height=(paragraphs.at(-1).offsetTop+paragraphs.at(-1).offsetHeight-paragraphs[0].offsetTop)*.75;
          for(const para of paragraphs){
            // Count the line fragments of each outer run. Formula glyphs, scripts
            // and nested KaTeX boxes do not form extra lines of text.
            const fragments=[...para.children].flatMap(run=>[...run.getClientRects()]).filter(r=>r.width>0&&r.height>0);
            if(!fragments.length){lines++;continue}
            let bottom=-Infinity;
            for(const r of fragments.sort((a,b)=>a.top-b.top)){
              if(r.top>=bottom)lines++;
              bottom=Math.max(bottom,r.bottom);
            }
          }
        }
      }
    }else if(target.type==='table'){
      height=el.firstElementChild.offsetHeight*.75;lines=target.rows.length;
    }else if(target.type==='card')height=Math.max(0,...target.blocks.map(b=>b.rect.y+b.rect.h));
    return {fontSize:base,actualFontSize:actual,availableHeight:round(available),contentHeight:round(height),
      remainingHeight:round(available-height),overflow:exceeds(el),autoShrink:actual!=null&&base>actual+.05,
      lineCount:lines,...imageData(item),...SvgMetrics.measure(project.assets[target.imageAssetId],target,rect)};
  }
  function describe(item){
    const {n,elementId,type,cardId,label,rect,locked}=item;
    return {elementId,type,cardId,label,rect,locked,manualOverrides:n.manualOverrides||{},overflow:exceeds(item.el),...imageData(item)};
  }
  function annotate(ctx,list,p){
    ctx.lineWidth=1.5;
    if(p.showMargins!==false){
      ctx.strokeStyle='#f59e0b';ctx.setLineDash([5,4]);ctx.strokeRect(36,24,888,474);ctx.setLineDash([]);
    }
    const colors={C:'#6d28d9',I:'#0369a1',B:'#9d174d',T:'#047857',F:'#9a3412'};
    const labels=[];
    for(const item of list){
      const {rect:r,label,overflow,plotRect}=item;
      const color=overflow&&p.showOverflow!==false?'#dc2626':colors[label[1]];
      ctx.strokeStyle=color;ctx.strokeRect(r.x,r.y,r.w,r.h);
      if(plotRect&&p.showPlotBox!==false){
        ctx.strokeStyle='#ff007a';ctx.setLineDash([3,2]);ctx.strokeRect(plotRect.x,plotRect.y,plotRect.w,plotRect.h);ctx.setLineDash([]);
      }
      const lock=item.locked&&p.showLocks!==false;
      ctx.font='bold 11px monospace';
      const w=Math.ceil(ctx.measureText(label).width)+(lock?21:9);
      const x=clamp(r.x,0,960-w);
      let y=clamp(r.y-15,0,525);
      while(y<508&&labels.some(a=>Math.abs(a.y-y)<15&&x<a.x+a.w&&x+w>a.x))y+=15;
      labels.push({x,y,w});
      ctx.fillStyle=color;ctx.fillRect(x,y,w,15);ctx.fillStyle='#fff';ctx.fillText(label,x+4,y+11.5);
      if(lock){
        ctx.fillRect(x+w-11,y+7,8,6);ctx.beginPath();ctx.arc(x+w-7,y+7,3,Math.PI,2*Math.PI);ctx.strokeStyle='white';ctx.stroke();
      }
    }
  }
  let style;
  async function picture(i,all,chosen,debug,p){
    const scale=p.scale??(debug?2:3);
    if(![1,2,3,4].includes(scale))throw Error('scale 可选 1 至 4');
    const region=debug?{x:0,y:0,w:1,h:1}:p.region;
    if(region&&!PlotBox.valid(region))throw Error('region 需要 0–1 范围内的 x、y、w、h');
    const r=region?{x:960*region.x,y:540*region.y,w:960*region.w,h:540*region.h}:chosen?.rect;
    if(!r||r.w<=0||r.h<=0)throw Error('请指定可见元素 ID 或归一化矩形区域');
    const left=Math.max(0,r.x),top=Math.max(0,r.y),right=Math.min(960,r.x+r.w),bottom=Math.min(540,r.y+r.h);
    if(right<=left||bottom<=top)throw Error('区域不在画布内');
    const list=all.filter(({el,rect:b})=>el&&!el.hidden&&b.w>0&&b.h>0&&b.x<right&&b.x+b.w>left&&b.y<bottom&&b.y+b.h>top).map(describe);
    const original=pages[i],sheet=cleanSheet(i),doc=project;
    style??=globalThis.cliStyleSheet||(host.desktop?await host.sheetCSS():[...document.querySelectorAll('style')].map(el=>el.textContent).join('\n'));
    // A diagnostic image must still work when the normal exporter blocks overflow.
    const blob=await rasterSlide(i,scale,null,{sheet,original,project:doc,host,nodeEl,css:style,review:true});
    const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
    try{
      canvas.width=Math.max(1,Math.round((right-left)*scale));canvas.height=Math.max(1,Math.round((bottom-top)*scale));
      const ctx=requireValue(canvas.getContext('2d'));
      ctx.drawImage(bitmap,-left*scale,-top*scale);
      if(debug){ctx.scale(scale,scale);annotate(ctx,list,p)}
      return {slideId:doc.slides[i].id,elements:list,region:{x:left/960,y:top/540,w:(right-left)/960,h:(bottom-top)/540},
        width:canvas.width,height:canvas.height,png:canvas.toDataURL('image/png').split(',')[1]};
    }finally{bitmap.close();canvas.width=canvas.height=0}
  }
  async function query(method,p=/** @type {any} */({})){
    if(method==='get_outline')return outline();
    const id=p.elementId||p.cardId;
    const idx=p.slideId?project.slides.findIndex(s=>s.id===p.slideId):p.slide!=null||p.slideIndex!=null?(p.slide??p.slideIndex)-1:
      id&&!/^\[[CTIBF]\d+\]$/.test(id)?project.slides.findIndex(s=>items(s).some(a=>a.elementId===id||a.target.id===id)):current;
    const s=project.slides[idx],page=pages[idx];
    if(!s||!page||!Number.isInteger(idx))throw Error('SLIDE_NOT_FOUND: 未找到页面');
    materialize(page);await document.fonts.ready;
    if(project.slides[idx]!==s||pages[idx]!==page)throw Error('CONFLICT_REVISION: 当前文稿已更改');
    AutoFit.flush(page);check(page);
    const all=items(s),chosen=all.find(a=>a.elementId===id||a.target.id===id||a.label===id);
    if(id&&!chosen)throw Error('ELEMENT_NOT_FOUND: 未找到元素');
    if(method==='get_slide'){
      const cards=s.elements.filter(n=>n.type==='card').map(c=>({...c,elementId:c.id,cardId:c.id,
        blocks:c.blocks.map(n=>({...n,elementId:n.id,text:plain(n.doc)}))}));
      const fields=s.elements.filter(n=>n.type==='text').map(n=>({...n,elementId:n.id,text:plain(n.doc)}));
      return {...summary(s,idx),notes:s.notes||'',citation:s.citation,aiLock:s.aiLock,fields,cards,bento:s.bento,
        density:s.density??project.theme.density,hideAccents:!!(s.hideAccents||project.theme.hideAllAccents),
        revealEnabled:s.revealEnabled??project.defaultRevealEnabled??false,
        freeElements:(s.freeElements||[]).map(n=>({...n,elementId:n.id})),elements:all.map(describe)};
    }
    if(method==='render_debug_overlay'||method==='render_region')return picture(idx,all,chosen,method==='render_debug_overlay',p);
    if(!chosen)throw Error('请指定 elementId');
    const info=describe(chosen),measurement=measure(chosen);
    if(method==='measure_element')return {slideId:s.id,...info,...measurement};
    if(method==='get_element')return {slideId:s.id,...info,element:chosen.n,measurement};
    throw Error('未知读取方式');
  }
  return {query};
})();
