'use strict';
// Evaluate alternatives on detached trees. Only leaf references flow back to the editor.
const LayoutCandidates=(()=>{
  const flatten=n=>n?.children?n.children.flatMap(flatten):n?[n]:[];
  function describe(c,assets){
    let photos=0,ratio=0,rows=0,cols=0,chars=0;
    for(const b of c.blocks){
      if(b.type==='image'){
        const a=assets[b.imageAssetId],crop=b.imageCrop;
        const width=(a?.width||4)*(crop?1-crop.left-crop.right:1);
        const height=(a?.height||3)*(crop?1-crop.top-crop.bottom:1);
        ratio+=clamp(width/height,.25,4);photos++;
      }else if(b.type==='table'){
        rows+=b.rows.length;cols=Math.max(cols,b.rows[0]?.length||0);
      }else chars+=plain(b.doc).trim().length;
    }
    return {photos,ratio:ratio/(photos||1),rows,cols,chars,
      need:1+Math.sqrt(chars/110)+photos*.8+Math.sqrt(rows*cols/20)};
  }
  function cost(stats,rect){
    const {photos,ratio,rows,cols,chars}=stats;
    const w=Math.max(1,rect.w-28),h=Math.max(1,rect.h-28);
    const text=Math.ceil(chars*12/w)*18;
    return Math.max(0,(text+rows*21+photos*76)/h-1)*5+
      Math.max(0,cols*62/w-1)*2+
      (photos?Math.abs(Math.log(w/Math.max(1,h-text)/ratio)):Math.abs(Math.log(w/h/1.7))*.16);
  }
  function generate(s,assets={},theme=undefined){
    const entries=flatten(s.bento);
    if(entries.length<2)return [];
    const stats=new Map(entries.map(n=>[n.cardId,describe(s.cards[n.cardId],assets)]));
    const footer=s.bento?.direction==='col'&&entries.length>=3?s.bento.children.at(-1)?.cardId:null;
    const fixed=n=>s.cards[n.cardId].layoutLocked||n.cardId===footer&&s.cards[n.cardId].variant==='banner';
    if(entries.filter(n=>!fixed(n)).length<2)return [];
    const occupied=new Set();
    const remember=n=>{if(n){occupied.add(n.id);n.children?.forEach(remember)}};
    remember(s.bento);
    const candidates=[],seen=new Set();
    const arrangements=['并列','上下','均衡网格','主栏在左','主栏在上','左宽右窄','上宽下窄','按需分栏','右侧重点','竖向网格'];
    for(const [mode,label] of arrangements.entries()){
      let id=0;
      function join(direction,children,weights=children.map(()=>1)){
        if(children.length===1)return children[0];
        while(occupied.has('layout-'+id))id++;
        return {type:'split',id:'layout-'+id++,direction,children,weights};
      }
      function arrange(tree){
        if(!tree?.children)return tree;
        // Rebuild only wholly movable subtrees. The parent of a pinned leaf
        // keeps its original gaps and weights, including a bottom banner.
        const nodes=flatten(tree);
        if(nodes.some(fixed)){
          const ids=nodes.filter(n=>!fixed(n));
          if(ids.length<2)return tree;
          if(tree.children.every(n=>!n.children)){
            const j=mode%ids.length;
            const order=[...ids.slice(j),...ids.slice(0,j)];
            return {...tree,children:tree.children.map(n=>fixed(n)?n:order.shift())};
          }
          return {...tree,children:tree.children.map(arrange)};
        }
        const k=nodes.length;
        const need=n=>stats.get(n.cardId).need;
        const main=nodes.slice().sort((a,b)=>need(b)-need(a))[0];
        const rest=nodes.filter(n=>n!==main);
        const column=mode===1||mode===4||mode===6||mode===9;
        const d=column?'col':'row',cross=column?'row':'col';
        if(mode===2||mode===9){
          const width=Math.ceil(Math.sqrt(k));
          const groups=[];
          for(let i=0;i<k;i+=width)groups.push(join(d,nodes.slice(i,i+width)));
          return join(cross,groups);
        }
        if(mode===3||mode===4||mode===8){
          const side=join(cross,rest,rest.map(need));
          return mode===8?join(d,[side,main],[.39,.61]):join(d,[main,side],[.6,.4]);
        }
        if(mode===5||mode===6)return join(d,nodes,nodes.map((_,i)=>i?1:1.7));
        return join(d,nodes,mode===7?nodes.map(need):undefined);
      }
      const copy=structuredClone(s);
      copy.bento=arrange(copy.bento);
      Bento.refresh(copy);Bento.layout(copy,theme);
      const cards=copy.elements.filter(n=>n.type==='card');
      if(cards.some(c=>c.rect.w<139.99||c.rect.h<51.99))continue;
      const boxes=cards.map(c=>({...c.rect,slot:c.accent.slot,id:c.id}));
      const key=JSON.stringify(boxes.map(b=>[b.id,...[b.x,b.y,b.w,b.h].map(Math.round)]));
      if(seen.has(key))continue;
      seen.add(key);
      const score=cards.reduce((sum,c)=>sum+cost(stats.get(c.id),c.rect),0);
      candidates.push({label,score,boxes,tree:copy.bento});
    }
    return candidates.sort((a,b)=>a.score-b.score).slice(0,5);
  }
  return {generate,describe,cost};
})();
