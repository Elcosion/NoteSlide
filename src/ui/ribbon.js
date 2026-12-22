'use strict';
function pageLabel(i,doc=project){
  const backup=!!doc.slides[i]?.isBackup;
  let n=0;
  for(let j=0;j<=i;j++)if(!!doc.slides[j].isBackup===backup)n++;
  return (backup?'B':'')+n;
}
function numberThumb(parent,s,i,doc=project){
  parent.classList.toggle('backup',!!s.isBackup);
  const badge=parent.querySelector('.thumbHead b');
  badge.textContent=pageLabel(i,doc).padStart(2,'0');
  badge.title=s.isBackup?'备用页':'正文页';
}
function setBackup(indices,value){
  const items=indices.map(i=>project.slides[i]).filter(Boolean);
  if(!items.some(s=>!!s.isBackup!==value))return;
  record('',value?'设为备用页':'恢复为正文页');
  for(const s of items){if(value)s.isBackup=true;else delete s.isBackup}
  for(const [i,page] of pages.entries()){
    const s=project.slides[i];
    numberThumb(thumbs[i].closest('.thumb'),s,i);
    if(page.deferred)continue;
    renderFooter(page,s,i);
    drawProgress(page,s,project);changed(page,0);
  }
  $('backup').checked=!!slide().isBackup;
  updatePDFSwitch();
}
function ThemeSlotDots(container,set){
  container.classList.add('themeSlots');
  for(let i=0;i<6;i++){
    const b=button(container,'','','',()=>set(i));
    b.dataset.slot=i;
  }
  container.update=slot=>{
    project.theme.palette.forEach((color,i)=>{
      const b=container.children[i];
      if(color!==b.dataset.color){
        b.style.background=color;b.dataset.color=color;
        b.title='主题色 '+(i+1)+' · '+color;b.setAttribute('aria-label',b.title);
      }
      b.setAttribute('aria-pressed',String(i===slot));
    });
  };
}
// Keep the export decision local to the open document. Switching tabs or
// opening a new file must not apply the previous file's backup selection.
const printWithBackups=new WeakSet();
function pdfIncludesBackup(){return printWithBackups.has(project)}
function updatePDFSwitch(on=pdfIncludesBackup()){
  const toggle=$('pdfBackup'),n=project.slides.filter(s=>s.isBackup).length,total=project.slides.length;
  if(n&&on)printWithBackups.add(project);else printWithBackups.delete(project);
  toggle.hidden=!n;
  toggle.setAttribute('aria-pressed',String(!!n&&on));
  toggle.title=on?'当前：导出全部 '+total+' 页（点击切换仅正文）':
    '当前：仅导出正文 '+(total-n)+' 页（点击切换含 '+n+' 张备用页）';
  toggle.setAttribute('aria-label',toggle.title);
}
function bindRibbon(){
  bindDrawers();
  $('pdfBackup').onclick=()=>updatePDFSwitch(!pdfIncludesBackup());
  const ribbon=$('ribbon'),tools=$('tools'),more=$('moreFormat'),panel=$('morePanel');
  const controls=Array.from(tools.children).filter(el=>el!==more&&el!==panel);
  const batches=['[data-list],#spacing','[data-mark=underline],[data-mark=sup],[data-mark=sub]','[data-align]','#resetSize,#decrease,#increase','#symbolsBtn,#formula','[data-mark],#textColor','#size','#painter','#fontChoice'];
  // Cache thresholds per density. During a rail animation only move controls
  // when a complete group crosses a breakpoint, never on every animation frame.
  const widths=new Map();
  function arrange(count){
    let sep=true;
    const hidden=count?batches.slice(0,count).join(','):null;
    for(const c of controls){
      if(hidden&&c.matches(hidden)){panel.append(c);continue}
      const divider=c.tagName==='I';
      if(divider&&c instanceof HTMLElement)c.hidden=sep;
      sep=divider;
      tools.insertBefore(c,more);
    }
    more.hidden=!count;
  }
  let adaptedCount;
  function adapt(){
    const room=ribbon.clientWidth-16;
    if(room<=0)return;
    const compact=room<720;
    ribbon.classList.toggle('compact',compact);
    let limits=widths.get(compact);
    if(!limits){limits=[];widths.set(compact,limits)}
    let count=0;
    while(count<=batches.length){
      if(limits[count]==null){
        arrange(count);
        limits[count]=tools.offsetWidth;
        adaptedCount=count;
      }
      if(limits[count]<=room||count===batches.length)break;
      count++;
    }
    if(count!==adaptedCount){
      if(panel.matches(':popover-open'))panel.hidePopover();
      arrange(count);adaptedCount=count;
    }
  }
  more.addEventListener('click',()=>{
    const box=more.getBoundingClientRect();
    panel.style.right=Math.max(4,innerWidth-box.right)+'px';panel.style.top=box.bottom+5+'px';
  });
  $('fileMenu').addEventListener('click',()=>{
    const box=$('fileMenu').getBoundingClientRect();
    $('filePanel').style.left=box.left+'px';$('filePanel').style.top=box.bottom+6+'px';
  });
  const observer=new ResizeObserver(adapt);
  observer.observe(ribbon);
  adapt();
  $('backup').onchange=e=>setBackup([current],eventChecked(e));
}
