'use strict';
// Build template geometry directly from the original layout equations.
// No temporary DOM, font measurement, or pixel-to-point conversion.
const expandSlide=(()=>{
  const rect=([x,y,w,h])=>({x,y,w,h});
  function add(parent,node){
    const list=parent.elements||parent.blocks;
    if(parent.elements) node.zIndex=list.length;
    list.push(node);
    return node;
  }
  const textRoles={eyebrow:'cover-eyebrow',authors:'cover-authors',affiliation:'cover-affiliation',subtitle:'page-subtitle',thanks:'ack'};
  function field(parent,model,key,label,box,size,color=ink,bold=false,align='left',cls=''){
    const node=add(parent,{id:uid(),type:'text',rect:rect(box),doc:model[key]||rich(),
      defaultFontSizePt:size,verticalAlign:cls==='top'?'top':'middle',label,color,bold,align,cls});
    if(parent.elements) node.role=key==='title'?(coverPage(parent)?'cover-title':'page-title'):textRoles[key];
    else node.kind=key==='stepLabel'?'step':key;
    return node;
  }
  function paper(page,card,box,line,footer=false){
    const node=add(page,{id:card.id,type:'card',rect:rect(box),cls:footer?'conclusion':'',
      style:{fill:'#FFFFFF',borderColor:'#EBEBED',borderWidthPt:.5,radiusPt:footer?13:17,shadow:true},
      accent:{visible:true,orientation:line[2]>line[3]?'h':'v',slot:card.slot,rect:rect(line)},
      blocks:[]});
    if(card.customColor) node.accent.customColor=card.customColor;
    if(footer) node.role='footer-note';
    return node;
  }
  function slot(parent,c,box){
    const image=add(parent,{id:uid(),type:'image',rect:rect(box),radiusPt:5});
    for(const k of ['imageAssetId','imageCrop','imageTransform']) if(c[k]!=null) image[k]=c[k];
    return image;
  }
  function grid(s,ratios){
    const list=visibleCards(s), n=list.length, three=s.layout==='three-column-cards';
    const gap=three?14.5:15, span=881-gap*(n-1);
    const y=s.header.showSubtitle?123:98;
    const steps=three&&n===4;
    const h=(s.footerNote.visible?(steps?424:414):three?492:488)-y;
    const weights=s.layoutConfig?.columnWeights || Array(n).fill(1);
    const unit=span/weights.reduce((a,b)=>a+b,0);
    let x=39.5;
    return list.map((c,i)=>{
      const w=weights[i]*unit, total=h-(steps?94:three?116:73);
      const ratio=ratios.get(c.id) ?? s.layoutConfig?.mediaRatio;
      const media=ratio==null?total-(steps?86:three?84:32):total*ratio;
      const geo={c,i,x,y,w,h,gap,total,media,three,steps};
      x+=w+gap;
      return geo;
    });
  }

  function drawCard(page,g){
    const {c,x,y,w,h,three,total,media}=g;
    const el=paper(page,c,[x,y,w,h],g.steps?[17,24,27,4.5]:three?[20,25,32,4.5]:[21,30,34,4.5]);
    if(g.steps){
      field(el,c,'stepLabel','步骤标签',[53,15,w-69,22],12,labelInk,true);
      field(el,c,'title','便签标题',[17,41,w-30,29],17.5,ink,true);
    }else if(three){
      field(el,c,'stepLabel','步骤标签',[62,16,w-80,22],12.5,labelInk,true);
      field(el,c,'title','便签标题',[20,44,w-40,32],19,ink,true);
    }else field(el,c,'title','图片标题',[66,16,w-83,32],18.5,ink,true);
    const top=g.steps?76:three?90:58, pad=g.steps?12:three?15:14, textPad=g.steps?17:three?20:13;
    slot(el,c,[pad,top,w-2*pad,media]);
    // A v1 card has either a caption or a body. Reuse its original document on both layouts.
    const key=three?(c.body?'body':'caption'):(c.caption?'caption':'body');
    field(el,c,key,three?'说明文字':'图注',[textPad,top+media+(g.steps?12:three?14:3),w-2*textPad,total-media],
      g.steps?15.5:three?15:14.5,bodyInk,false,three?'left':'center',three?'top':'');
  }

  function drawTemplate(page,slide,ratios){
    const cover=slide.coverFields;
    if(coverPage(slide)){
      field(page,cover,'eyebrow','会议与日期',[40,130,880,27],13,labelInk,true,'center','eyebrow');
      field(page,cover,'title','报告标题',[36,167,888,128],56,ink,true,'center','headline');
      field(page,cover,'authors','报告人',[35,319,890,31],16.5,bodyInk,false,'center');
      field(page,cover,'affiliation','单位',[40,355,880,27],14,weak,false,'center');

      return;
    }

    const {header,footerNote:note,layoutConfig:cfg}=slide;
    const three=slide.layout==='three-column-cards';
    const thanks=slide.layout==='summary-split' && cfg.showThanks;
    field(page,header,'title','页标题',[39.5,20,thanks?552:879,51],31,ink,true);
    if(thanks) field(page,header,'thanks','致谢',[606,20,320,51],18,'#68686B',false,'right');
    if(header.showSubtitle) field(page,header,'subtitle','副标题',[40,70,878,30],15.5,'#626266');
    const cells=classic(slide)?grid(slide,ratios):visibleCards(slide);
    if(!classic(slide)) drawSpecial(page,slide,cells);
    else
    cells.forEach(g=>drawCard(page,g));
    if(three && cells.length===4 && note.visible) conclusion(page,note,436,56);
    else if (classic(slide) && note.visible) {
      const el = paper(page,note,three ? [39.5,428,881,64] : [39.5,429,881,59],
                       three ? [165.5,17,3.5,30] : [154.5,14,3.5,31],true);
      field(el,note,'metric','结论标签',three ? [22.5,4,135,55] : [16.5,3,123,53],
            three ? 31 : 17,ink,true,three ? 'left' : 'center');
      field(el,note,'body','结论说明',three ? [185.5,5,678,54] : [175.5,3,685,53],three ? 16 : 15.5,bodyInk);
    }

  }



  function conclusion(page,c,y,h){
    const el=paper(page,c,[39.5,y,881,h],[154.5,14,3.5,h-28],true);
    field(el,c,'metric','结论标签',[16.5,3,123,h-6],17,ink,true,'center');
    field(el,c,'body','结论说明',[175.5,3,685,h-6],15.5,bodyInk);
  }

  // Shared widths, fixed outer edges and gutters. Weight entries refer to
  // columns, while visibleCount tracks cards (two rows may share a column).
  /** @param {number[]|null} [base] */
  function columns(cfg,n,base=null,gap=15){
    if(!n) return [];
    const span=881-gap*(n-1);
    const weights=cfg.columnWeights?.length===n?cfg.columnWeights:(base||Array(n).fill(1));
    const sum=weights.reduce((a,b)=>a+b,0);
    const widths=weights.map(t=>t*span/sum);
    let x=39.5;
    return widths.map(w=>{
      const rect={x,w};
      x+=w+gap;
      return rect;
    });
  }
  function splitRows(cfg,initial,min,max){
    return clamp(cfg.rowHeight??initial,min,max);
  }
  function textKey(c){return c.body?'body':c.caption?'caption':'body'}
  function drawMatrix(page,s,list){
    const metrics=s.layout==='four-metrics', six=s.layout==='six-grid';
    const cfg=s.layoutConfig,n=six?3:2,gap=metrics?14:15;
    const y=s.header.showSubtitle?123:metrics?95:92,total=491-y-gap;
    const first=splitRows(cfg,total/2,metrics?165:113,total-(metrics?165:113));
    const cols=columns(cfg,n);
    list.forEach((c,i)=>{
      const {x,w}=cols[i%n], top=i<n?y:y+first+gap, h=i<n?first:total-first;
      const el=paper(page,c,[x,top,w,h],metrics?[23,24,36,4.5]:[18,21,28,4.5]);
      if(metrics){
        field(el,c,'title','指标名称',[70,11,w-93,29],16,bodyInk,true);
        field(el,c,'metric','指标值',[21,48,w-42,66],43,ink,true);
        field(el,c,textKey(c),'指标说明',[23,117,w-42,h-137],15.5,bodyInk);
      }else{
        field(el,c,'title','图片标题',[56,9,w-74,28],six?15:16,ink,true);
        const caption=cfg.captions?27:0;
        slot(el,c,[14,42,w-28,h-55-caption]);
        if(caption) field(el,c,textKey(c),'图注',[14,h-35,w-28,25],13,bodyInk,false,'center');
      }
    });
  }
  function drawSide(page,s,list){
    const cfg=s.layoutConfig, mirror=cfg.mirror, footer=s.footerNote.visible;
    const y=s.header.showSubtitle?123:98,h=(footer?426:492)-y;
    const cols=columns(cfg,2,mirror?[500,366.5]:[519,347.5],14.5);
    const main=cols[mirror?1:0],aside=cols[mirror?0:1], c=list[0];
    if(c){
      const el=paper(page,c,[main.x,y,main.w,h],mirror?[25,21,32,4.5]:[21.5,30,34,4.5]);
      const w=main.w;
      field(el,c,'title','主图标题',mirror?[68,10,w-92.5,25]:[66.5,16,w-81,32],mirror?14:18.5,ink,true);
      slot(el,c,mirror?[14,41,w-28,h-55]:[24.5,58,w-49,h-80]);
    }
    const notes=list.slice(1),gap=mirror?11:14;
    const height=(h-gap*(notes.length-1))/Math.max(1,notes.length);
    notes.forEach((card,i)=>{
      const {x,w}=aside;
      const detailed=mirror && height>=130;
      const compact=height<105;
      const el=paper(page,card,[x,y+i*(height+gap),w,height],detailed?[21.5,24,32,4.5]:[21,compact?16:28,30,4.5]);
      if(detailed) field(el,card,'stepLabel','区域标签',[63.5,14,w-86,23],12.5,labelInk,true);
      field(el,card,'title','便签标题',detailed?[21.5,41,w-41,29]:[62,compact?4:15,w-81,29],detailed?19:18,ink,true);
      const top=detailed?77:compact?33:50;
      field(el,card,textKey(card),'说明文字',[detailed?21.5:21,top,w-(detailed?41:45.5),height-top-6],detailed?14.5:15.5,bodyInk,false,'left','top');
    });
    if(footer) conclusion(page,s.footerNote,437,55);
  }
  function drawWide(page,s,list){
    const cfg=s.layoutConfig, y=s.header.showSubtitle?123:97;
    const h=splitRows(cfg,401-y,155,491-y-14-58);
    const notes=list.slice(1), c=list[0];
    if(c){
      const el=paper(page,c,[39.5,y,881,h],[20.5,20,32,4.5]);
      const t=cfg.imageTitle?45:10;
      if(cfg.imageTitle) field(el,c,'title','图片标题',[64,8,788,30],18,ink,true);
      slot(el,c,[20,t,841,h-10-t]);
      el.accent.front=true;
    }
    const top=y+h+14, height=491-top;
    const cols=columns(cfg,notes.length);
    notes.forEach((note,i)=>{
      const {x,w}=cols[i];
      const el=paper(page,note,[x,top,w,height],[18,16,4.5,height-32],true);
      el.cls='wideNote';
      field(el,note,textKey(note),'结论说明',[34,7,w-50,height-14],15,bodyInk);
    });
  }
  function drawSpecial(page,s,list){
    const cfg=s.layoutConfig;
    switch(s.layout){
      case 'side-figure-notes':return drawSide(page,s,list);
      case 'wide-figure-two-notes':return drawWide(page,s,list);
      case 'summary-split':{
        const y=s.header.showSubtitle?123:97,h=491-y;
        const cols=columns(cfg,list.length);
        list.forEach((card,i)=>{
          const {x,w}=cols[i];
          const el=paper(page,card,[x,y,w,h],[25,32,36,4.5]);
          el.cls='summary';
          field(el,card,'title','栏目标题',[72,15,w-97,37],21,ink,true);
          field(el,card,textKey(card),'栏目正文',[25,59,w-48,h-71],16.5,bodyInk,false,'left','top');
        });
        return;
      }
      case 'single-figure-conclusion':{
        const y=s.header.showSubtitle?123:95;
        const h=s.footerNote.visible?splitRows(cfg,413-y,180,491-y-15-57):491-y;
        if(list[0]){
          const el=paper(page,list[0],[39.5,y,881,h],[20.5,24,32,4.5]);
          field(el,list[0],'title','图片标题',[63.5,11,788,30],18.5,ink,true);
          slot(el,list[0],[19.5,47,842,h-64]);
        }
        if(s.footerNote.visible) conclusion(page,s.footerNote,y+h+15,491-y-h-15);
        return;
      }
      default:return drawMatrix(page,s,list);
    }
  }
  // V2 retains invisible rows and fields across layout changes. Preserve these
  // as ordinary V3 nodes outside the printed stack, ready to restore later.
  function preserve(page,s){
    const stash={elements:[],sourceTemplate:s.layout};
    const textDocs=new Set(allCards(page).map(n=>n.doc).filter(Boolean));
    function extra(parent,obj,key,label,box,size){
      const d=obj?.[key];
      if(d&&!textDocs.has(d)&&plain(d)) field(parent,obj,key,label,box,size);
    }
    extra(stash,s.header,'subtitle','副标题',[40,70,878,30],15.5);
    extra(stash,s.header,'thanks','致谢',[606,20,320,51],18);
    extra(stash,s.coverFields,'authors','报告人',[35,319,890,31],16.5);
    extra(stash,s.coverFields,'affiliation','单位',[40,355,880,27],14);
    extra(stash,s.coverFields,'eyebrow','会议与日期',[40,130,880,27],13);
    for(const c of allCards(s)){
      const active=page.elements.find(e=>e.id===c.id);
      const hasImage=c.imageAssetId&&!active?.blocks.some(b=>b.type==='image');
      const keys=['stepLabel','title','metric','body','caption'].filter(k=>c[k]&&!textDocs.has(c[k])&&plain(c[k]));
      if(active&&!keys.length&&!hasImage) continue;
      if(!active&&s.footerNote===c&&!keys.length&&!hasImage) continue;
      const card=paper(stash,active?{...c,id:uid()}:c,[39.5,98,280,350],[19,19,32,4.5]);
      let y=30;
      if(hasImage){slot(card,c,[14,y,252,140]);y+=146}
      for(const k of keys){field(card,c,k,'已保留内容',[16,y,248,45],15);y+=51}
      card.rect.h=Math.max(80,y+10);
    }
    if(stash.elements.length) page.stash=stash.elements;
  }
  return function expandSlide(s){
    const page={id:s.id,sourceTemplate:s.layout,elements:[]};
    if(s.notes!=null) page.notes=s.notes;
    if(s.hideFooter!=null) page.hideFooter=s.hideFooter;
    drawTemplate(page,s,new Map(Object.entries(s.layoutConfig?.mediaOverrides||{})));
    preserve(page,s);
    return page;
  };
})();
