'use strict';
const TableLayout=(()=>{
  const visual=text=>Math.max(...String(text).split('\n').map(line=>
    Array.from(line).reduce((w,c)=>w+(/[\u2e80-\u9fff\uff01-\uff60]/u.test(c)?1.8:1),0)));
  function widths(rows,header=true){
    const count=rows[0].length,from=header?1:0;
    // At the extreme counts the specified bounds cannot sum to one.
    const lo=Math.min(.08,1/count),hi=Math.max(.45,1/count);
    const scores=rows[0].map((h,j)=>{
      const sample=rows.slice(from,from+30).map(r=>visual(r[j])).sort((a,b)=>a-b);
      return Math.max(1,header?visual(h):0,sample[Math.ceil(.9*sample.length)-1]||0);
    });
    let a=0,b=1;
    const bound=(w,x)=>Math.min(hi,Math.max(lo,w*x));
    for(let k=0;k<54;k++){
      const m=(a+b)/2;
      if(scores.reduce((t,w)=>t+bound(w,m),0)<1)a=m;else b=m;
    }
    return scores.map(w=>bound(w,b));
  }
  function fit(n,repair=false){
    n.colWeights=widths(n.rows.map(r=>r.map(plain)),n.hasHeaderRow);
    if(n.rows.length>8||repair)n.compact=true;
    if(repair)delete n.rowHeightsPt;
  }
  function metrics(n,h=n.rect.h){
    const fixed=n.rowHeightsPt||{},rows=n.rows.length;
    let free=h,count=rows;
    for(const k of Object.keys(fixed))if(+k<rows){free-=fixed[k];count--}
    const auto=Math.min(n.compact?27:36,Math.max(1,free/Math.max(count,1)));
    const heights=n.rows.map((_,i)=>fixed[i]??auto);
    const min=Math.min(...heights);
    const size=n.compact?Math.min(13.5,Math.max(10,Math.min(n.fontSizePt||12.5,(min-9)/1.22))):n.fontSizePt||12.5;
    return {heights,size,total:heights.reduce((a,b)=>a+b,0)};
  }
  function shift(n,row,delta){
    if(!n.rowHeightsPt)return;
    n.rowHeightsPt=Object.fromEntries(Object.entries(n.rowHeightsPt)
      .filter(([i])=>delta>0||+i!==row).map(([i,h])=>[+i>=row?+i+delta:+i,h]));
  }
  function summary(reasons){
    const counts=new Map();
    for(const text of reasons)counts.set(text,(counts.get(text)||0)+1);
    return Array.from(counts,([text,n])=>(n>1?n+' 处':'')+text).join(' · ');
  }
  return {widths,fit,metrics,shift,summary};
})();
