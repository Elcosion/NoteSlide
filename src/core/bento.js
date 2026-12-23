'use strict';
// A split is always local: changing a neighbouring pair preserves their total
// weight. The renderer reads the same nodes through the elements/blocks views.
// compact() strips those aliases from a clone before JSON serialization.
const Bento=(()=>{
  const isSplit=n=>n?.type==='split', sum=a=>a.reduce((x,y)=>x+y,0);
  const flat=n=>!n?[]:isSplit(n)?n.children.flatMap(flat):[n];
  const leaf=c=>({id:uid(),type:'leaf',cardId:c.id});
  const block=b=>({id:uid(),type:'block',block:b});
  const split=(direction,children,weights=children.map(()=>1))=>({id:uid(),type:'split',direction,children,weights});
  const axis=d=>d==='row'?['x','w']:['y','h'];
  const gutter=(n,inside)=>n.gap??(inside?8:n.direction==='row'?14.5:14);
  const fields=s=>s.elements.filter(n=>n.type==='text');
  const subtitle=s=>fields(s).some(n=>n.role==='page-subtitle');
  const pageOf=new WeakMap(),syncChanges=new WeakSet();
  function tookDetach(s){return syncChanges.delete(s)}
  const canSync=canSyncCards;
  function prune(s){
    const groups=new Map();
    for(const c of Object.values(s.cards)){
      pageOf.set(c,s);
      if(!c.syncGroupId)continue;
      const group=groups.get(c.syncGroupId)||[];
      group.push(c);groups.set(c.syncGroupId,group);
    }
    for(const group of groups.values())if(!canSync(group))for(const c of group)delete c.syncGroupId;
  }
  function unsync(s,cards){
    for(const c of cards)delete c.syncGroupId;
    prune(s);
    return true;
  }
  function detached(c){
    if(!c.syncGroupId)return;
    const s=pageOf.get(c);
    delete c.syncGroupId;
    if(s)prune(s);
    if(s)syncChanges.add(s);
  }
  function broadcast(s,c,target){
    if(!c?.syncGroupId)return;
    function copyWeights(from,to){
      if(!isSplit(from))return;
      if(!target||target===from){
        to.weights=from.weights.slice();
        if(from.autoLayout==null)delete to.autoLayout;
        else to.autoLayout=from.autoLayout;
      }
      from.children.forEach((n,i)=>copyWeights(n,to.children[i]));
    }
    for(const other of Object.values(s.cards)){
      if(other===c||other.syncGroupId!==c.syncGroupId)continue;
      copyWeights(c.contentTree,other.contentTree);
      if(c.variant==='banner'&&(!target||target===c.contentTree))other.bannerSplitRatio=c.bannerSplitRatio;
    }
  }
  function sync(s,cards){
    if(!canSync(cards)||cards.some(c=>s.cards[c.id]!==c))return false;
    const id=uid();
    cards.forEach(c=>{c.syncGroupId=id;enableAuto(c)});
    prune(s);broadcast(s,cards[0]);layout(s);
    return true;
  }
  function footer(s){
    const root=s.bento;
    const last=root?.direction==='col'?root.children.at(-1):root;
    const c=last?.type==='leaf'?s.cards[last.cardId]:null;
    return c?.variant==='banner'?c:null;
  }
  function leftRoot(s){
    const n=s.bento;
    if(n?.direction==='row')return n;
    const top=n?.direction==='col'&&n.children[0];
    return top?.direction==='row'?top:null;
  }
  function header(s){
    const title=fields(s).some(n=>n.role==='page-title'),sub=subtitle(s);
    const canLeft=!!leftRoot(s)&&(title||sub);
    return {title,subtitle:sub,footer:!!footer(s),canLeft,placement:canLeft&&s.headerConfig?.placement==='left'?'left':'full'};
  }
  function setHeader(s,key,value){
    if(['cover-minimal','thank-you-minimal','section-divider'].includes(s.sourceTemplate))return false;
    const before=header(s);
    if(before[key]===value)return true;
    if(key==='footer'){
      const current=footer(s);
      if(value){
        const c=s.stashedFooterCard||createSlide('single-figure-conclusion').elements.find(n=>n.variant==='banner');
        if(!insert(s,c))return false;
        if(s.stashedFooterWeight&&s.bento.direction==='col'){
          const w=s.bento.weights,ratio=s.stashedFooterWeight;
          w[w.length-1]=sum(w.slice(0,-1))*ratio/(1-ratio);
        }
        delete s.stashedFooterWeight;delete s.stashedFooterCard;
      }else if(current){
        if(s.stashedFooterCard)(s.stash??=[]).push(s.stashedFooterCard);
        s.stashedFooterCard=current;
        if(s.bento.direction==='col'){
          const w=s.bento.weights;
          s.stashedFooterWeight=w.at(-1)/sum(w);
        }
        delete current.syncGroupId;
        remove(s,current);
      }
      return refresh(s);
    }
    if(key==='placement'){
      if(value==='left'&&!before.canLeft)return false;
      (s.headerConfig??={}).placement=value;
    }else{
      const roles=key==='title'?['page-title','ack']:['page-subtitle'];
      const match=n=>roles.includes(n.role);
      if(value){
        for(const list of [s.hiddenHeader,s.stash]){
          if(!list)continue;
          for(const n of list.slice()){
            if(match(n)&&!s.elements.some(x=>x.role===n.role)){
              s.elements.push(n);list.splice(list.indexOf(n),1);
            }
          }
        }
        if(!s.elements.some(n=>n.role===roles[0])){
          s.elements.push(createSlide('three-column-cards').elements.find(n=>n.role===roles[0]));
        }
      }else{
        (s.hiddenHeader??=[]).push(...s.elements.filter(match));
        s.elements=s.elements.filter(n=>!match(n));
      }
      delete s.templateBounds;
      const config=s.headerConfig??={};
      delete config.heightPt;
      if(!leftRoot(s))config.placement='full';
    }
    enableFonts(s);
    return refresh(s);
  }
  const spacings={
    spacious:{margin:44,gap:18,pad:20},standard:{margin:36,gap:14,pad:15},compact:{margin:20,gap:8,pad:9}
  };
  function density(s,theme){
    const key=theme?.forceDensity?theme.density:s?.density&&s.density!=='inherit'?s.density:theme?.density;
    return Object.hasOwn(spacings,key)?spacings[key]:spacings.standard;
  }
  function fullFigure(c,s){
    return !!s&&c.variant==='standard'&&(s.fullFigure||s.sourceTemplate==='single-figure-conclusion')&&
      Object.values(s.cards).every(other=>other===c||other.variant==='banner')&&
      c.blocks.filter(b=>b.type==='image').length===1&&c.blocks.every(b=>b.type==='image'||isCaption(b)&&!plain(b.doc).trim()&&!editingCaption.has(b));
  }
  /** @param {{density?:string}} [theme] */
  function bounds(s,theme=undefined){
    const bottom=plain(s.citation).trim()?476:492;
    if(s.templateBounds&&!theme?.density&&!s.density&&s.headerConfig?.heightPt==null)
      return bottom===492?s.templateBounds:{...s.templateBounds,h:bottom-s.templateBounds.y};
    const sub=subtitle(s),title=fields(s).some(n=>n.role==='page-title');
    const top=title?(sub?123:95):sub?72:s.headerConfig?24:95;
    const y=clamp(s.headerConfig?.heightPt??top,top===24?24:top-15,205);
    const margin=theme||s.density?density(s,theme).margin:39.5;
    return {x:margin,y,w:960-margin*2,h:bottom-y};
  }
  function placeHeader(s,cfg,width,gaps,r,spacing){
    if(!cfg.title&&!cfg.subtitle)return;
    if(s.headerConfig){
      const title=fields(s).find(n=>n.role==='page-title'),ack=fields(s).find(n=>n.role==='ack');
      const sub=fields(s).find(n=>n.role==='page-subtitle'),left=cfg.placement==='left';
      if(title){
        const extra=ack?(left?width*.35+10:327):0;
        if(spacing){
          title.rect.x=r.x;
          title.rect.w=width-extra;
        }else title.rect.w=left?width-extra:ack?552:879;
        if(ack)Object.assign(ack.rect,{x:spacing||left?r.x+width-extra+10:606,w:spacing||left?extra-10:320});
      }
      if(sub)Object.assign(sub.rect,{x:spacing||left?r.x:40,w:spacing||left?width:878,y:title?70:22});
    }
    const min=cfg.title?(cfg.subtitle?108:80):57;
    const max=Math.max(min,Math.min(205,(plain(s.citation).trim()?476:492)-squeeze(s.bento,'col',false)));
    gaps.push({header:true,direction:'col',x:r.x+width/2,y:r.y-7,start:r.y,min,max});
  }
  function extent(items){
    const x=Math.min(...items.map(n=>n.rect.x)),y=Math.min(...items.map(n=>n.rect.y));
    return {x,y,w:Math.max(...items.map(n=>n.rect.x+n.rect.w))-x,h:Math.max(...items.map(n=>n.rect.y+n.rect.h))-y};
  }
  // Partition by all uninterrupted gutters. Rows first keeps matrix templates
  // easy to extend. Overlapping legacy free objects are grouped by their centres.
  function infer(items,inner,exact){
    if(!items.length)return null;
    if(items.length===1)return inner?block(items[0]):leaf(items[0]);
    for(const d of ['col','row']){
      const [p,k]=axis(d),groups=/** @type {any[][]} */ ([]);
      let end=-Infinity;
      for(const item of items.slice().sort((a,b)=>a.rect[p]-b.rect[p])){
        if(item.rect[p]>=end-.00001)groups.push([]);
        groups[groups.length-1].push(item);
        end=Math.max(end,item.rect[p]+item.rect[k]);
      }
      if(groups.length<2)continue;
      const rects=groups.map(extent);
      const n=split(d,groups.map(g=>infer(g,inner,exact)),rects.map(r=>r[k]));
      if(exact){
        const gap=rects[1][p]-rects[0][p]-rects[0][k];
        n.gap=clamp(gap,0,inner?36:15);
        if(inner){
          const [a,b]=axis(d==='col'?'row':'col'),outer=extent(items);
          n.inset=rects.map(r=>[r[a]-outer[a],outer[b]-r[b]-r[a]+outer[a]]);
        }
      }
      return n;
    }
    const r=extent(items),d=r.w/881>r.h/395?'row':'col',[p,k]=axis(d);
    const order=items.slice().sort((a,b)=>a.rect[p]+a.rect[k]/2-b.rect[p]-b.rect[k]/2);
    const mid=Math.ceil(order.length/2);
    return split(d,[infer(order.slice(0,mid),inner,false),infer(order.slice(mid),inner,false)]);
  }
  function squeeze(n,d,inside){
    if(!isSplit(n))return inside?8:d==='row'?140:52;
    const mins=n.children.map(c=>squeeze(c,d,inside));
    return d===n.direction?sum(mins)+gutter(n,inside)*(mins.length-1):Math.max(...mins);
  }
  function fits(n,r){
    return squeeze(n,'row',false)<=r.w+.00001&&squeeze(n,'col',false)<=r.h+.00001;
  }
  // Redistribute the remainder if a child reaches the minimum size. Legacy
  // overfull documents are readable even when no legal new edit could fit.
  function sizes(weights,mins,span){
    const total=sum(mins),sizes=[];
    if(total>=span)return mins.map(m=>span*m/total);
    let pending=weights.map((_,i)=>i);
    while(pending.length){
      const unit=span/sum(pending.map(i=>weights[i]));
      const fixed=pending.filter(i=>weights[i]*unit<mins[i]);
      if(!fixed.length){
        for(const i of pending)sizes[i]=unit*weights[i];
        break;
      }
      for(const i of fixed){sizes[i]=mins[i];span-=mins[i]}
      pending=pending.filter(i=>sizes[i]==null);
    }
    return sizes;
  }
  /** @param {{gap:number}} [spacing] */
  function place(n,r,card,gaps,emit,left,spacing=undefined){
    if(!n)return;
    if(!isSplit(n))return emit(n,r);
    const d=n.direction,[p,k]=axis(d),[a,b]=axis(d==='row'?'col':'row');
    // A collapsed header remains editable and keeps its authored split weights.
    const visible=n.children.map(({block:b})=>!card||!flowed.has(card)||!collapsedHeader(b));
    const slots=visible.filter(Boolean).length;
    const gap=Math.min(spacing?.gap??gutter(n,!!card),r[k]/(Math.max(1,slots)*1.5));
    const span=r[k]-gap*(slots-1),mins=n.children.map(c=>squeeze(c,d,!!card));
    const keep=(_,i)=>visible[i];
    const allocated=slots?sizes(n.weights.filter(keep),mins.filter(keep),span):[];
    let cursor=0;
    const widths=visible.map(on=>on?allocated[cursor++]:0);
    let pos=r[p];
    n.children.forEach((child,i)=>{
      const rect={...r,[p]:pos,[k]:widths[i]};
      const pad=n.inset?.[i];
      if(pad&&sum(pad)<r[b]-2){rect[a]+=pad[0];rect[b]-=sum(pad)}
      if(left?.root===n){
        if(!i)left.width=rect.w;
        else{rect.h+=rect.y-24;rect.y=24}
      }
      place(child,rect,card,gaps,emit,left,spacing);
      if(!visible[i])return;
      pos+=widths[i]+gap;
      if(!visible[i+1])return;
      const pair=widths[i]+widths[i+1];
      const handle={x:r.x+r.w/2,y:r.y+r.h/2,[p]:pos-gap/2,direction:d,inner:!!card,cardId:card?.id,
        ratio:widths[i]/pair,pair,mins,widths,i,node:n};
      if(card){
        handle.x+=card.rect.x;handle.y+=card.rect.y;
        if(n===card.contentTree&&card.variant==='banner'&&d==='row'&&!i){
          const start=pos-gap,posX=start+clamp(card.lineOffset??gap/2,0,gap);
          handle.x=card.rect.x+posX+card.accent.rect.w/2;
          handle.y=card.rect.y+card.rect.h/2;
          handle.height=card.rect.h;
          handle.reset=widths[i]+card.rect.w*.175-posX;
          card.accent.rect.x=posX;
          card.bannerSplitRatio=posX/card.rect.w;
          handle.banner=true;
        }
      }
      gaps.push(handle);
    });
  }
  function resize(s,g,delta,defer=false,independent=false){
    if(g.header){
      const config=s.headerConfig??={};
      if(delta==null)delete config.heightPt;
      else config.heightPt=clamp(g.start+delta,g.min,g.max);
      if(!defer)layout(s);
      return bounds(s).y;
    }
    const {i,node:n,pair,widths,mins}=g;
    if(pair<=mins[i]+mins[i+1]&&delta!=null)return g.ratio;
    const w=pair<=mins[i]+mins[i+1]?widths[i]:clamp(delta==null?(g.banner?g.reset:pair*.5):widths[i]+delta,mins[i],pair-mins[i+1]);
    n.weights=widths.slice();n.weights[i]=w;n.weights[i+1]=pair-w;
    if(g.inner){
      const card=s.cards[g.cardId];
      if(g.banner)card.bannerSplitRatio=(g.x-card.rect.x-card.accent.rect.w/2+w-widths[i])/card.rect.w;
      n.autoLayout=delta==null;
      if(!independent||delta==null)broadcast(s,card,n);
    }
    if(!defer)layout(s);
    return w/pair;
  }
  function textOnly(b){
    delete b.autoHeight;delete b.locked;
    if(b.type!=='math')return b;
    const {id,rect,latex,displayMode,fontSizePt,colorMode}=b;
    const run={type:'math',latex,displayMode:displayMode!==false};
    if(colorMode==='accent')run.color='accent';
    return {type:'text',id,rect,doc:{blocks:[{runs:[run]}]},defaultFontSizePt:fontSizePt||18,
      kind:'body',label:'公式',color:ink,align:'center',verticalAlign:'middle'};
  }
  function wrap(n){
    const b=textOnly(n),rect=b.rect,isText=b.type==='text';
    // Standalone V3 text often fills the original box (e.g. a 31 pt
    // headline). Hide the optional stripe so there is space for one line.
    b.rect={x:14,y:isText?5:30,w:Math.max(18,rect.w-28),h:Math.max(18,rect.h-(isText?10:44))};
    return {type:'card',id:uid(),rect:{...rect,w:Math.max(rect.w,56),h:Math.max(rect.h,isText?28:62)},zIndex:n.zIndex,
      style:{fill:'#FFFFFF',borderColor:'#EBEBED',borderWidthPt:.5,radiusPt:17,shadow:true},
      blocks:[b],accent:{visible:!isText,orientation:'h',slot:n.accentSlot??0,rect:{x:16,y:14,w:28,h:4}}};
  }
  function headers(c){return [c.step,c.title].filter(Boolean)}
  function views(c){
    const content=flat(c.contentTree).map(n=>n.block);
    c.blocks=[...headers(c),...content];
    if(c.variant==='banner'){
      [c.bannerLeft,c.bannerRight]=content;
    }else if(c.title||c.step){
      c.headerRow={showStepLabel:!!c.step,stepLabel:c.step?.doc,title:c.title?.doc,titlePlacement:c.step?'below':'inline'};
    }else delete c.headerRow;
  }
  function enableFont(b){
    if(b?.type==='text')b.doc.autoFontSize??=b.doc.fontSizePt==null;
  }
  function enableFonts(s){
    for(const b of fields(s))enableFont(b);
    for(const c of Object.values(s.cards))for(const b of c.blocks)enableFont(b);
  }
  function enableAuto(c){
    walk(c?.contentTree,n=>{if(isSplit(n))n.autoLayout??=true});
    for(const b of c?.blocks||[])enableFont(b);
  }
  // Preserve the original content subtree as one slot. Its own insets,
  // gaps and manual weights must survive even when its first row differs
  // from the title gutter (notably legacy 4-column cards, 6 vs 12 pt).
  function moveTitle(c,force=false){
    if(!c.title||c.variant!=='standard')return;
    if(!force&&(c.headerRow?.titlePlacement??(c.step?'below':'inline'))!=='below')return;
    const title=c.title,[x,y,right,h]=title.insets;
    title.role='title';
    delete title.insets;
    delete c.title;
    const tree=c.contentTree,first=block(title);
    const [l,t,r,b]=c.padding;
    if(!tree){
      c.contentTree=first;
      c.padding=[x,y,right,Math.max(0,c.rect.h-y-h)];
      return;
    }
    const top=Math.max(y+h,t),left=Math.min(l,x),end=Math.min(r,right);
    c.contentTree={...split('col',[first,tree],[h,Math.max(1,c.rect.h-top-b)]),
      gap:Math.max(0,top-y-h),inset:[[x-left,right-end],[l-left,r-end]]};
    c.padding=[left,y,end,b];
  }
  function prepare(c,legacy=false){
    delete c.locked;delete c.resizeMode;
    const {w,h}=c.rect;
    c.accent??={visible:false,orientation:'h',slot:0,rect:{x:18,y:18,w:32,h:4}};
    const banner=c.accent.orientation==='v';
    c.variant=banner?'banner':'standard';
    c.radiusPt=c.style.radiusPt;
    c.blocks=c.blocks.map(textOnly);
    delete c.step;delete c.title;delete c.headerRow;delete c.bannerLeft;delete c.bannerRight;
    if(!banner){
      c.step=c.blocks.find(b=>b.kind==='step');
      c.title=c.blocks.find(b=>b.kind==='title');
    }
    const body=c.blocks.filter(b=>!headers(c).includes(b));
    c.contentTree=infer(body,true,true);

    const r=body.length?extent(body):{x:14,y:32,w:w-28,h:h-44};
    c.padding=[r.x,r.y,w-r.x-r.w,h-r.y-r.h].map(x=>clamp(x,0,legacy?96:100));
    for(const b of headers(c))b.insets=[b.rect.x,b.rect.y,w-b.rect.x-b.rect.w,b.rect.h];
    if(banner&&body.length>1)c.lineOffset=c.accent.rect.x-body[0].rect.x-body[0].rect.w;
    const a=c.accent.rect;
    const clippedY=clamp(a.y,0,Math.max(0,h-1));
    const clippedW=Math.min(a.w,Math.max(1,w-2));
    c.stripe=[clamp(a.x,0,w-clippedW),clippedY,clippedW,banner?Math.max(0,h-a.h-clippedY):Math.min(a.h,h-clippedY)];
    moveTitle(c);
    if(!legacy)enableAuto(c);
    views(c);
    return c;
  }
  // Visibility is a projection. Never rewrite a card's own color, header
  // insets or stored padding when a slide or the whole deck hides stripes.
  function accentShown(s,a,theme){
    return !!a?.visible&&!s?.hideAccents&&!theme?.hideAllAccents;
  }
  // Run after the template or importer has supplied real text.
  const flowed=new WeakSet();
  function flow(s){
    for(const c of Object.values(s.cards)){
      if(c.variant!=='standard')continue;
      flowed.add(c);
      const hasImage=c.blocks.some(b=>b.type==='image');
      if(c.title){
        moveTitle(c,true);views(c);
        if(c.contentTree?.type==='split')c.contentTree.autoLayout=true;
      }
      if(hasImage){
        const empty=b=>!editingTitle.has(b)&&['title','step'].includes(b.kind)&&!plain(b.doc).trim();
        if(c.step&&empty(c.step))delete c.step;
        if(c.blocks.some(empty)){
          c.contentTree=normalize(edit(c.contentTree,n=>n.block&&empty(n.block),()=>null),true);
          views(c);
        }
      }
    }
  }
  function contentPadding(c,s,theme){
    if(fullFigure(c,s))return [0,0,0,0];
    if(c.step&&!c.title&&(!plain(c.step.doc).trim()||inlineTitle(c))){
      const p=density(s,theme).pad;
      return [p,accentShown(s,c.accent,theme)?c.stripe[1]+c.stripe[3]+6:p,p,p];
    }
    if((theme||s?.density)&&c.variant!=='banner'&&!c.title&&(!s?.templateBounds||theme?.density||s?.density)){
      const p=density(s,theme).pad;
      const top=c.step?c.step.insets[1]+c.step.insets[3]+4:
        accentShown(s,c.accent,theme)?c.stripe[1]+c.stripe[3]+6:p;
      return [p,top,p,p];
    }
    if(c.variant==='banner'||c.step||c.title||accentShown(s,c.accent,theme))return c.padding;
    const [left,top,right,bottom]=c.padding;
    // An overlaid stripe (legacy wide figure) reserves no separate row.
    return [left,Math.min(20,top),right,bottom];
  }
  // Empty captions remain in the serialized split tree with their original
  // weights. Project their whole span, including the seam, onto the figure.
  const editingTitle=new WeakSet(),editingCaption=new WeakSet();
  function collapsedHeader(b){
    return b?.type==='text'&&b.kind==='title'&&!editingTitle.has(b)&&!plain(b.doc).trim();
  }
  function inlineTitle(c){
    return c.stepLayout!=='stacked'&&c.blocks.find(b=>b.kind==='title'&&!collapsedHeader(b));
  }
  function openTitle(b,open){if(open)editingTitle.add(b);else editingTitle.delete(b)}
  const isCaption=b=>b?.type==='text'&&(b.kind==='caption'||b.label==='图注');
  function openCaption(b,open){if(open)editingCaption.add(b);else editingCaption.delete(b)}
  function inside(c,gaps,s,theme){
    const {w,h}=c.rect,[left,top,right,bottom]=contentPadding(c,s,theme);
    const banner=c.variant==='banner';
    const [x,y,width,length]=c.stripe;
    const scale=Math.min(1,h/Math.max(1,top+bottom+10));
    const line=c.accent.rect;
    const lineScale=Math.min(scale,h/Math.max(1,y+length+1));
    Object.assign(line,{x:Math.min(x,w/2),y:y*lineScale,w:Math.min(width,w/2),
      h:banner?Math.max(1,h-(y+length)*lineScale):length*lineScale});
    for(const b of headers(c)){
      const [x,y,r,height]=b.insets;
      const hs=Math.min(scale,h/Math.max(1,height+y));
      const start=clamp(accentShown(s,c.accent,theme)?x:20,0,w-1);
      b.rect={x:start,y:y*hs,w:clamp(w-start-r,1,w-start),h:height*hs};
    }
    const padScale=Math.min(1,w/Math.max(1,left+right+12));
    const rect={x:left*padScale,y:top*scale,w:w-(left+right)*padScale,h:h-(top+bottom)*scale};
    // Synced banners may span very different widths and have different
    // padding. Preserve the actual stripe position as a fraction of the card.
    const tree=c.contentTree;
    if(banner&&c.syncGroupId&&c.bannerSplitRatio&&tree?.direction==='row'){
      const gap=gutter(tree,true),span=rect.w-gap*(tree.children.length-1);
      if(span>0){
        const stripe=c.bannerSplitRatio*w-rect.x-clamp(c.lineOffset??gap/2,0,gap);
        const ratio=clamp(stripe/span,.001,.999);
        tree.weights[0]=sum(tree.weights.slice(1))*ratio/(1-ratio);
      }
    }
    const start=gaps.length;
    place(c.contentTree,rect,c,gaps,(n,r)=>{n.block.rect=r},null);
    if(c.step){
      const title=inlineTitle(c),value=plain(c.step.doc).trim();
      if(!value&&flowed.has(c))c.step.rect={x:0,y:0,w:0,h:0};
      else if(value&&title){
        const r=title.rect;
        const font=(title.doc.fontSizePt??title.defaultFontSizePt)*.82;
        const units=Array.from(value).reduce((sum,ch)=>sum+(ch.charCodeAt(0)>255?1:.62),0);
        const digits=Math.min(r.w*.45,Math.ceil(font*units)+2);
        const offset=Math.min(digits+10,r.w*.6);
        c.step.rect={x:r.x,y:r.y,w:digits,h:r.h};
        r.x+=offset;r.w-=offset;
      }
    }
    if(!banner)for(let i=gaps.length-1;i>=start;i--){
      const gap=gaps[i];
      if(gap.direction!=='col')continue;
      const image=gap.node.children[gap.i].block,b=gap.node.children[gap.i+1].block;
      if(image?.type!=='image'||!isCaption(b)||editingCaption.has(b)||plain(b.doc).trim())continue;
      image.rect.h=b.rect.y+b.rect.h-image.rect.y;
      b.rect.y=image.rect.y+image.rect.h;b.rect.h=0;
      gaps.splice(i,1);
    }
  }
  // Preserve each allocated slot. Shrinking one card must not resize siblings.
  function paperRect(c,r){
    const size=c.paperSize;
    if(!size||size.mode==='fill')return r;
    let w=size.w||r.w,h=size.h||r.h;
    if(size.mode==='fit'){
      const units=row=>Array.from(String(row)).reduce((n,ch)=>n+(ch.charCodeAt(0)<128 ? 0.62:1),0);
      let longest=0,media=false;
      for(const b of c.blocks){
        if(b.type!=='text'){media=true;continue}
        const pt=b.doc.fontSizePt??b.defaultFontSizePt;
        for(const row of plain(b.doc).split('\n'))longest=Math.max(longest,units(row)*pt);
      }
      w=Math.min(r.w,media?Math.max(320,r.w*.75):Math.max(180,longest+72));
      h=36;
      for(const b of c.blocks){
        if(b.type==='image')h+=(w-36)*.56;
        else if(b.type==='table')h+=b.rows.length*((b.fontSizePt||13)*1.35+13);
        else if(b===c.step&&inlineTitle(c)||isCaption(b)&&!plain(b.doc))continue;
        else{
          const pt=b.doc.fontSizePt??b.defaultFontSizePt;
          for(const line of plain(b.doc).split('\n'))h+=Math.max(1,Math.ceil(units(line)*pt/Math.max(20,w-40)))*pt*(b.doc.lineHeight||1.4);
          if(b.doc.blocks.some(p=>p.runs.some(t=>t.displayMode)))h+=pt*2;
        }
        h+=8;
      }
    }
    w=clamp(Number(w)||r.w,Math.min(r.w,110),r.w);
    h=clamp(Number(h)||r.h,Math.min(r.h,56),r.h);
    return {x:r.x+(r.w-w)/2,y:r.y+(r.h-h)/2,w,h};
  }
  function layout(s,theme){
    prune(s);
    const gaps=[],r=bounds(s,theme),cfg=header(s);
    const spacing=(theme||s.density)&&(!s.templateBounds||theme?.density||s.density)?density(s,theme):undefined;
    const left={root:cfg.placement==='left'?leftRoot(s):null,width:r.w};
    place(s.bento,r,null,gaps,(n,r)=>{
      const card=s.cards[n.cardId];
      card.rect=paperRect(card,r);inside(card,gaps,s,theme);
    },left,spacing);
    placeHeader(s,cfg,left.width,gaps,r,spacing);
    if(s.freeElements&&typeof Placement!=='undefined')Placement.project(s);
    // An outer seam touching a locked subtree cannot resize either side.
    // Keep internal controls and independent neighboring seams available.
    if(Object.values(s.cards).some(c=>c.layoutLocked))return gaps.filter(g=>g.inner||!g.header&&
      !g.node.children.slice(g.i,g.i+2).some(child=>flat(child).some(n=>s.cards[n.cardId].layoutLocked)));
    return gaps;
  }

  // All structural transforms are functional until the resulting tree passes
  // the minimum-size check. A refused dock leaves the old tree untouched.
  function normalize(n,inner=false){
    if(!isSplit(n))return n;
    const children=[],weights=[];
    n.children.forEach((c,i)=>{
      if(!c)return;
      const child=normalize(c,inner);
      if(!child)return;
      if(child.direction===n.direction){
        const total=sum(child.weights);
        children.push(...child.children);
        weights.push(...child.weights.map(w=>n.weights[i]*w/total));
      }else{
        children.push(child);weights.push(n.weights[i]);
      }
    });
    if(children.length<2)return children[0]||null;
    const total=sum(weights);
    const out={id:n.id,type:'split',direction:n.direction,children,weights:weights.map(w=>w/total)};
    if(n.autoLayout!=null)out.autoLayout=n.autoLayout;
    return out;
  }
  function edit(n,match,replace){
    if(!n)return null;
    if(match(n))return replace(n);
    if(!isSplit(n))return n;
    return {...n,children:n.children.map(c=>edit(c,match,replace))};
  }
  const find=(tree,fn)=>flat(tree).find(fn);
  function move(tree,source,target,edge){
    if(source===target||!source||(!target&&edge==='center'))return tree;
    if(edge==='center')return edit(tree,n=>n===target||n===source,n=>n===target?source:target);
    const base=normalize(edit(tree,n=>n===source,()=>null));
    if(!base)return source;
    const row=edge==='left'||edge==='right',first=edge==='left'||edge==='top';
    const attach=n=>split(row?'row':'col',first?[source,n]:[n,source],target?[1,1]:first?[1,3]:[3,1]);
    return normalize(edit(base,n=>n===(target||base),attach));
  }
  function refresh(s){
    s.elements=[...fields(s),...flat(s.bento).map(n=>s.cards[n.cardId])];
    s.elements.forEach((n,i)=>n.zIndex=i);
    layout(s);
    return true;
  }
  function canonical(s,tree){
    delete s.templateBounds;s.bento=tree;
    enableFonts(s);
    return refresh(s);
  }
  function locked(s,tree){return flat(tree).some(n=>s.cards[n.cardId]?.layoutLocked)}
  function dock(s,c,t,edge){
    if(c.layoutLocked||t?.layoutLocked)return false;
    if(locked(s,s.bento)){
      if(edge!=='center'||!t||c===t)return false;
      const swap=edit(s.bento,n=>n.cardId===c.id||n.cardId===t.id,n=>({...n,cardId:n.cardId===c.id?t.id:c.id}));
      s.bento=swap;
      return refresh(s);
    }
    const n=find(s.bento,n=>n.cardId===c.id);
    const target=t&&find(s.bento,n=>n.cardId===t.id);
    if(!n||n===target||(t&&!target)||s.bento===n)return false;
    const tree=move(s.bento,n,target,edge);
    if(!fits(tree,bounds({elements:s.elements,headerConfig:s.headerConfig})))return false;
    return canonical(s,tree);
  }
  function remove(s,c){
    if(s.freeElements)s.freeElements=s.freeElements.filter(n=>n.placement?.parentCardId!==c.id);
    // Remove within the smallest independent branch first. Normalizing the
    // whole tree can change the width or height of an unrelated locked card.
    if(locked(s,s.bento)&&!c.layoutLocked){
      let local=false;
      const tree=edit(s.bento,n=>!locked(s,n)&&isSplit(n)&&!!find(n,t=>t.cardId===c.id),n=>{
        local=true;return normalize(edit(n,t=>t.cardId===c.id,()=>null));
      });
      if(local){delete s.cards[c.id];s.bento=tree;return refresh(s)}
    }
    const tree=normalize(edit(s.bento,n=>n.cardId===c.id,()=>null));
    delete s.cards[c.id];
    return canonical(s,tree);
  }
  function insertGrid(s,cards,columns){
    if(['cover-minimal','thank-you-minimal','section-divider'].includes(s.sourceTemplate)||locked(s,s.bento))return false;
    const group=(d,nodes)=>nodes.length===1?nodes[0]:split(d,nodes);
    const rows=[];
    for(let i=0;i<cards.length;i+=columns)rows.push(group('row',cards.slice(i,i+columns).map(leaf)));
    const grid=group('col',rows);
    const tree=s.bento?split('col',[s.bento,grid],[1,rows.length]):grid;
    if(!fits(tree,bounds(s)))return false;
    for(const card of cards)s.cards[card.id]=card;
    return canonical(s,tree);
  }
  function insert(s,c,selected){
    if(['cover-minimal','thank-you-minimal','section-divider'].includes(s.sourceTemplate))return false;
    if(!c.variant)prepare(c);
    const banner=c.variant==='banner',node=leaf(c),root=s.bento;
    const room=bounds({elements:s.elements,headerConfig:s.headerConfig});
    let tree;
    if(locked(s,root)&&!banner){
      const available=flat(root).map(n=>s.cards[n.cardId]).filter(n=>!n.layoutLocked&&n.variant!=='banner');
      available.sort((a,b)=>Number(b.id===selected?.id)-Number(a.id===selected?.id));
      for(const t of available)if(insertNextTo(s,t,c))return true;
      return false;
    }
    if(!root)tree=node;
    else if(banner)tree=split('col',[root,node],[.84,.16]);
    else{
      const isBanner=n=>n?.type==='leaf'&&s.cards[n.cardId].variant==='banner';
      const main=root.direction==='col'&&isBanner(root.children.at(-1))?root.children.slice(0,-1):[root];
      const preferred=flat(root).find(n=>n.cardId===selected?.id&&!isBanner(n));
      const target=preferred||main.flatMap(flat).findLast(n=>!isBanner(n));
      if(!target)tree=split('col',[node,root],[.84,.16]);
      else{
        function inject(n){
          if(n===target)return split('row',[n,node]);
          if(!isSplit(n))return n;
          if(n.direction==='row'&&n.children.includes(target)){
            if(n.children.length>=4)return split('col',[n,node]);
            const children=n.children.slice();
            children.splice(children.indexOf(target)+1,0,node);
            return split('row',children);
          }
          return {...n,children:n.children.map(inject)};
        }
        tree=inject(root);
      }
    }
    tree=normalize(tree);
    if(!fits(tree,room))return false;
    s.cards[c.id]=c;
    return canonical(s,tree);
  }
  // Preserve ancestor weights, even if the surrounding split has the same axis.
  function insertNextTo(s,c,next){
    if(c.layoutLocked||s.cards[c.id]!==c)return false;
    if(!next.variant)prepare(next);
    const axes=c.rect.w>1.55*c.rect.h?['row','col']:['col','row'];
    for(const d of axes){
      const tree=edit(s.bento,n=>n.cardId===c.id,n=>split(d,[n,leaf(next)]));
      if(!fits(tree,bounds(s))||!fits(split(d,[leaf(c),leaf(next)]),c.rect))continue;
      s.cards[next.id]=next;s.bento=tree;
      return refresh(s);
    }
    return false;
  }
  function splitBlock(s,c,b){
    if(!c?.blocks.includes(b)||c.layoutLocked||s.cards[c.id]!==c)return false;
    // Wrap a temporary copy until geometry has passed validation.
    const detachedBlock=structuredClone(b);
    const fresh=wrap(detachedBlock);
    if(!insertNextTo(s,c,fresh))return false;
    removeBlock(c,b);
    if(c.aiLock)fresh.aiLock={...c.aiLock};
    fresh.accent.slot=c.accent.slot;
    unsync(s,[c]);
    refresh(s);
    return fresh;
  }
  function mergeCards(s,cards){
    const ordered=s.elements.filter(n=>cards.includes(n)&&n.type==='card');
    if(ordered.length<2||ordered.some(c=>c.layoutLocked))return false;
    const [first,...rest]=ordered;
    unsync(s,ordered);
    const blocks=ordered.flatMap(c=>c.blocks);
    if(first.variant==='banner')toggle(first);
    delete first.step;delete first.title;delete first.headerRow;
    const rows=blocks.map(block);
    reflow(first,rows.length<2?rows[0]||null:split('col',rows));
    if(ordered.some(c=>c.aiLock?.locked))first.aiLock={locked:true};
    const anchored=(s.freeElements||[]).filter(n=>ordered.some(c=>c.id===n.placement?.parentCardId));
    for(const n of anchored)Placement.free(n);
    for(const other of rest)remove(s,other);
    for(const n of anchored)Placement.anchor(n,first);
    const removed=new Set(rest.map(c=>c.id));
    for(const b of allCards(s))for(const z of b.magnifiers||[]){
      if(removed.has(z.targetCardId))z.targetCardId=first.id;
      if(first.blocks.includes(b)&&z.targetCardId===first.id)delete z.targetCardId;
    }
    return first;
  }
  function reflow(c,tree){
    const banner=c.variant==='banner';
    c.contentTree=tree;
    if(!banner){
      const top=Math.max(c.stripe[1]+c.stripe[3]+8,...headers(c).map(b=>b.insets[1]+b.insets[3]+8));
      c.padding=[14,top,14,12];
    }else{
      c.padding=[14,5,14,5];
      delete c.lineOffset;
      if(isSplit(tree)){
        if(tree.direction==='col'){
          const nodes=flat(tree),right=nodes.slice(1);
          tree=split('row',[nodes[0],right.length===1?right[0]:split('col',right)],[.175,.825]);
          c.contentTree=tree;
        }
        tree.gap=18;
        c.lineOffset=7;
      }else{
        c.padding[0]=30;
        c.stripe[0]=16;
      }
    }
    views(c);enableAuto(c);
    inside(c,[]);
    return true;
  }
  function addBlock(c,b,after,direction='col'){
    if(b.kind==='step'&&c.variant==='standard'){
      detached(c);c.step=b;
      b.insets=[54,13,16,24];
      return reflow(c,c.contentTree);
    }
    detached(c);
    const root=c.contentTree,node=block(textOnly(b));
    if(b.kind==='title'&&root)return reflow(c,split('col',[node,root],[30,Math.max(30,c.rect.h-62)]));
    const target=after&&find(root,n=>n.block===after);
    const tree=!root?node:edit(root,n=>n===(target||root),n=>split(direction,[n,node]));
    return reflow(c,normalize(tree,true));
  }
  function removeBlock(c,b){
    detached(c);
    if(c.step===b)delete c.step;
    if(c.title===b)delete c.title;
    return reflow(c,normalize(edit(c.contentTree,n=>n.block===b,()=>null),true));
  }
  function reorder(c,b,t,edge){
    const tree=c.contentTree,source=find(tree,n=>n.block===b),target=find(tree,n=>n.block===t);
    if(!source||!target||source===target)return false;
    const signature=getCardStructureSignature(c);
    reflow(c,move(tree,source,target,edge));
    if(c.syncGroupId&&signature!==getCardStructureSignature(c))detached(c);
    else if(c.syncGroupId&&pageOf.has(c))broadcast(pageOf.get(c),c);
    return true;
  }
  function toggle(c){
    detached(c);
    const banner=c.variant!=='banner',a=c.accent;
    c.variant=banner?'banner':'standard';
    c.radiusPt=c.style.radiusPt=banner?13:17;
    c.cls=banner?'conclusion':'';
    a.orientation=banner?'v':'h';
    c.stripe=banner?[18,12,3.5,12]:[18,18,32,4.5];
    delete c.step;delete c.title;delete c.headerRow;
    delete c.bannerLeft;delete c.bannerRight;delete c.bannerSplitRatio;
    const nodes=c.blocks.map(block);
    if(nodes.length<2)return reflow(c,nodes[0]||null);
    const group=xs=>xs.length===1?xs[0]:split('col',xs);
    return reflow(c,banner?split('row',[nodes[0],group(nodes.slice(1))],[.175,.825]):group(nodes));
  }
  function restore(s,n){
    if(!n)return false;
    const role=n.role||'',template=s.sourceTemplate;
    const fixed=coverPage(s)?role.startsWith('cover-'):
      template==='thank-you-minimal'?role.startsWith('thanks-'):
      template==='section-divider'?role.startsWith('section-'):
      role.startsWith('page-')||(template==='summary-split'&&role==='ack');
    if(n.type==='text'&&fixed&&!fields(s).some(f=>f.role===role)){
      s.elements.push(n);delete s.templateBounds;refresh(s);
    }else if(!insert(s,n.type==='card'?n:wrap(structuredClone(n))))return false;
    if(s.stash)s.stash=s.stash.filter(x=>x!==n);
    return true;
  }
  function recover(s){for(const n of s.stash?.slice()||[])restore(s,n)}
  function walk(n,fn,depth=0){
    if(!n)return;
    if(depth>128)throw Error('便签布局嵌套过深');
    fn(n);
    if(isSplit(n))n.children.forEach(c=>walk(c,fn,depth+1));
  }
  function remapCard(c,assign){
    assign(c);
    for(const b of c.blocks){
      assign(b);
      for(const a of b.annotations||[])assign(a);
      for(const z of b.magnifiers||[])assign(z);
    }
    walk(c.contentTree,assign);
  }
  function copy(card){
    const c=structuredClone(card);
    delete c.syncGroupId;delete c.layoutLocked;
    remapCard(c,n=>n.id=uid());
    return c;
  }
  function rekey(s){
    const ids=new Map(),assign=n=>{const id=uid();ids.set(n.id,id);n.id=id};
    assign(s);
    for(const n of s.freeElements||[]){
      assign(n);if(n.type==='free-table')assign(n.table);
      for(const a of n.annotations||[])assign(a);
      for(const z of n.magnifiers||[])assign(z);
    }
    const groups=new Map();
    for(const n of [...s.elements,...(s.stash||[]),...(s.hiddenHeader||[]),s.stashedFooterCard].filter(Boolean)){
      if(n.type==='card'){
        remapCard(n,assign);
        if(n.syncGroupId){
          if(!groups.has(n.syncGroupId))groups.set(n.syncGroupId,uid());
          n.syncGroupId=groups.get(n.syncGroupId);
        }
      }else assign(n);
    }
    for(const n of s.freeElements||[]){
      const key=n.placement?.parentCardId;
      if(key&&ids.has(key))n.placement.parentCardId=ids.get(key);
    }
    for(const b of allCards(s)){
      if(b.detachedId&&ids.has(b.detachedId))b.detachedId=ids.get(b.detachedId);
      for(const z of b.magnifiers||[])if(z.targetCardId&&ids.has(z.targetCardId))z.targetCardId=ids.get(z.targetCardId);
    }
    walk(s.bento,n=>{assign(n);if(n.type==='leaf')n.cardId=ids.get(n.cardId)});
    s.cards=Object.fromEntries(s.elements.filter(n=>n.type==='card').map(n=>[n.id,n]));
    return ids;
  }
  function compact(s){
    s.elements=fields(s);
    for(const c of [...Object.values(s.cards),...(s.stash||[]),s.stashedFooterCard].filter(n=>n?.type==='card')){
      views(c);
      delete c.blocks;
      if(c.headerRow){
        if(c.title)delete c.title.doc;
        if(c.step)delete c.step.doc;
      }
      if(c.variant==='banner'&&c.contentTree?.direction==='row'&&c.contentTree.children.length===2&&
          c.contentTree.children.every(n=>n.type==='block')){
        for(const child of c.contentTree.children)delete child.block;
      }else{delete c.bannerLeft;delete c.bannerRight}
    }
    return s;
  }
  function revive(s){
    function check(ok){if(!ok)throw Error('工程的满铺布局结构无效')}
    const positive=x=>Number.isFinite(x)&&x>0;
    const numbers=(a,k)=>Array.isArray(a)&&a.length===k&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e6);
    const ids=new Set(),refs=new Set();
    function validate(n,inner){
      check(n?.id&&!ids.has(n.id));ids.add(n.id);
      if(!isSplit(n)){
        if(inner)check(n.type==='block'&&['text','image','table'].includes(n.block?.type));
        else{
          check(n.type==='leaf'&&Object.hasOwn(s.cards,n.cardId)&&!refs.has(n.cardId)&&s.cards[n.cardId].id===n.cardId);
          refs.add(n.cardId);
        }
        return;
      }
      const count=n.children?.length;
      check(Array.isArray(n.children)&&count>=2&&n.children.every(Boolean)&&['row','col'].includes(n.direction));
      check(numbers(n.weights,count)&&n.weights.every(positive)&&(n.gap==null||Number.isFinite(n.gap)&&n.gap>=0));
      if(inner)check(n.autoLayout==null||typeof n.autoLayout==='boolean');
      if(n.inset)check(n.inset.length===count&&n.inset.every(p=>numbers(p,2)));
    }
    if(s.headerConfig){
      const {heightPt,placement}=s.headerConfig;
      check((heightPt==null||Number.isFinite(heightPt))&&(placement==null||['left','full'].includes(placement)));
    }
    if(s.stashedFooterCard)check(s.stashedFooterCard.type==='card');
    if(s.stashedFooterWeight!=null)check(positive(s.stashedFooterWeight)&&s.stashedFooterWeight<1);
    if(s.hiddenHeader)check(Array.isArray(s.hiddenHeader)&&s.hiddenHeader.every(n=>n.type==='text'&&['page-title','page-subtitle','ack'].includes(n.role)));
    check(Array.isArray(s.elements)&&s.cards&&typeof s.cards==='object'&&!Array.isArray(s.cards));
    check(s.elements.every(n=>n.type==='text'&&typeof n.role==='string'||
      n.type==='card'&&Object.hasOwn(s.cards,n.id)));
    if(s.templateBounds){
      const {x,y,w,h}=s.templateBounds;
      check(numbers([x,y,w,h],4)&&w>0&&h>0);
    }
    walk(s.bento,n=>validate(n,false));
    check(refs.size===Object.keys(s.cards).length);
    for(const c of [...Object.values(s.cards),...[...(s.stash||[]),s.stashedFooterCard].filter(n=>n?.type==='card')]){
      check(c.type==='card'&&['standard','banner'].includes(c.variant)&&numbers(c.padding,4)&&numbers(c.stripe,4));
      if(c.syncGroupId!=null)check(typeof c.syncGroupId==='string'&&c.syncGroupId.length>0&&c.syncGroupId.length<=128);
      if(c.bannerLeft&&c.bannerRight&&c.contentTree?.direction==='row'){
        const [a,b]=c.contentTree.children;
        a.block??=c.bannerLeft;b.block??=c.bannerRight;
      }
      for(const h of headers(c))check(h.type==='text'&&numbers(h.insets,4));
      if(c.step)c.step.doc??=c.headerRow.stepLabel;
      if(c.title)c.title.doc??=c.headerRow.title;
      moveTitle(c);
      walk(c.contentTree,n=>validate(n,true));
      views(c);
    }
    refresh(s);
    return s;
  }

  // V1/V2 retain their original page margins and gutters as node tokens,
  // including historical 488/491 pt lower edges. Geometry is not rasterized.
  // A structural edit returns the entire slide to the uniform v4 safe area.
  function upgrade(s,exact=false,fresh=false){
    const cards=[],fixed=[];
    const known=n=>n.type==='text'&&['page-title','page-subtitle','cover-eyebrow','cover-title','cover-authors','cover-affiliation','ack','thanks-title','thanks-subtitle','thanks-contact','section-number','section-title','section-lead'].includes(n.role);
    for(const n of s.elements){
      delete n.locked;delete n.autoHeight;
      if(known(n)){fixed.push(n);continue}
      cards.push(prepare(n.type==='card'?n:wrap(n),true));
    }
    s.elements=fixed;
    s.cards=Object.fromEntries(cards.map(c=>[c.id,c]));
    const rect=cards.length?extent(cards):null;
    const template=rect&&s.sourceTemplate!=='blank'&&Math.abs(rect.x-39.5)<.001&&Math.abs(rect.w-881)<.001&&
      [95,92,97,98,123].includes(rect.y)&&[488,491,492].some(end=>Math.abs(rect.y+rect.h-end)<.001);
    if(!fresh)for(const c of cards)if(c.step)c.stepLayout='stacked';
    if(template&&!fresh)s.templateBounds=rect;
    else delete s.templateBounds;
    s.bento=infer(cards,false,!fresh&&(exact||template));
    if(!exact&&!template)s.bento=normalize(s.bento);
    if(s.stash)s.stash=s.stash.map(n=>known(n)?textOnly(n):prepare(n.type==='card'?n:wrap(n),true));
    refresh(s);
    // Only layout generation opts in. Import, Undo and re-opening old projects
    // must keep a deliberately independent set of cards independent.
    if(fresh){
      enableFonts(s);
      for(const c of cards)if(c.variant!=='banner')for(const b of c.blocks)if(b.type==='text'&&b!==c.step&&b!==c.title&&!b.manualAlign)b.verticalAlign='auto';
      const groups=new Map();
      for(const c of cards){
        for(const b of c.blocks)delete b.manualAlign;
        delete c.syncGroupId;
        enableAuto(c);
        const key=getCardStructureSignature(c);
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(c);
      }
      for(const list of groups.values())if(list.length>1)sync(s,list);
    }
    return s;
  }
  /** @param {{slides: Array<{sourceTemplate:string}>,meta:{meetingAndDate:string}}} [project] */
  function createSlide(layout,subtitle=false,project){
    if(layout==='section-divider'){
      const count=1+(project?.slides.filter(n=>n.sourceTemplate===layout).length||0);
      const section=(role,label,text,x,y,w,h,size,color,bold=true)=>({
        type:'text',id:uid(),role:'section-'+role,cls:role==='lead'?'':'headline',label,doc:rich(text),rect:{x,y,w,h},
        defaultFontSizePt:size,color,bold,align:'left',verticalAlign:'middle'
      });
      return Bento.upgrade({id:uid(),sourceTemplate:layout,hideFooter:true,sectionAccent:{visible:true,slot:0},elements:[
        {...section('number','章节编号',String(count).padStart(2,'0'),80,152,240,72,52,'#D2D2D7'),verticalAlign:'top'},
        section('title','章节标题','章节标题',80,252,800,76,44,ink),
        section('lead','章节导语','本节内容',80,336,760,72,17,'#626266',false)
      ]},false,true);
    }
    if(layout==='thank-you-minimal')return Bento.thanks(project);
    if(layout==='blank')return Bento.upgrade({id:uid(),sourceTemplate:layout,elements:[
      {id:uid(),role:'page-title',type:'text',label:'页标题',doc:rich(),rect:{x:39.5,y:20,w:879,h:51},
        defaultFontSizePt:31,color:ink,bold:true,align:'left',verticalAlign:'middle'}
    ]},false,true);
    const slots=defaults[layout];
    const s={id:uid(),layout,layoutConfig:{},
      header:{title:rich(),subtitle:rich(),showSubtitle:subtitle||['three-column-cards','four-metrics'].includes(layout)},
      cards:slots.map(k=>newCard(k,layout))};
    equalize(s,slots.length);
    if(coverPage(s)) s.coverFields={eyebrow:rich(project?.meta.meetingAndDate),title:s.header.title,authors:rich(),affiliation:rich()};
    if(hasFooter(s)) s.footerNote={id:uid(),slot:3,visible:layout!=='side-figure-notes',metric:rich(),body:rich()};
    if(layout==='summary-split'){
      s.header.thanks=rich('谢谢大家！');
      s.layoutConfig.showThanks=true;
    }
    return Bento.upgrade(expandSlide(s),false,true);
  }
  function thanks(doc){
    const cover=doc?.slides.find(coverPage);
    const contact=cover?.elements.find(n=>n.role==='cover-authors'&&plain(n.doc))||cover?.elements.find(n=>n.role==='cover-affiliation');
    function field(key,label,text,x,y,w,h,defaultFontSizePt,color,bold=false){
      return {id:uid(),type:'text',role:'thanks-'+key,label,rect:{x,y,w,h},doc:rich(text),
        defaultFontSizePt,color,bold,align:'center',verticalAlign:'middle'};
    }
    return upgrade({id:uid(),sourceTemplate:'thank-you-minimal',hideFooter:true,thankAccent:{visible:true,slot:0},elements:[
      field('title','致谢语','谢谢大家！',40,186,880,96,56,ink,true),
      field('subtitle','问答提示','欢迎各位老师和同学批评指正',60,294,840,42,18,bodyInk),
      field('contact','联系方式 / 单位',plain(contact?.doc),60,352,840,36,14,weak)
    ]},false,true);
  }
  return {prepare,insertGrid,paperRect,inlineTitle,collapsedHeader,mergeCards,splitBlock,refresh,openTitle,flow,density,fullFigure,isCaption,openCaption,createSlide,tookDetach,bounds,layout,accentShown,contentPadding,resize,enableAuto,enableFont,enableFonts,sizes,sync,unsync,canSync,header,setHeader,dock,insert,remove,addBlock,removeBlock,reorder,toggle,
    recover,restore,rekey,reid:rekey,copy,compact,revive,upgrade,thanks};
})();
