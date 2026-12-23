'use strict';
function positionHandle(el,r){
  el.style.left=r.x+'pt';el.style.top=(r.y+Math.min(9,r.h/2))+'pt';
}
const viewNodes=new WeakMap();
const nodeEl=n=>viewNodes.get(n)?.isConnected?viewNodes.get(n):null;
const coords=r=>[r.x,r.y,r.w,r.h];
function applyRect(el,r){
  el.dataset.box=coords(r).join(',');
  Object.assign(el.style,{left:r.x+'pt',top:r.y+'pt',width:r.w+'pt',height:r.h+'pt'});
}
function drawSlide(page,s,index,doc,{field,tableBlock,slot}){
  Bento.flow(s);
  const gaps=Bento.layout(s,doc.theme);
  page.doc=doc;
  FontStyles.sheet(page,doc);
  page.replaceChildren();
  page.dataset.index=index;
  sheetSurface(page,s,doc);
  function draw(parent,n){
    let el;
    const r=coords(n.rect);
    if(n.type==='card'){
      const a=n.accent;
      el=box(parent,'card '+(n.cls||''),r);
      el.dataset.card=n.id;
      const color=paperSurface(el,n,s,doc.theme);
      const bare=Bento.fullFigure(n,s);
      if(bare)el.classList.add('fullFigure');
      if(!bare&&Bento.accentShown(s,a,doc.theme)){
        const bar=box(el,'stripe',coords(a.rect));
        bar.style.backgroundColor=color;
        if(a.front) bar.style.zIndex=1;
        bar.dataset.node=n.id+'-accent';bar.nodeModel=a;viewNodes.set(a,bar);
      }
      for(const b of n.blocks){
        draw(el,b);
        const grip=element(el,'div','blockGrip editOnly');
        grip.title='选中内容块 · 拖动重排';
        grip.block=b;
        positionHandle(grip,b.rect);
        if(b.detachedId||!b.rect.h||!b.rect.w)grip.hidden=true;
      }
      if(n.step)alignStepNumber(n,el);
      if(!n.blocks.length)element(el,'div','emptyPaper editOnly','＋ 添加内容');
    }else if(n.type==='text'){
      el=field(parent,n,'doc',n.label||'输入文字',r,n.defaultFontSizePt,n.color,n.bold,n.align,n.cls);
      if((n.kind==='title'||n.kind==='step')&&doc===project){
        el.onfocus=()=>Bento.openTitle(n,true);
        el.onblur=()=>{
          Bento.openTitle(n,false);
          if(!plain(n.doc).trim())requestAnimationFrame(()=>{
            if(el.isConnected&&s===slide()&&!dragging&&!editing&&!plain(n.doc).trim())paint(current);
          });
        };
      }
      if(n.verticalAlign==='bottom')el.style.alignContent='end';
      if(n.verticalAlign==='top')el.style.alignContent='start';
      if(n.verticalAlign==='middle')el.style.alignContent='safe center';
      if(n.accentSlot!=null)el.style.setProperty('--accent',surfaceAccent(doc.theme,doc.theme.palette[n.accentSlot]));

    }else if(n.type==='table'){
      el=tableBlock(parent,n,r);
    }else if(n.type==='image'){
      el=slot(parent,n,r);
      el.style.borderRadius=(n.radiusPt??5)+'pt';
    }
    if(n.detachedId||!n.rect.w||!n.rect.h)el.hidden=true;
    el.dataset.node=n.id;el.nodeModel=n;viewNodes.set(n,el);
  }
  for(const n of [...s.elements].sort((a,b)=>a.zIndex-b.zIndex))draw(page,n);
  return gaps;
}
