'use strict';
// Keep the content complete in the editor, thumbnails and printable sheet.
// Only presentation clones project a reveal state onto this sequence.
const Reveal=(()=>{
  const cards=s=>Object.values(s.cards).sort((a,b)=>
    Number(a.variant==='banner')-Number(b.variant==='banner')||
    a.rect.y-b.rect.y||a.rect.x-b.rect.x);
  function steps(s){
    return s.revealEnabled?[...new Set(cards(s).map((c,i)=>c.revealStep??i+1).filter(n=>n>0))].sort((a,b)=>a-b):[];
  }
  function show(stage,step){
    for(const el of stage.querySelectorAll('.card[data-reveal]')){
      el.inert=+el.dataset.reveal>step;
      el.classList.toggle('waiting',el.inert);
    }
  }
  function bind(){
    $('revealEnabled').onchange=()=>{
      const s=slide();
      record('','逐卡显现');
      s.revealEnabled=$('revealEnabled').checked;
      if(s.revealEnabled)cards(s).forEach((c,i)=>c.revealStep??=i+1);
      paint(current);
    };
    $('helpButton').onclick=showShortcuts;
  }
  function badges(s){
    if(!s.revealEnabled)return;
    const list=cards(s);
    for(const [i,c] of list.entries()){
      const el=nodeEl(c),step=c.revealStep??i+1;
      el.dataset.reveal=String(step);
      const badge=button(el,'','显现步序 · 0 为始终显示',String(step),()=>{
        if(cropping||preview)return;
        const menu=element(document.body,'div','revealChoices editOnly');
        menu.popover='auto';
        const r=badge.getBoundingClientRect();
        menu.style.top=clamp(r.bottom+5,10,innerHeight-178)+'px';
        menu.style.left=clamp(r.left-56,8,innerWidth-162)+'px';
        menu.addEventListener('toggle',()=>{if(!menu.matches(':popover-open'))menu.remove()});
        for(let n=0;n<=Math.max(list.length,step)&&n<=200;n++){
          const option=button(menu,'',n?'第 '+n+' 步':'初始显示',String(n),()=>{
            menu.hidePopover();
            if(n!==step){
              record('','调整显现步序');c.revealStep=n;paint(current);
            }
          });
          option.setAttribute('aria-pressed',String(step===n));
        }
        menu.showPopover();
      });
      badge.className='editOnly revealBadge';
    }
  }
  return {steps,show,bind,badges};
})();

function captionControls(s){
  for(const c of Object.values(s.cards)){
    if(c.variant==='banner'||!c.title)continue;
    for(const [i,image] of c.blocks.entries()){
      if(image.type!=='image')continue;
      const next=c.blocks[i+1];
      const caption=Bento.isCaption(next)?next:null;
      if(caption){
        const field=nodeEl(caption);
        field.hidden=caption.rect.h===0;
        field.nextElementSibling.hidden=field.hidden;
        field.addEventListener('focus',()=>Bento.openCaption(caption,true));
        field.addEventListener('blur',()=>{
          Bento.openCaption(caption,false);
          if(!plain(caption.doc).trim())requestAnimationFrame(()=>{
            if(!field.isConnected||field===document.activeElement)return;
            const page=pages[project.slides.indexOf(s)];
            if(!page||page.deferred)return;
            const gaps=Bento.layout(s,project.theme);
            if(caption.rect.h)return;
            field.hidden=field.nextElementSibling.hidden=true;
            btn.hidden=false;
            page.querySelectorAll('.seamHandle,.syncLink,.revealBadge').forEach(el=>el.remove());
            drawPills(page,gaps);
            projectPills(page,s,gaps);
            changed(page,0);
          });
        });
      }else if(next&&next.type!=='image')continue;
      const btn=button(nodeEl(image),'','添加图注','＋ 图注',()=>{
        if(cropping||preview||isLocked(image))return;
        const b=caption||makeBlock('caption',image.rect.w,30);
        if(!caption){
          record('','添加图注');
          Bento.addBlock(c,b,image);
        }
        Bento.openCaption(b,true);paint(current);enterText(b);
      });
      btn.className='addCaption editOnly';
      btn.hidden=!!caption?.rect.h;
    }
  }
}
