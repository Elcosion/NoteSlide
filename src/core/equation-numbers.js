'use strict';
// The serialized document retains labels and literal references. Build a display
// index in the order of the active talk, never from object key insertion order.
const EquationNumbers=(()=>{
  function index(slides){
    const labels=new Map(),byRun=new WeakMap(),keys=[];
    function read(doc,id){
      if(!doc?.blocks)return;
      for(const [i,b] of doc.blocks.entries())for(const [j,r] of b.runs.entries()){
        if(r.type!=='math'||!r.displayMode||!r.numbered)continue;
        const label=r.label||'';
        keys.push([id,i,j,label]);
        byRun.set(r,keys.length);
        if(label)labels.set(label,labels.has(label)?null:keys.length);
      }
    }
    for(const slide of slides){
      const nodes=[...slide.elements,...(slide.freeElements||[])];
      for(const node of nodes){
        for(const b of node.blocks||[node.table||node]){
          read(b.doc,b.id);
          if(b.type==='table')b.rows.forEach((row,i)=>row.forEach((doc,j)=>{
            if(!b.merges?.some(m=>i>=m.row&&i<m.row+m.rowSpan&&j>=m.col&&j<m.col+m.colSpan&&(i!==m.row||j!==m.col)))
              read(doc,[b.id,i,j]);
          }));
        }
      }
      read(slide.citation,slide.id);
    }
    return {byRun,labels,signature:JSON.stringify(keys)};
  }
  function segments(runs){
    if(!runs.some(r=>r.text?.includes('\\ref{')))return runs;
    return runs.flatMap(r=>{
      if(!r.text)return [r];
      const out=[];let start=0;
      for(const m of r.text.matchAll(/\\ref\{([^{}\s]+)\}/g)){
        if(start<m.index)out.push({...r,text:r.text.slice(start,m.index)});
        out.push({...r,text:m[0],ref:m[1]});
        start=m.index+m[0].length;
      }
      if(start<r.text.length)out.push({...r,text:r.text.slice(start)});
      return out;
    });
  }
  return {index,segments};
})();
