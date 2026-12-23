'use strict';
const LayoutTools=(()=>{
  function commit(next,id,label){
    clearEditing();record('',label);
    HumanEdits.seams(next,{});
    project.slides[current]=next;
    choose([]);paint(current);select(next.cards[id]||null);
  }
  function merge(cards){
    const copy=structuredClone(slide());
    const kept=Bento.mergeCards(copy,cards.map(c=>copy.cards[c.id]));
    if(!kept)return;
    Bento.layout(copy,project.theme);
    for(const card of Object.values(slide().cards)){
      if(!card.layoutLocked)continue;
      const bounds=copy.cards[card.id].rect;
      if(['x','y','w','h'].some(k=>Math.abs(bounds[k]-card.rect[k])>.01))
        return message('合并将改变已锁定便签的位置，请先解锁。');
    }
    commit(copy,kept.id,'合并便签');
  }
  function split(c,b){
    const copy=structuredClone(slide()),src=copy.cards[c.id];
    const next=Bento.splitBlock(copy,src,src.blocks.find(n=>n.id===b.id));
    if(!next)return message('空间不足或位置已锁定，无法拆分。');
    commit(copy,next.id,'拆分便签');
  }
  function lock(cards,value){
    record('',value?'锁定位置与比例':'解锁位置与比例');
    cards.forEach(c=>c.layoutLocked=value);
    paint(current);choose(cards);
  }
  function bind(){
    const trigger=button($('layoutOptions'),'layoutCandidates','换个排布','换个排布',open);
    $('layoutOptions').prepend(trigger);
    const menu=element(document.body,'div','candidateList editOnly');
    menu.popover='auto';
    let layer;
    const reset=()=>{layer?.remove();layer=null};
    menu.onpointerleave=reset;
    menu.onbeforetoggle=event=>{if(event.newState==='closed')reset()};
    function open(){
      const doc=project,s=slide(),index=current;
      const choices=LayoutCandidates.generate(s,doc.assets,doc.theme);
      if(!choices.length)return message('需要至少两张可重排的普通便签。');
      menu.replaceChildren();
      const valid=()=>project===doc&&s===slide()&&current===index&&menu.matches(':popover-open');
      for(const item of choices){
        const build=()=>{
          const copy=structuredClone(s);
          copy.bento=structuredClone(item.tree);
          Bento.refresh(copy);
          return copy;
        };
        const option=button(menu,'',item.label,'',()=>{
          if(!valid())return;
          menu.hidePopover();
          commit(build(),null,'采用排布');
        });
        const mini=element(option,'span','candidateMini');
        for(const b of item.boxes){
          const cell=element(mini,'span');
          Object.assign(cell.style,{left:b.x/9.6+'%',top:b.y/5.4+'%',width:b.w/9.6+'%',height:b.h/5.4+'%',
            background:doc.theme.palette[b.slot]});
        }
        element(option,'span','',item.label);
        option.onpointerenter=option.onfocus=()=>{
          if(!valid())return;
          reset();
          const copy=build(),list=doc.slides.slice();list[index]=copy;
          layer=element($('stage'),'article','candidatePreview editOnly sheet');
          layer.inert=true;layer.style.transform=$('deck').style.transform;
          render(layer,copy,index,{...doc,slides:list});
        };
      }
      menu.showPopover();
      const r=trigger.getBoundingClientRect();
      menu.style.left=clamp(r.right-menu.offsetWidth,8,innerWidth-menu.offsetWidth-8)+'px';
      menu.style.top=clamp(r.bottom+4,8,innerHeight-menu.offsetHeight-8)+'px';
    }
  }
  return {bind,merge,split,lock};
})();
