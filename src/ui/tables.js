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
  fitColumns:'一键自适应列宽',
  transpose:'转置行列',header:'表头行',highlight:'高亮此行',merge:'合并单元格',split:'拆分单元格',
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
    stripe:TableStyle.stripes(n),decimal:n.colAligns[j]==='decimal',compact:!!n.compact,normal:!n.compact,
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
  $('unlinkTable').hidden=!n?.dataSource;
  if(n?.type==='table'&&nodeEl(n)){
    syncTableStyle(n,nodeEl(n));
    updateTableButtons(n,nodeEl(n),$('tablePanel'));
    updateTableButtons(n,nodeEl(n),$('contextTable'));
    updateTableButtons(n,nodeEl(n),nodeEl(n));
  }
}
function shiftHighlights(n,row,delta){
  TableLayout.shift(n,row,delta);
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
  if(['normal','compact','fitColumns'].includes(action))HumanEdits.mark(n,'size');
  if(['highlight','left','center','right','decimal'].includes(action))HumanEdits.mark(n,'style');
  if(action==='transpose'){
    TableStyle.transpose(n);[i,j]=[j,i];
  }
  if(action==='fitColumns')TableLayout.fit(n);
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
    if(n.highlightCols)n.highlightCols=n.highlightCols.map(k=>k>=j?k+1:k);
    TableMerge.shift(n,'col',j,1);
    for(const row of n.rows)row.splice(j,0,rich());
    n.colWeights.splice(j,0,width);n.colAligns.splice(j,0,'center');
  }
  if(action==='delCol'){
    if(n.highlightCols)n.highlightCols=n.highlightCols.filter(k=>k!==j).map(k=>k>j?k-1:k);
    TableMerge.shift(n,'col',j,-1);
    for(const row of n.rows)row.splice(j,1);
    n.colWeights.splice(j,1);n.colAligns.splice(j,1);
  }
  if(action==='stripe')n.striped=!TableStyle.stripes(n);
  if(action==='header')n.hasHeaderRow=!n.hasHeaderRow;
  if(action==='compact'||action==='normal')n.compact=action==='compact';
  if(['left','center','right','decimal'].includes(action)){
    n.colAligns[j]=action;
    for(const row of n.rows)delete row[j].align;
  }
  if(n.rows.length>8&&['addRow','rowBefore'].includes(action))n.compact=true;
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
  HumanEdits.menu(menu,n);MaterialLibrary.menu(menu,'table',n);
  const parent=parentOf(n);
  if(parent){
    const cards=cardTargets();
    const action=cards.length>1&&cards.includes(parent)?'合并为一张便签':'拆分为独立便签';
    button(menu,'tableCardAction',action,action,()=>{
      menu.hidePopover();
      if(cards.length>1&&cards.includes(parent))LayoutTools.merge(cards);else LayoutTools.split(parent,n);
    }).disabled=!!parent.layoutLocked;
    const label=parent.layoutLocked?'解锁位置与比例':'锁定位置与比例';
    button(menu,'tableLockLayout',label,label,()=>{menu.hidePopover();LayoutTools.lock([parent],!parent.layoutLocked)});
  }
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
    if(picked.length>1&&picked.includes(parentOf(n)))return tableMenu(n,root,e.clientX,e.clientY);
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
        record('','编辑表格');HumanEdits.mark(n,'size');n.colWeights[j]=n.colWeights[j+1]=pair/2;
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
        if(ok){record('','编辑表格');HumanEdits.mark(n,'size');n.colWeights=weights;changed(pages[current])}
        else tableWidths(grid,n.colWeights);
      });
    };
  }
  tableWidths(grid,n.colWeights);
  for(let i=0;i<n.rows.length;i++){
    const bar=element(grid,'div','rowTrack editOnly');
    bar.title=(i?'第 '+(i+1)+' 行':'首行')+' · 拖动调整行高，双击复位';
    bar.onpointerdown=e=>{
      if(e.button||isLocked(n))return;
      const now=performance.now();
      if(now-(bar.lastTap??-Infinity)<370){
        e.preventDefault();e.stopPropagation();bar.lastTap=-Infinity;
        if(n.rowHeightsPt?.[i]!=null){
          record('','复位行高');HumanEdits.mark(n,'size');delete n.rowHeightsPt[i];paint(current);
        }
        return;
      }
      bar.lastTap=now;
      const heights=TableLayout.metrics(n).heights;
      const min=!i&&n.hasHeaderRow?22:18;
      const max=Math.max(min,n.rect.h-heights.reduce((sum,_,j)=>j===i?sum:sum+(n.rowHeightsPt?.[j]??(j===0&&n.hasHeaderRow?22:18)),0));
      const fixed={...n.rowHeightsPt};
      trackSheet(e,(_,dy)=>{
        bar.lastTap=-Infinity;bar.classList.add('held');
        fixed[i]=clamp(Math.round((heights[i]+dy)*2)/2,min,max);
        projectRows(grid,{...n,rowHeightsPt:fixed});
      },ok=>{
        bar.classList.remove('held');
        if(ok){record('','调整行高');HumanEdits.mark(n,'size');n.rowHeightsPt=fixed;paint(current)}
        else projectRows(grid,n);
      });
    };
  }
  projectRows(grid,n);
  bindTableRange(root,grid,n);
  const tools=element(grid,'div','tableActions editOnly');
  for(const [action,label] of [['fitColumns','自适应列宽'],['highlight','高亮'],['merge','合并'],['split','拆分'],['addRow','+ 行'],['delRow','− 行'],['addCol','+ 列'],['delCol','− 列']])tableButton(tools,action,n,label);
  button(tools,'','更多表格操作','···',e=>{ if(selected!==n)select(n);tableMenu(n,root,e.clientX,e.clientY) });
  updateTableButtons(n,root,root);
  tools.onmousedown=e=>e.preventDefault();
}
function bindTables(){
  const panel=$('tablePanel');
  bindTableStyle(panel);
  const mark=$('highlightRow');
  mark.dataset.action='highlight';mark.onclick=()=>editTable(selected,'highlight');
  for(const group of [['fitColumns'],['header','highlight'],['merge','split'],['rowBefore','addRow','delRow'],['colBefore','addCol','delCol'],['normal','compact'],['left','center','right'],['stripe','decimal']]){
    const row=element(panel,'div','tableCommands');
    for(const action of group){
      if(action==='highlight')row.append(mark);else tableButton(row,action,null,tableLabels[action]);
    }
  }
  $('verticalAlign').onchange=()=>{
    const card=owner,n=selected;
    if(!card||!['text','table'].includes(n?.type)||isLocked(n))return;
    const index=card.blocks.indexOf(n),mode=$('verticalAlign').value;
    record('','调整垂直对齐');HumanEdits.mark(n,'style');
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
    if(tab&&!e.shiftKey&&pos>=count*n.rows.length){
      e.preventDefault();e.stopPropagation();
      if(isLocked(n))return;
      if((n.rows.length+1)*count>10000)return message('表格已达一万格上限。');
      const last=n.rows.length;
      record('','末格添加行');
      n.rows.push(Array.from({length:count},()=>rich()));
      if(n.rows.length>8)n.compact=true;
      paint(current);
      focusTable(n,last,0);return;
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
  const tabular=parseTabular(text);
  const parsed=tabular||parseHtmlTable(html)||parseTableText(text);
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
    delete n.rowHeightsPt;
    if(n.merges)n.merges=[];
    n.rows.length=Math.min(n.rows.length,height);
    if(n.highlightRows)n.highlightRows=n.highlightRows.filter(i=>i<n.rows.length);
    if(n.highlightCols)n.highlightCols=n.highlightCols.filter(i=>i<width);
    for(const row of n.rows)row.length=Math.min(row.length,width);
    n.colWeights.length=n.colAligns.length=Math.min(n.colWeights.length,width);
  }
  while(n.colWeights.length<width){n.colWeights.push(1);n.colAligns.push('center')}
  while(n.rows.length<height)n.rows.push([]);
  for(const row of n.rows)while(row.length<n.colWeights.length)row.push(rich());
  rows.forEach((row,i)=>row.forEach((value,j)=>{
    n.rows[r+i][c+j]=pastedCell(value,!!tabular);
    if(aligns?.[j])n.colAligns[c+j]=aligns[j];
  }));

  TableLayout.fit(n);
  paint(current);focusTable(n,r,c);
  message('已粘贴 '+rows.length+' 行 × '+cols+' 列');
  return true;
}

function syncTableStyle(n,root){
  const {i,j}=tableTarget(n,root),d=n.rows[i]?.[j];
  for(const b of $('tablePanel').querySelectorAll('[data-preset-table]')){
    if(!(b instanceof HTMLButtonElement))continue;
    b.setAttribute('aria-pressed',String((n.tableStyle||'apple-clean')===b.dataset.presetTable));
    b.disabled=isLocked(n);
  }
  for(const input of $('tablePanel').querySelectorAll('input[type=color]')){
    if(!(input instanceof HTMLInputElement))continue;
    input.disabled=isLocked(n);
    input.value=d?.[input.dataset.colorKey||'cellFill']||(input.dataset.colorKey==='cellFill'?'#E2EFFF':'#1D1D1F');
  }
}
function bindTableStyle(panel){
  const strip=element(panel,'div','tableLooks');
  const tableSelection=()=>selected?.type==='table'&&!isLocked(selected)?selected:null;
  for(const [id,title] of Object.entries(TableStyle.presets)){
    const b=button(strip,'',title,'',()=>{
      const n=tableSelection();if(!n)return;
      const {i,j}=tableTarget(n,nodeEl(n));
      record('','表格样式');HumanEdits.mark(n,'style');
      n.tableStyle=id;delete n.striped;
      paint(current);focusTable(n,i,j);
    });
    b.dataset.presetTable=id;
    b.setAttribute('aria-label',title);
    const sample=element(b,'span','tablePreview');sample.dataset.skin=id;
    sample.dataset.stripe=String(TableStyle.stripes({tableStyle:id}));
    for(let i=0;i<9;i++)element(sample,'i','cell '+(i<3?'tableHead':i>=6?'stripedCell tableLast':''));
    const preview=enabled=>{
      const n=tableSelection();if(!n)return;
      const grid=nodeEl(n)?.querySelector('.tableGrid');
      if(!grid)return;
      grid.dataset.skin=enabled?id:n.tableStyle||'apple-clean';
      grid.dataset.stripe=String(TableStyle.stripes(enabled?{tableStyle:id}:n));
    };
    b.onpointerenter=()=>preview(true);b.onpointerleave=()=>preview(false);
  }
  function change(key='',color=''){
    const n=tableSelection();if(!n)return;
    const {range,i,j}=tableTarget(n,nodeEl(n));
    record('','设置单元格颜色');HumanEdits.mark(n,'style');
    TableStyle.recolor(n,range,key,color);
    paint(current);
    const root=nodeEl(n);
    root.row=i;root.col=j;
    root.selectionRange=range;
    for(const el of root.querySelectorAll('.cell')){
      el.classList.toggle('tablePicked',TableMerge.contains(range,+el.dataset.row,+el.dataset.col));
    }
    syncBlockPanel();
  }
  const colors=element(panel,'div','cellColors');
  for(const [key,label] of [['cellFill','底色'],['cellInk','字色']]){
    const input=element(element(colors,'label','',label),'input');
    input.type='color';input.dataset.colorKey=key;input.title='选中单元格'+label;
    input.onchange=()=>change(key,input.value);
  }
  button(colors,'','恢复表格默认色','复位',()=>change());
}
