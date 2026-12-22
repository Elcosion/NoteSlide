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
  const gaps=Bento.layout(s,doc.theme);
  page.doc=doc;
  FontStyles.sheet(page,doc);
  page.replaceChildren();
  page.dataset.index=index;
  page.style.backgroundColor=s.backgroundColor||'white';
  const palette=doc.theme.palette;
  page.style.setProperty('--accent',palette[0]);
  function draw(parent,n){
    let el;
    const r=coords(n.rect);
    if(n.type==='card'){
      const a=n.accent,st=n.style;
      el=box(parent,'card '+(n.cls||''),r);
      el.dataset.card=n.id;
      const color=a?.customColor||palette[a?.slot??0];
      el.style.setProperty('--accent',color);
      Object.assign(el.style,{backgroundColor:st.fill,borderRadius:st.radiusPt+'pt',
        boxShadow:'inset 0 0 0 '+st.borderWidthPt+'pt '+st.borderColor+(st.shadow?',0 2.7pt 9.8pt rgba(32,32,32,.095)':'')});
      if(Bento.accentShown(s,a,doc.theme)){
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
      }
      if(!n.blocks.length)element(el,'div','emptyPaper editOnly','＋ 添加内容');
    }else if(n.type==='text'){
      el=field(parent,n,'doc',n.label||'输入文字',r,n.defaultFontSizePt,n.color,n.bold,n.align,n.cls);
      if(n.verticalAlign==='bottom')el.style.alignContent='end';
      if(n.verticalAlign==='top')el.style.alignContent='start';
      if(n.accentSlot!=null)el.style.setProperty('--accent',palette[n.accentSlot]);

    }else if(n.type==='table'){
      el=tableBlock(parent,n,r);
    }else if(n.type==='image'){
      el=slot(parent,n,r);
      el.style.borderRadius=(n.radiusPt??5)+'pt';
    }
    el.dataset.node=n.id;el.nodeModel=n;viewNodes.set(n,el);
  }
  for(const n of [...s.elements].sort((a,b)=>a.zIndex-b.zIndex))draw(page,n);
  return gaps;
}
