'use strict';
function focusTable(n,i=0,j=0){
  const cell=nodeEl(n)?.querySelector('[data-row="'+i+'"][data-col="'+j+'"]');
  if(!cell)return;
  cell.focus({preventScroll:true});
  restore([0,units(docOf(cell)).length]);
}
function tableBlock(parent,n,r){return drawTable(parent,n,r,field,attachTable)}
function syncBlockPanel(){
  const n=selected;
  $('alignBlock').hidden=!owner||!['text','table'].includes(n?.type);
  if($('alignBlock').hidden)return;
  const table=n.type==='table',el=nodeEl(n),row=el?.row??0;
  $('verticalAlign').value=n.verticalAlign??(!project.theme.surface?(table||el?.classList.contains('top')?'top':'middle'):'auto');
  $('verticalAlign').disabled=isLocked(n);
  $('highlightRow').hidden=!table;
  if(!table)return;
  const on=String(!!n.highlightRows?.includes(row));
  $('highlightRow').disabled=isLocked(n);
  $('highlightRow').setAttribute('aria-pressed',on);
  el?.querySelector('[data-action=highlight]')?.setAttribute('aria-pressed',on);
}
function highlightTableRow(n){
  if(n?.type!=='table'||isLocked(n))return;
  const el=nodeEl(n),i=el.row??0,j=el.col??0;
  const marked=new Set(n.highlightRows);
  record('','高亮表格行');
  if(marked.has(i))marked.delete(i);else marked.add(i);
  n.highlightRows=[...marked].sort((a,b)=>a-b);
  paint(current);
  focusTable(n,i,j);
}
function shiftHighlights(n,row,delta){
  if(!n.highlightRows)return;
  n.highlightRows=n.highlightRows.filter(i=>i!==row||delta>0).map(i=>i>=row?i+delta:i);
}
function attachTable(root,grid,n,count){
  for(let j=0;j<count-1;j++){
    const track=element(grid,'div','columnTrack editOnly');
    const grip=element(track,'div','tableGrip');
    grip.tabIndex=0;
    grip.setAttribute('role','separator');
    grip.setAttribute('aria-orientation','vertical');
    grip.setAttribute('aria-label','第 '+(j+1)+' 列宽度 · 双击均分');
    function follow(e){
      if(dragging||e.pointerType==='touch')return;
      const rect=track.getBoundingClientRect();
      const pad=Math.min(rect.height/2,18);
      if(rect.height)grip.style.top=100*clamp(e.clientY-rect.top,pad,rect.height-pad)/rect.height+'%';
    }
    track.onpointerenter=track.onpointermove=follow;
    track.onpointerleave=()=>{if(!dragging)grip.style.top=''};
    grip.onfocus=()=>grip.style.top='';
    track.onpointerdown=e=>{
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
      const y=grip.style.top;
      trackSheet(e,dx=>{
        grip.lastTap=-Infinity;
        grip.style.top=y;grip.classList.add('held');
        weights[j]=clamp(n.colWeights[j]+dx*sum/n.rect.w,min,pair-min);
        weights[j+1]=pair-weights[j];
        tableWidths(grid,weights);
        grip.dataset.ratio=Math.round(weights[j]/sum*100)+'%';
      },ok=>{
        grip.classList.remove('held');grip.style.top='';delete grip.dataset.ratio;
        if(ok){record('','编辑表格');n.colWeights=weights;changed(pages[current])}
        else tableWidths(grid,n.colWeights);
      });
    };
  }
  tableWidths(grid,n.colWeights);
  const tools=element(grid,'div','tableActions editOnly');
  for(const [action,label] of [['highlight','高亮此行'],['addRow','＋ 行'],['delRow','− 行'],['addCol','＋ 列'],['delCol','− 列'],['header','表头'],['compact','紧凑']]){
    const b=button(tools,'',label,label,()=>{
      if(isLocked(n))return;
      if(action==='highlight')return highlightTableRow(n);
      let i=root.row||0,j=root.col||0;
      record('','编辑表格');
      if(action==='addRow'){
        n.rows.splice(++i,0,Array.from({length:count},()=>rich()));
        shiftHighlights(n,i,1);
      }
      if(action==='delRow'){n.rows.splice(i,1);shiftHighlights(n,i,-1)}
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
    if(action==='highlight')b.setAttribute('aria-pressed',String(!!n.highlightRows?.includes(0)));
    if(action==='header'||action==='compact')b.setAttribute('aria-pressed',String(action==='header'?n.hasHeaderRow:!!n.compact));
    b.disabled=action==='delRow'&&n.rows.length===1||action==='delCol'&&count===1;
  }
  tools.onmousedown=e=>e.preventDefault();
}
function bindTables(){
  $('highlightRow').onclick=()=>highlightTableRow(selected);
  $('verticalAlign').onchange=()=>{
    const card=owner,n=selected;
    if(!card||!['text','table'].includes(n?.type)||isLocked(n))return;
    const index=card.blocks.indexOf(n),mode=$('verticalAlign').value;
    record('','调整垂直对齐');
    for(const c of Object.values(slide().cards)){
      if(c!==card&&(!card.syncGroupId||c.syncGroupId!==card.syncGroupId))continue;
      const match=c.blocks[index];
      if(match?.type===n.type&&!isLocked(match))match.verticalAlign=mode;
    }
    const el=nodeEl(n),i=el.row,j=el.col;
    paint(current);AutoFit.flush(pages[current]);
    if(n.type==='table')focusTable(n,i,j);
  };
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
    if(n.highlightRows)n.highlightRows=n.highlightRows.filter(i=>i<n.rows.length);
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
