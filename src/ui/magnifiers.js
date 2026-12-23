'use strict';
const Magnifiers=(()=>{
  let tools,bindCard,lensColor;
  function target(m,id){
    if(!m||id===(m.targetCardId||''))return;
    const s=slide(),target=s.cards[id],source=annotating.card;
    if(target&&(isLocked(target)||target===parentOf(source)))return;
    if(target&&!target.blocks.some(n=>n.type==='image'&&!n.imageAssetId)){
      // Add a fresh detail slot, never cover existing content.
      record('','跨便签展示特写');
      Bento.addBlock(target,makeBlock('image',target.rect.w-32,100),null);
      m.targetCardId=id;paint(current);select(source);
      message('已添加联动特写。重新选择局部放大图可继续调整。');
      return;
    }
    commit('切换特写位置',()=>{
      if(id)m.targetCardId=id;
      else delete m.targetCardId;
    });
  }
  const get=()=>annotating?.card.magnifiers?.find(m=>m.id===annotating.id);
  function commit(action,apply){
    record('',action);HumanEdits.mark(annotating?.card,'annotations');apply();
    annoRepaint();syncAnnotationTools();changed(pages[current]);
  }
  function remove(){
    const s=annotating;
    if(!get())return;
    commit('删除局部放大图',()=>{
      s.card.magnifiers=s.card.magnifiers.filter(m=>m.id!==s.id);
      s.id=null;
    });
  }
  function activate(){
    const s=annotating;
    if(!s)return;
    s.tool='lens';s.id=null;
    s.shape??='rect';s.connectors??=true;
    syncAnnotationTools();annoRepaint();
  }
  function start(card){
    if(!card?.imageAssetId||preview||cropping||isLocked(card))return;
    startAnnotations(card);
    activate();
  }
  function bind(bar){
    button(bar,'','在原图中拖出采样区','局部放大图',activate).dataset.mode='lens';
    tools=element(bar,'div','lensTools');
    for(const [shape,name] of [['rect','矩形'],['circle','圆形']]){
      button(tools,'',name+'特写',name,()=>{
        const m=get();
        annotating.shape=shape;
        if(m&&m.shape!==shape){
          const asset=project.assets[annotating.card.imageAssetId];
          commit('调整特写形状',()=>{
            m.shape=shape;
            if(shape==='circle')for(const part of ['source','target'])
              m[part]=Inset.norm(Inset.fit(Inset.pixels(m[part],asset),1),asset);
          });
        }else syncAnnotationTools();
      }).dataset.shape=shape;
    }
    button(tools,'','显示或隐藏引导线','连线',()=>{
      const m=get(),s=annotating;
      s.connectors=!s.connectors;
      if(m)commit('调整局部放大图连线',()=>{m.showConnectors=s.connectors});
      else syncAnnotationTools();
    }).dataset.mode='lines';
    lensColor=element(tools,'input');
    lensColor.type='color';lensColor.title='特写边框颜色';
    lensColor.onchange=()=>{
      const m=get();
      if(m)commit('修改特写颜色',()=>{m.borderColor=lensColor.value});
    };
    bindCard=element(tools,'select');bindCard.title='特写显示位置';bindCard.id='detailTarget';
    bindCard.onchange=()=>target(get(),bindCard.value);
    button(tools,'','拖出新的采样框','新建',activate);
  }
  function sync(s){
    const lens=s.tool==='lens',bar=$('annoTools');
    bar.classList.toggle('lensMode',lens);tools.hidden=!lens;
    requireValue(bar.querySelector('[data-mode=lens]')).setAttribute('aria-pressed',String(lens));
    if(!lens)return;
    const m=get();
    if(m){s.shape=m.shape;s.connectors=m.showConnectors!==false}
    for(const b of tools.querySelectorAll('[data-shape]'))b.setAttribute('aria-pressed',String(b.dataset.shape===s.shape));
    tools.querySelector('[data-mode=lines]').setAttribute('aria-pressed',String(s.connectors));
    $('annoDelete').disabled=!m;
    bindCard.hidden=lensColor.hidden=!m;
    if(!m)return;
    lensColor.value=m.borderColor||project.theme.palette[0];
    bindCard.replaceChildren(new Option('原图内特写',''));
    const cards=slide().elements.filter(c=>c.type==='card'&&c.variant!=='banner');
    cards.sort((a,b)=>a.rect.y-b.rect.y||a.rect.x-b.rect.x);
    cards.forEach((c,i)=>{
      if(c===parentOf(s.card)||isLocked(c))return;
      const name=plain(c.blocks.find(n=>n.kind==='title')?.doc).trim();
      bindCard.add(new Option('便签 '+(i+1)+(name?' · '+name.slice(0,14):''),c.id));
    });
    bindCard.value=m.targetCardId||'';
  }
  // Rank candidate corners by local luminance variation. Read just one
  // 48x48 preview on pointer down, never the whole bitmap during a drag.
  function sampleDensity(img,asset){
    const canvas=document.createElement('canvas'),n=48;
    canvas.width=canvas.height=n;
    const ctx=canvas.getContext('2d');
    if(!ctx||!img.complete||!img.naturalWidth)return ()=>0;
    let data;
    try{
      ctx.drawImage(img,0,0,n,n);
      data=ctx.getImageData(0,0,n,n).data;
    }catch{return ()=>0}
    return r=>{
      const x=r.x*n/asset.width,y=r.y*n/asset.height;
      let sum=0,sq=0,count=0;
      for(let j=Math.floor(y);j<Math.min(n,y+r.h*n/asset.height);j++)
        for(let i=Math.floor(x);i<Math.min(n,x+r.w*n/asset.width);i++){
          const off=(j*n+i)*4;
          const l=(data[off]*.3+data[off+1]*.6+data[off+2]*.1)/255;
          sum+=l;sq+=l*l;count++;
        }
      return count?Math.sqrt(Math.max(0,sq/count-(sum/count)**2)):0;
    };
  }
  function drag(e){
    const s=annotating,card=s.card,svg=e.currentTarget;
    s.area.focus({preventScroll:true});
    const asset=project.assets[card.imageAssetId],crop=cropBox(asset,card.imageCrop);
    const r=svg.getBoundingClientRect(),clip=s.area.getBoundingClientRect();
    const sx=crop.width/r.width,sy=crop.height/r.height;
    const x=px=>crop.left+(clamp(px,r.left,r.right)-r.left)*sx;
    const y=py=>crop.top+(clamp(py,r.top,r.bottom)-r.top)*sy;
    const l=x(clip.left),t=y(clip.top),right=x(clip.right),bottom=y(clip.bottom);
    const bounds={x:l,y:t,w:right-l,h:bottom-t};
    const a=x(e.clientX),b=y(e.clientY);
    const hit=e.target.closest('[data-lens]');
    const {part,corner}=e.target.dataset;
    s.id=hit?.dataset.lens;
    const m=get();
    if(m&&!part)return;
    const draft=m?structuredClone(m):{id:uid(),shape:s.shape,showConnectors:s.connectors,borderColor:project.theme.palette[(card.magnifiers?.length||0)%6]};
    const density=m?undefined:sampleDensity(s.area.querySelector('img'),asset);
    const avoid=(card.magnifiers||[]).flatMap(m=>[Inset.pixels(m.source,asset),Inset.pixels(m.target,asset)]);
    const rect=m?Inset.pixels(m[part],asset):bounds;
    s.id=draft.id;annoRepaint();syncAnnotationTools();
    let accepted=false;
    trackSheet(e,(_dx,_dy,_x,_y,ev)=>{
      if(annotating!==s)return;
      const u=x(ev.clientX),v=y(ev.clientY);
      if(m&&!corner){
        const dx=clamp(u-a,l-rect.x,right-rect.x-rect.w),dy=clamp(v-b,t-rect.y,bottom-rect.y-rect.h);
        draft[part]=Inset.norm({...rect,x:rect.x+dx,y:rect.y+dy},asset);
      }else{
        const ax=!m?a:rect.x+(corner[1]==='w'?rect.w:0);
        const ay=!m?b:rect.y+(corner[0]==='n'?rect.h:0);
        let w=Math.abs(u-ax),h=Math.abs(v-ay);
        if(!m){
          w=Math.min(w,bounds.w*.32);
          h=Math.min(h,bounds.h*.32);
        }
        if(draft.shape==='circle'||m){
          const ratio=draft.shape==='circle'?1:rect.w/rect.h;
          w=Math.min(w,h*ratio);h=w/ratio;
        }
        accepted=w>=sx*6&&h>=sy*6;
        if(!accepted){annoRepaint();return}
        const next={x:ax-(u<ax?w:0),y:ay-(v<ay?h:0),w,h};
        if(m)draft[part]=Inset.norm(next,asset);
        else{
          draft.source=Inset.norm(next,asset);
          draft.target=Inset.norm(Inset.place(next,bounds,avoid,density),asset);
        }
      }
      accepted=Inset.valid([draft]);
      if(accepted)annoRepaint(draft);
    },ok=>{
      if(annotating!==s)return;
      if(ok&&accepted)commit(m?'调整局部放大图':'添加局部放大图',()=>{
        if(m)Object.assign(m,draft);
        else (card.magnifiers??=[]).push(draft);
      });
      else{annoRepaint();syncAnnotationTools()}
    });
  }
  return {start,bind,sync,remove,drag};
})();
