'use strict';
const TableMerge=(()=>{
  const bottom=m=>m.row+m.rowSpan-1,right=m=>m.col+m.colSpan-1;
  const intersects=(a,b)=>a.row<=bottom(b)&&a.col<=right(b)&&b.row<=bottom(a)&&b.col<=right(a);
  function valid(merges,rows,cols){
    if(merges==null)return true;
    if(!Array.isArray(merges))return false;
    const covered=new Set();
    for(const m of merges){
      if(!m||![m.row,m.col,m.rowSpan,m.colSpan].every(Number.isSafeInteger)||
        m.row<0||m.col<0||m.rowSpan<1||m.colSpan<1||m.rowSpan*m.colSpan<2||
        bottom(m)>=rows||right(m)>=cols)return false;
      for(let i=m.row;i<=bottom(m);i++)for(let j=m.col;j<=right(m);j++){
        const index=i*cols+j;
        if(covered.has(index))return false;
        covered.add(index);
      }
    }
    return true;
  }
  const contains=(m,i,j)=>m.row<=i&&i<=bottom(m)&&m.col<=j&&j<=right(m);
  const at=(n,i,j)=>n.merges?.find(m=>contains(m,i,j));
  // Expand an intersecting selection to whole existing merges, even if
  // the new bounds in turn intersect another merged rectangle.
  function region(n,i,j,y=i,x=j){
    let top=Math.min(i,y),left=Math.min(j,x),end=Math.max(i,y),last=Math.max(j,x);
    let changed;
    do{
      changed=false;
      for(const m of n.merges||[]){
        if(m.row>end||m.col>last||bottom(m)<top||right(m)<left)continue;
        if(m.row>=top&&m.col>=left&&bottom(m)<=end&&right(m)<=last)continue;
        top=Math.min(top,m.row);left=Math.min(left,m.col);
        end=Math.max(end,bottom(m));last=Math.max(last,right(m));changed=true;
      }
    }while(changed);
    return {row:top,col:left,rowSpan:end-top+1,colSpan:last-left+1};
  }
  function set(n,rect,merge){
    // Keep covered RichTextDocs intact so split brings them back.
    n.merges=(n.merges||[]).filter(m=>!intersects(m,rect));
    if(merge)n.merges.push({...rect});
  }
  function shift(n,key,index,delta){
    if(!n.merges)return;
    const span=key==='row'?'rowSpan':'colSpan';
    for(const m of n.merges){
      if(index<m[key]||delta>0&&index===m[key])m[key]+=delta;
      else if(index<m[key]+m[span])m[span]+=delta;
    }
    n.merges=n.merges.filter(m=>m.rowSpan*m.colSpan>1);
  }
  return {valid,contains,at,region,set,shift,intersects};
})();
