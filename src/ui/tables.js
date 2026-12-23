'use strict';
function focusTable(n,i=0,j=0){
  const anchor=TableMerge.at(n,i,j);
  const cell=nodeEl(n)?.querySelector('[data-row="'+(anchor?.row??i)+'"][data-col="'+(anchor?.col??j)+'"]');
  if(!cell)return;
  cell.focus({preventScroll:true});
  restore([0,units(docOf(cell)).length]);
}
function tableBlock(parent,n,r){return drawTable(parent,n,r,field,attachTable)}
const tableLabels={
  header:'表头行',highlight:'高亮此行',merge:'合并单元格',split:'拆分单元格',
  rowBefore:'上方插行',addRow:'下方插行',delRow:'删除此行',
  colBefore:'左侧插列',addCol:'右侧插列',delCol:'删除此列',
  stripe:'柔和斑马纹',decimal:'小数点 / ± 对齐',normal:'标准行高',compact:'紧凑行高',left:'列左对齐',center:'列居中',right:'列右对齐'
};
function tableTarget(n,root){
  const i=root.row??0,j=root.col??0;
  const range=root.selectionRange||TableMerge.region(n,i,j);
  const merged=TableMerge.at(n,i,j);
  const single=merged&&range.rowSpan===merged.rowSpan&&range.colSpan===merged.colSpan;
  return {i,j,range,merged,state:{
    header:n.hasHeaderRow,highlight:!!n.highlightRows?.includes(i),
    stripe:!!n.striped,decimal:n.colAligns[j]==='decimal',compact:!!n.compact,normal:!n.compact,
    left:n.colAligns[j]==='left',center:n.colAligns[j]==='center',right:n.colAligns[j]==='right'
  },disabled:{
    merge:range.rowSpan*range.colSpan===1||single,
    split:!single,delRow:n.rows.length===1,delCol:n.colWeights.length===1
  }};
}
function updateTableButtons(n,root,container){
  const {state,disabled}=tableTarget(n,root);
  for(const b of container.querySelectorAll('[data-action]')){
    const a=b.dataset.action;
    b.disabled=!!disabled[a]||isLocked(n);
    if(a in state)b.setAttribute('aria-pressed',String(state[a]));
  }
}
function syncBlockPanel(){
  const n=selected;
  $('alignBlock').hidden=!owner||!['text','table'].includes(n?.type);
  if(!$('alignBlock').hidden){
    $('verticalAlign').value=n.verticalAlign??(!project.theme.surface?(n.type==='table'||nodeEl(n)?.classList.contains('top')?'top':'middle'):'auto');
    $('verticalAlign').disabled=isLocked(n);
  }
  if(n?.type==='table'&&nodeEl(n)){
    updateTableButtons(n,nodeEl(n),$('tablePanel'));
    updateTableButtons(n,nodeEl(n),$('contextTable'));
    updateTableButtons(n,nodeEl(n),nodeEl(n));
  }
}
function shiftHighlights(n,row,delta){
  if(!n.highlightRows)return;
  n.highlightRows=n.highlightRows.filter(i=>i!==row||delta>0).map(i=>i>=row?i+delta:i);
}
function editTable(n,action){
  if(n?.type!=='table'||isLocked(n)||!nodeEl(n))return;
  const target=tableTarget(n,nodeEl(n));
  if(target.disabled[action])return;
  const {range,merged}=target;
  let {i,j}=target;
  const count=n.colWeights.length;
  if(['normal','compact','left','center','right','decimal'].includes(action)&&target.state[action])return;
  record('',tableLabels[action]);
  if(action==='highlight'){
    const marked=new Set(n.highlightRows);
    if(marked.has(i))marked.delete(i);else marked.add(i);
    n.highlightRows=[...marked].sort((a,b)=>a-b);
  }
  if(action==='addRow'||action==='rowBefore'){
    if(action==='addRow')i+=merged?.rowSpan??1;
    TableMerge.shift(n,'row',i,1);
    n.rows.splice(i,0,Array.from({length:count},()=>rich()));
    shiftHighlights(n,i,1);
  }
  if(action==='delRow'){
    TableMerge.shift(n,'row',i,-1);n.rows.splice(i,1);shiftHighlights(n,i,-1);
  }
  if(action==='addCol'||action==='colBefore'){
    const width=n.colWeights[j];
    if(action==='addCol')j+=merged?.colSpan??1;
    TableMerge.shift(n,'col',j,1);
    for(const row of n.rows)row.splice(j,0,rich());
    n.colWeights.splice(j,0,width);n.colAligns.splice(j,0,'center');
  }
  if(action==='delCol'){
    TableMerge.shift(n,'col',j,-1);
    for(const row of n.rows)row.splice(j,1);
    n.colWeights.splice(j,1);n.colAligns.splice(j,1);
  }
  if(action==='stripe')n.striped=!n.striped;
  if(action==='header')n.hasHeaderRow=!n.hasHeaderRow;
  if(action==='compact'||action==='normal')n.compact=action==='compact';
  if(['left','center','right','decimal'].includes(action)){
    n.colAligns[j]=action;
    for(const row of n.rows)delete row[j].align;
  }
  if(action==='merge'||action==='split'){
    TableMerge.set(n,range,action==='merge');
    i=range.row;j=range.col;
    if(action==='merge')message('合并区域显示左上格内容，拆分可恢复其他单元格。',2500);
  }
  paint(current);
  focusTable(n,Math.min(n.rows.length-1,i),Math.min(n.colWeights.length-1,j));
}
function tableButton(container,action,n,label){
  const title=tableLabels[action];
  const b=button(container,'',title,label||title,()=>editTable(n||selected,action));
  b.dataset.action=action;
  return b;
}
function tableMenu(n,root,x,y){
  const menu=$('smartMenu');
  if(menu.matches(':popover-open'))menu.hidePopover();
  menu.replaceChildren();
  MaterialLibrary.menu(menu,'table',n);
  for(const action of Object.keys(tableLabels)){
    const btn=tableButton(menu,action,n);
    btn.addEventListener('click',()=>menu.hidePopover());
  }
  if(!Free.node(n))button(menu,'','转为自由浮动','转为自由浮动',()=>{
    menu.hidePopover();select(n);Free.float();
  });
  else Free.menu(menu,n);
  updateTableButtons(n,root,menu);
  menu.showPopover();
  menu.style.left=clamp(x,6,innerWidth-menu.offsetWidth-6)+'px';
  menu.style.top=clamp(y,6,innerHeight-menu.offsetHeight-6)+'px';
}
function bindTableRange(root,grid,n){
  const cellOf=el=>el?.closest('.cell');
  function selectRange(range){
    root.selectionRange=range;
    for(const el of grid.querySelectorAll('.cell')){
      el.classList.toggle('tablePicked',!!range&&TableMerge.contains(range,+el.dataset.row,+el.dataset.col));
    }
    updateTableButtons(n,root,root);
    if(n===selected)syncBlockPanel();
  }
  grid.onpointerdown=e=>{
    const cell=cellOf(e.target);
    if(!cell||preview||isLocked(n)||eventElement(e).closest('.math'))return;
    if(e.button===2&&cell.classList.contains('tablePicked'))e.preventDefault();
    if(e.button!==0||e.ctrlKey||e.metaKey)return;
    const i=+cell.dataset.row,j=+cell.dataset.col;
    if(e.shiftKey&&n===selected){
      e.preventDefault();selectRange(TableMerge.region(n,root.row??0,root.col??0,i,j));return;
    }
    if(root.selectionRange)selectRange(null);
    let last=cell;
    function move(event){
      if(event.pointerId!==e.pointerId)return;
      const over=cellOf(document.elementFromPoint(event.clientX,event.clientY));
      if(!over||last===over||!grid.contains(over))return;
      last=over;
      getSelection()?.removeAllRanges();
      selectRange(over===cell?null:TableMerge.region(n,i,j,+over.dataset.row,+over.dataset.col));
    }
    function stop(event){
      if(event.pointerId!==e.pointerId)return;
      if(root.selectionRange)getSelection()?.removeAllRanges();
      document.removeEventListener('pointermove',move,true);
      document.removeEventListener('pointerup',stop,true);
      document.removeEventListener('pointercancel',stop,true);
    }
    document.addEventListener('pointermove',move,true);
    document.addEventListener('pointerup',stop,true);
    document.addEventListener('pointercancel',stop,true);
  };
  grid.oncontextmenu=e=>{
    const cell=cellOf(e.target);
    if(!cell||preview||isLocked(n))return;
    e.preventDefault();e.stopPropagation();
    const i=+cell.dataset.row,j=+cell.dataset.col;
    if(!root.selectionRange||!TableMerge.contains(root.selectionRange,i,j)){
      focusTable(n,i,j);selectRange(null);
    }
    if(selected!==n)select(n);
    tableMenu(n,root,e.clientX,e.clientY);
  };
  grid.addEventListener('focusin',e=>{
    if(cellOf(e.target)&&root.selectionRange)selectRange(null);
  });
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

  bindTableRange(root,grid,n);
  const tools=element(grid,'div','tableActions editOnly');
  for(const [action,label] of [['highlight','高亮'],['merge','合并'],['split','拆分'],['addRow','+ 行'],['delRow','− 行'],['addCol','+ 列'],['delCol','− 列']])tableButton(tools,action,n,label);
  button(tools,'','更多表格操作','···',e=>{ if(selected!==n)select(n);tableMenu(n,root,e.clientX,e.clientY) });
  updateTableButtons(n,root,root);
  tools.onmousedown=e=>e.preventDefault();
}
function bindTables(){
  const panel=$('tablePanel');
  const mark=$('highlightRow');
  mark.dataset.action='highlight';mark.onclick=()=>editTable(selected,'highlight');
  for(const group of [['header','highlight'],['merge','split'],['rowBefore','addRow','delRow'],['colBefore','addCol','delCol'],['normal','compact'],['left','center','right'],['stripe','decimal']]){
    const row=element(panel,'div','tableCommands');
    for(const action of group){
      if(action==='highlight')row.append(mark);else tableButton(row,action,null,tableLabels[action]);
    }
  }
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
    let pos=i*count+j+delta;
    while(pos>=0&&pos<count*n.rows.length){
      const row=Math.floor(pos/count),col=pos%count,hit=TableMerge.at(n,row,col);
      if(!hit||(tab?hit.row===row&&hit.col===col:hit.row!==i||hit.col!==j))break;
      pos+=delta;
    }
    if(pos<0||pos>=count*n.rows.length)return;
    e.preventDefault();e.stopPropagation();
    focusTable(n,Math.floor(pos/count),pos%count);
  });
}

function pasteTable(text,html=''){
  const table=selected?.type==='table'?selected:null;
  const card=owner||selected;
  if(!table||isLocked(card)||isLocked(table))return false;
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
  if(n.merges)TableMerge.set(n,{row:r,col:c,rowSpan:rows.length,colSpan:cols},false);
  if(!r&&!c&&n.rows.every(row=>row.every(cell=>!plain(cell)))){
    if(n.merges)n.merges=[];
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
