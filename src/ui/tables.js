'use strict';
function focusTable(n,i=0,j=0){
  const cell=nodeEl(n)?.querySelector('[data-row="'+i+'"][data-col="'+j+'"]');
  if(!cell)return;
  cell.focus({preventScroll:true});
  restore([0,units(docOf(cell)).length]);
}
function tableBlock(parent,n,r){return drawTable(parent,n,r,field,attachTable)}
function attachTable(root,grid,n,count){
  for(let j=0;j<count-1;j++){
    const grip=element(grid,'div','tableGrip editOnly');
    grip.title='调整列宽 · 双击均分';
    grip.onpointerdown=e=>{
      if(e.button||isLocked(n))return;
      const weights=n.colWeights.slice(),sum=weights.reduce((a,b)=>a+b),pair=weights[j]+weights[j+1];
      const min=Math.min(pair*.35,36*sum/n.rect.w);
      const now=performance.now();
      if(now-(grip.lastTap??-Infinity)<390){
        e.preventDefault();e.stopPropagation();
        record('','编辑表格');n.colWeights[j]=n.colWeights[j+1]=pair/2;
        tableWidths(grid,n.colWeights);changed(pages[current]);grip.lastTap=-Infinity;
        return;
      }
      grip.lastTap=now;
      trackSheet(e,dx=>{
        grip.lastTap=-Infinity;
        weights[j]=clamp(n.colWeights[j]+dx*sum/n.rect.w,min,pair-min);
        weights[j+1]=pair-weights[j];
        tableWidths(grid,weights);
      },ok=>{
        if(ok){record('','编辑表格');n.colWeights=weights;changed(pages[current])}
        else tableWidths(grid,n.colWeights);
      });
    };
  }
  tableWidths(grid,n.colWeights);
  const tools=element(grid,'div','tableActions editOnly');
  for(const [action,label] of [['addRow','＋ 行'],['delRow','− 行'],['addCol','＋ 列'],['delCol','− 列'],['header','表头'],['compact','紧凑']]){
    const b=button(tools,'',label,label,()=>{
      if(isLocked(n))return;
      let i=root.row||0,j=root.col||0;
      record('','编辑表格');
      if(action==='addRow')n.rows.splice(++i,0,Array.from({length:count},()=>rich()));
      if(action==='delRow')n.rows.splice(i,1);
      if(action==='addCol'){
        j++;
        for(const row of n.rows)row.splice(j,0,rich());
        n.colWeights.splice(j,0,n.colWeights[j-1]);n.colAligns.splice(j,0,'center');
      }
      if(action==='delCol'){
        for(const row of n.rows)row.splice(j,1);
        n.colWeights.splice(j,1);n.colAligns.splice(j,1);
      }
      if(action==='header')n.hasHeaderRow=!n.hasHeaderRow;
      if(action==='compact')n.compact=!n.compact;
      paint(current);
      focusTable(n,Math.min(n.rows.length-1,i),Math.min(n.colWeights.length-1,j));
    });
    b.dataset.action=action;
    if(action==='header'||action==='compact')b.setAttribute('aria-pressed',String(action==='header'?n.hasHeaderRow:!!n.compact));
    b.disabled=action==='delRow'&&n.rows.length===1||action==='delCol'&&count===1;
  }
  tools.onmousedown=e=>e.preventDefault();
}
function bindTables(){
  $('deck').addEventListener('keydown',e=>{
    if(!eventElement(e).matches('.cell')||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    const el=eventElement(e),n=byCard(el),i=Number(el.dataset.row),j=Number(el.dataset.col),count=n.colWeights.length;
    const tab=e.key==='Tab';
    if(e.shiftKey&&!tab)return;
    const delta=tab?(e.shiftKey?-1:1):({ArrowUp:-count,ArrowDown:count,ArrowRight:1,ArrowLeft:-1})[e.key];
    if(!delta)return;
    remember();
    if(rangeAt[0]===rangeAt[1]){
      if(e.key==='ArrowLeft'&&rangeAt[1]>0)return;
      if(e.key==='ArrowRight'&&rangeAt[0]<units(docOf(el)).length)return;
    }
    const pos=i*count+j+delta;
    if(pos<0||pos>=count*n.rows.length)return;
    e.preventDefault();e.stopPropagation();
    focusTable(n,Math.floor(pos/count),pos%count);
  });
}

function pasteTable(text,html=''){
  const table=selected?.type==='table'?selected:null;
  const card=owner||selected;
  if(!table||card?.type!=='card'||isLocked(card)||isLocked(table))return false;
  const parsed=parseHtmlTable(html)||parseTableText(text);
  if(!parsed)return false;
  const {rows,aligns}=parsed;
  const cols=rows.reduce((m,row)=>Math.max(m,row.length),0);
  const root=table&&nodeEl(table);
  const r=root?.row||0,c=root?.col||0;
  const height=r+rows.length,width=c+cols;
  if(height*width>10000){message('粘贴区域超过一万格，请分段粘贴。');return true}
  const n=table;
  record('','编辑表格');
  if(!r&&!c&&n.rows.every(row=>row.every(cell=>!plain(cell)))){
    n.rows.length=Math.min(n.rows.length,height);
    for(const row of n.rows)row.length=Math.min(row.length,width);
    n.colWeights.length=n.colAligns.length=Math.min(n.colWeights.length,width);
  }
  while(n.colWeights.length<width){n.colWeights.push(1);n.colAligns.push('center')}
  while(n.rows.length<height)n.rows.push([]);
  for(const row of n.rows)while(row.length<n.colWeights.length)row.push(rich());
  rows.forEach((row,i)=>row.forEach((value,j)=>{
    n.rows[r+i][c+j]={blocks:value.split('\n').map(line=>rich(line).blocks[0])};
    if(aligns?.[j])n.colAligns[c+j]=aligns[j];
  }));
  
  paint(current);focusTable(n,r,c);
  message('已粘贴 '+rows.length+' 行 × '+cols+' 列');
  return true;
}
