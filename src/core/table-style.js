'use strict';
// Cell colors live on the cell document, so insertions, deletions and transposition
// never require reindexing a coordinate map.
const TableStyle=(()=>{
  const presets={'apple-clean':'Apple 简洁','three-line':'学术三线表','theme-header':'主题色表头','zebra-data':'浅色斑马纹','compare-highlight':'强调对照表'};
  function stripes(n){return n.striped??['apple-clean','zebra-data'].includes(n.tableStyle||'apple-clean')}
  function transpose(n){
    const rows=n.rows;
    n.rows=rows[0].map((_,j)=>rows.map(row=>row[j]));
    for(const m of n.merges||[]){
      [m.row,m.col]=[m.col,m.row];
      [m.rowSpan,m.colSpan]=[m.colSpan,m.rowSpan];
    }
    // A highlighted row becomes a highlighted column, and vice versa.
    [n.highlightRows,n.highlightCols]=[n.highlightCols,n.highlightRows];
    delete n.rowHeightsPt;
    n.colAligns=rows.map((_,i)=>i?'center':'left');
    n.colWeights=rows.map(()=>1);
    TableLayout.fit(n);
  }
  function recolor(n,range,key,color){
    for(let i=range.row;i<range.row+range.rowSpan;i++)for(let j=range.col;j<range.col+range.colSpan;j++){
      const doc=n.rows[i][j];
      if(key)doc[key]=color;
      else {delete doc.cellInk;delete doc.cellFill}
    }
  }
  return {presets,stripes,transpose,recolor};
})();
