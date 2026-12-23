'use strict';
// Keep IDs in the master deck. Selection and export use projections, never a second asset table.
const VariantOrder=(()=>{
  function find(doc,key=doc.activeVariantId){
    if(key==null||key==='')return null;
    const v=doc.variants?.find(v=>v.id===key)||doc.variants?.find(v=>v.name===key);
    if(!v)throw Error('找不到汇报版本：'+key);
    return v;
  }
  function indices(doc,key=doc.activeVariantId){
    const variant=find(doc,key);
    if(!variant)return doc.slides.map((_,i)=>i);
    const pos=new Map(doc.slides.map((s,i)=>[s.id,i]));
    const ids=[...new Set(variant.slideIds)];
    const order=ids.filter(id=>pos.has(id)).map(id=>pos.get(id));
    if(!order.length)throw Error('此汇报版本没有可用的页面');
    return order;
  }
  function slides(doc,key=doc.activeVariantId){
    return key?indices(doc,key).map(i=>doc.slides[i]):doc.slides;
  }
  function projectDeck(doc,key=doc.activeVariantId){
    return {...doc,slides:slides(doc,key),activeVariantId:null};
  }
  function move(list,selection,target,after){
    const set=new Set(selection),keep=list.filter(id=>!set.has(id));
    if(set.has(target)||!keep.includes(target))return list;
    keep.splice(keep.indexOf(target)+Number(after),0,...list.filter(id=>set.has(id)));
    return keep;
  }
  return {find,slides,indices,projectDeck,move};
})();
