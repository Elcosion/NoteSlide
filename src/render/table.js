'use strict';
function makeTable(node,rows=4,cols=3){
  return {...node,type:'table',verticalAlign:'auto',hasHeaderRow:true,fontSizePt:12.5,compact:false,
    colWeights:Array(cols).fill(1),colAligns:Array.from({length:cols},(_,i)=>i?'center':'left'),
    rows:Array.from({length:rows},()=>Array.from({length:cols},()=>rich()))};
}
function validTable(n,validText){
  const cols=n.colWeights?.length;
  if(!Array.isArray(n.colWeights)||!cols||!Array.isArray(n.rows)||!n.rows.length||
    !Array.isArray(n.colAligns)||n.colAligns.length!==cols||typeof n.hasHeaderRow!=='boolean')return false;
  if(!n.colWeights.every(w=>Number.isFinite(w)&&w>0)||!Number.isFinite(n.colWeights.reduce((a,b)=>a+b))||
    !n.colAligns.every(a=>['left','center','right','decimal'].includes(a))||
    (n.fontSizePt!=null&&(!Number.isFinite(n.fontSizePt)||n.fontSizePt<=0||n.fontSizePt>1000)))return false;
  if(n.striped!=null&&typeof n.striped!=='boolean'||n.compact!=null&&typeof n.compact!=='boolean')return false;
  if(n.highlightRows!=null&&(!Array.isArray(n.highlightRows)||
    !n.highlightRows.every(i=>Number.isInteger(i)&&i>=0&&i<n.rows.length)))return false;
  if(n.merges!=null&&!TableMerge.valid(n.merges,n.rows.length,cols))return false;
  if(n.verticalAlign!=null&&!['auto','top','middle','bottom'].includes(n.verticalAlign))return false;
  for(const row of n.rows){
    if(!Array.isArray(row)||row.length!==cols)return false;
    row.forEach(validText);
  }
  return true;
}
function tableWidths(grid,weights){
  grid.style.gridTemplateColumns=weights.map(w=>'minmax(0,'+w+'fr)').join(' ');
  const total=weights.reduce((a,b)=>a+b,0);
  let sum=0;
  grid.querySelectorAll('.columnTrack').forEach((g,j)=>g.style.left=100*(sum+=weights[j])/total+'%');
}
function drawTable(parent,n,r,field,attach){
  const root=box(parent,'dataTable',r);
  const grid=element(root,'div','tableGrid');
  grid.classList.toggle('compact',!!n.compact);
  grid.style.setProperty('--table-rows',String(n.rows.length));
  grid.style.height='min(100%, '+(n.compact?27:36)*n.rows.length+'pt)';
  grid.style.gridTemplateRows='repeat('+n.rows.length+',minmax(0,1fr))';
  const count=n.colWeights.length,highlighted=new Set(n.highlightRows);
  n.rows.forEach((row,i)=>row.forEach((_doc,j)=>{
    const span=TableMerge.at(n,i,j);
    if(span&&(span.row!==i||span.col!==j))return;
    const rowSpan=span?.rowSpan||1,colSpan=span?.colSpan||1;
    const head=!i&&n.hasHeaderRow;
    const decimal=n.colAligns[j]==='decimal';
    const el=field(grid,row,j,'第 '+(i+1)+' 行第 '+(j+1)+' 列',[0,0,0,0],n.fontSizePt||12.5,
      head?ink:bodyInk,head,decimal?'center':n.colAligns[j],head?'cell tableHead':'cell');
    el.dataset.row=i;el.dataset.col=j;
    el.style.gridRow=(i+1)+' / span '+rowSpan;
    el.style.gridColumn=(j+1)+' / span '+colSpan;
    if(!head&&decimal&&colSpan===1)el.classList.add('decimalCell');
    if(!head&&n.striped&&i%2===(n.hasHeaderRow?0:1))el.classList.add('stripedCell');
    if(colSpan>1)el.classList.add('tableSpanned');
    if(highlighted.has(i))el.classList.add('rowEmphasis');
    if(j+colSpan===count)el.classList.add('endCell');
    if(i+rowSpan===n.rows.length)el.classList.add('tableLast');
    el.dataset.placeholder=head?'列 '+(j+1):'';
    el.removeAttribute('data-box');
    for(const k of ['top','left','width','height'])el.style.removeProperty(k);
    el.onfocus=()=>{root.row=i;root.col=j};
  }));
  attach(root,grid,n,count);
  return root;
}

function alignTableNumbers(cells){
  // Measure actual glyph geometry after AutoFit, including bold and mixed runs.
  // Divide out the stage transform, keeping exports independent of editor zoom.
  const groups=new Map();
  const range=document.createRange();
  for(const el of cells){
    const p=el.firstElementChild;
    if(!p||p.nextElementSibling||el.querySelector('.math')||
       ['bullet','number'].includes(p.dataset.list||el.dataset.list))continue;
    const cut=TableNumbers.split(p.textContent);
    if(cut===null)continue;
    const col=el.dataset.col,grid=el.parentElement;
    const width=parseFloat(getComputedStyle(p).width);
    const scale=p.getBoundingClientRect().width/width;
    if(!(width>0&&scale>0))continue;
    range.selectNodeContents(p);
    const total=range.getBoundingClientRect().width/scale;
    const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
    let node=walker.nextNode(),pos=cut;
    while(node instanceof Text&&pos>node.length){pos-=node.length;node=walker.nextNode()}
    if(!node)continue;
    range.setEnd(node,pos);
    const left=cut?range.getBoundingClientRect().width/scale:0;
    if(!groups.has(grid))groups.set(grid,new Map());
    const cols=groups.get(grid);
    if(!cols.has(col))cols.set(col,[]);
    cols.get(col).push({el,left,right:total-left,width:width-.25});
  }
  for(const cols of groups.values())for(const cells of cols.values()){
    const insets=TableNumbers.offsets(cells);
    cells.forEach(({el},i)=>{
      el.classList.toggle('numberAligned',!!insets);
      if(insets)el.style.setProperty('--number-inset',insets[i]+'px');
    });
  }
}
