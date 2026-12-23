'use strict';
// Only the source owns image bytes and crop values. Companion slots display
// a projection, so changing or removing an original never leaves a stale copy.
const FigureSuite=(()=>{
  const labels={style:['(a)','a)','Fig. 1'],position:['top-left','top-right','bottom-left','caption-prefix']};
  let groupCheck,numberCheck,styleButtons,positionButtons,add,remove;
  function images(s){
    return [...s.elements.flatMap(n=>n.type==='card'?n.blocks:[]),...(s.freeElements||[])]
      .filter(n=>['image','free-image'].includes(n.type)&&n.imageAssetId);
  }
  function peers(b){
    const list=images(slide()).filter(n=>!isLocked(n)),id=parentOf(b)?.syncGroupId;
    return id?list.filter(n=>parentOf(n)?.syncGroupId===id):list;
  }
  function enabled(b){return !!b?.figureSync&&peers(b).filter(n=>n.figureSync).length>1}
  function linked(b){return enabled(b)?peers(b).filter(n=>n.figureSync):[b]}
  function minZoom(b){return linked(b).every(n=>n.plotBox) ? .05 : .7}
  function toggle(b){
    const list=peers(b);
    if(list.length<2)return message('请先在同组或同页放入两张实验图。');
    const value=!enabled(b);
    record('','同步裁切/缩放');
    for(const n of list)n.figureSync=value;
    syncMedia();
    message(value?'已联动 '+list.length+' 张图，下次裁切或缩放时同步。':'已关闭图片联动');
  }
  function position(area,b){
    if(!area)return;
    positionImage(area,b);
    const second=area.querySelector('.compareAfter');
    if(second)positionImage(second,b);
  }
  function zoom(b,commit){
    for(const other of linked(b)){
      const next={...b.imageTransform};
      if(other!==b&&!other.plotBox&&next.zoom<.7)next.zoom=.7;
      if(commit)HumanEdits.mark(other,'crop');
      if(other!==b&&commit)other.imageTransform=next;
      position(nodeEl(other),{...other,imageTransform:next});
    }
  }
  function crop(b){
    for(const n of linked(b)){
      HumanEdits.mark(n,'crop');
      if(n===b)continue;
      if(b.imageCrop)n.imageCrop={...b.imageCrop};else delete n.imageCrop;
      n.imageTransform=original();
    }
  }
  // Live crop previews never write into the model or an autosave snapshot.
  function previewCrop(b,crop){
    for(const n of linked(b))if(n!==b){
      const area=nodeEl(n);
      if(!area)continue;
      for(const pic of area.querySelectorAll('.picture')){
        const img=pic.querySelector('img'),asset=project.assets[img.dataset.compare||n.imageAssetId];
        const r=cropBox(asset,crop);
        const f=pic.querySelector('.framed')||element(pic,'div','framed');
        f.style.transform='none';
        const view=f.querySelector('.cropView')||element(f,'div','cropView');
        if(img.parentNode!==view)view.append(img);
        const [x,y,w,h]=fitRect(area,r.width,r.height);
        applyRect(view,{x,y,w,h});
        Object.assign(img.style,{position:'absolute',transform:'none',width:100*asset.width/r.width+'%',height:100*asset.height/r.height+'%',
          left:-100*r.left/r.width+'%',top:-100*r.top/r.height+'%',objectFit:'fill'});
      }
      if(n.annotations?.length||n.magnifiers?.length)projectAnnotations(area,{...n,imageCrop:crop,imageTransform:original()});
    }
  }
  function split(area,value){
    area.style.setProperty('--split',value*100+'%');
    area.querySelector('.compareGrip')?.setAttribute('aria-valuenow',String(Math.round(value*100)));
  }
  function projectSplit({id,value}){
    const slot=[...$('showCurrent').querySelectorAll('.slot')].find(el=>el.dataset.node===id);
    if(slot)split(slot,value);
  }
  function drag(e){
    const grip=eventElement(e).closest('.compareGrip');
    if(!(grip instanceof HTMLElement)||e.button!==0)return;
    const area=requireValue(grip.closest('.slot')),show=!!area.closest('#showCurrent'),n=byCard(area);
    if(!show&&(preview||!area.closest('#deck')||cropping||annotating||isLocked(n)))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!show)select(n);
    const box=area.getBoundingClientRect(),initial=parseFloat(area.style.getPropertyValue('--split'))/100;
    const id=e.pointerId;
    let candidate=initial;
    grip.setPointerCapture(id);
    const change=v=>{
      split(area,v);
      if(show)FigureSuite.onPresent?.({id:area.dataset.node,value:v});
    };
    grip.onpointermove=ev=>{
      if(ev.pointerId!==id)return;
      candidate=clamp((ev.clientX-box.left)/box.width,.015,.985);change(candidate);
    };
    grip.onpointerup=ev=>{
      if(id!==ev.pointerId)return;
      grip.onpointermove=grip.onpointerup=grip.onlostpointercapture=null;
      if(show||!area.isConnected||candidate===initial)return;
      record('','调节两图对比');n.compareSplit=candidate;changed(pages[current]);
    };
    grip.onlostpointercapture=()=>{
      grip.onpointermove=grip.onpointerup=grip.onlostpointercapture=null;change(initial);
    };
  }
  function fit(area,b){
    const pic=area.querySelector('.compareAfter');
    if(!pic)return;
    const doc=area.closest('.sheet').doc;
    const [,,w,h]=area.dataset.box.split(',').map(Number);
    for(const picture of area.querySelectorAll('.picture')){
      const a=doc.assets[picture===pic?b.compareAssetId:b.imageAssetId];
      const r=cropBox(a,b.imageCrop);
      const view=picture.querySelector('.cropView');
      if(view&&picture===pic){
        const [x,y,w,h]=fitRect(area,r.width,r.height);
        applyRect(view,{x,y,w,h});
      }
      // In static exports, recalculate the contained crop in each half.
      const k=Math.min(w*.49/r.width,h/r.height);
      picture.style.setProperty('--pair-w',r.width*k+'pt');
      picture.style.setProperty('--pair-h',r.height*k+'pt');
    }
  }
  function compare(area,b,a){
    area.classList.add('figurePair');
    const after=element(area,'div','picture compareAfter');
    after.dataset.box=area.dataset.box;
    const img=element(after,'img');
    img.src=a.src;img.dataset.compare=a.id;img.draggable=false;img.alt=a.filename;
    frameImage(after,b,a);positionImage(after,b);
    delete after.dataset.box;
    fit(area,b);
    const grip=element(area,'div','compareGrip');
    grip.setAttribute('role','slider');grip.setAttribute('aria-label','拖动对比前后两图');
    grip.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 8L5 12L9 16M15 8L19 12L15 16"/></svg>';
    element(area,'span','figureTag pairBefore','前');
    element(area,'span','figureTag pairAfter','后');
    split(area,b.compareSplit??.5);
  }
  function label(i,style){
    if(style==='Fig. 1')return 'Fig. '+(i+1);
    let a='';
    for(let j=i+1;j;j=Math.floor((j-1)/26))a=String.fromCharCode(97+(j-1)%26)+a;
    return (style==='a)'?'':'(')+a+')';
  }
  function decorate(page,s,doc){
    const opts=s.figureLabeling;
    if(!opts?.enabled&&!images(s).some(n=>n.compareAssetId||n.magnifiers?.length))return;
    const found=/** @type {any[]} */([]);
    for(const area of page.querySelectorAll('.slot')){
      const b=byCard(area);
      if(!b?.imageAssetId)continue;
      const a=doc.assets[b.compareAssetId];
      if(a)compare(area,b,a);
      const paper=area.closest('.card')?.nodeModel;
      const offset=paper?.rect||{x:0,y:0};
      const part=paper?.blocks[paper.blocks.indexOf(b)+1];
      found.push({area,x:offset.x+b.rect.x,y:offset.y+b.rect.y,caption:Bento.isCaption(part)&&part});
    }
    if(opts?.enabled){
      found.sort((a,b)=>Math.round(a.y/8)-Math.round(b.y/8)||a.x-b.x);
      found.forEach(({area,caption},i)=>{
        const text=label(i,opts.style),position=opts.position||'top-left';
        if(position==='caption-prefix'&&caption&&plain(caption.doc).trim()){
          const el=viewNodes.get(caption);
          if(el){el.dataset.figurePrefix=text;el.style.setProperty('--figure-prefix',JSON.stringify(text+' '));return}
        }
        const tag=element(area,'span','figureTag figureLabel',text);
        tag.dataset.position=position;
      });
    }
    details(page,s,doc);
  }
  function details(page,s,doc,draft=/** @type {any} */(null)){
    const targets=new Map();
    for(const area of page.querySelectorAll('.slot')){
      const b=byCard(area);
      if(!b?.imageAssetId)continue;
      const lenses=(b.magnifiers||[]);
      for(const [i,m] of lenses.entries()){
        const lens=draft?.id===m.id?draft:m;
        if(!lens.targetCardId)continue;
        const card=s.cards[lens.targetCardId];
        const slot=card?.blocks.find(n=>n.type==='image'&&!n.imageAssetId);
        if(!slot)continue;
        const el=viewNodes.get(slot);
        if(!el)continue;
        if(!targets.has(el))targets.set(el,[]);
        targets.get(el).push({lens,index:i,asset:doc.assets[b.imageAssetId]});
      }
    }
    for(const item of page.querySelectorAll('.linkedDetails')){
      if(!targets.has(item.parentNode))item.remove();
    }
    for(const [el,items] of targets){
      const row=el.querySelector('.linkedDetails')||element(el,'div','linkedDetails');
      if(row.childElementCount!==items.length)row.replaceChildren();
      for(const [j,{lens,index,asset}] of items.entries()){
        if(!asset)continue;
        let pane=row.children[j];
        if(!pane){
          pane=element(row,'div','linkedDetail');
          const svg=annotationSvg(pane,'svg',{'class':'detailSample',preserveAspectRatio:'xMidYMid meet'});
          const clip=annotationSvg(annotationSvg(svg,'defs'),'clipPath',{id:'detail-'+uid()});
          annotationSvg(clip,'circle',{});
          annotationSvg(svg,'image',{width:asset.width,height:asset.height,href:frozenGraphic(asset.src),preserveAspectRatio:'none'});
          element(pane,'span','figureTag detailNumber');
        }
        const svg=pane.querySelector('svg'),clip=svg.querySelector('clipPath'),img=svg.querySelector('image');
        const r=Inset.pixels(lens.source,asset),circle=lens.shape==='circle';
        const {x,y,w,h}=circle?Inset.fit(r,1):r;
        svg.setAttribute('viewBox',[x,y,w,h].join(' '));
        if(circle){
          const shape=clip.firstElementChild;
          shape.setAttribute('cx',x+w/2);shape.setAttribute('cy',y+h/2);shape.setAttribute('r',w/2);
          img.setAttribute('clip-path','url(#'+clip.id+')');
        }else img.removeAttribute('clip-path');
        const tag=pane.querySelector('span');
        tag.textContent=lensNumber(index);tag.style.color=lens.borderColor||doc.theme.palette[0];
      }
    }
  }
  function lensNumber(index){return index<20?String.fromCodePoint(0x2460+index):String(index+1)}
  function quick(b){
    const btn=$('figureSyncQuick');
    if(!btn)return;
    btn.hidden=peers(b).length<2;btn.setAttribute('aria-pressed',String(enabled(b)));
  }
  function sync(b){
    if(!groupCheck)return;
    quick(b);
    groupCheck.disabled=peers(b).length<2;
    groupCheck.checked=enabled(b);
    const opts=slide().figureLabeling;
    numberCheck.checked=!!opts?.enabled;
    for(const [key,bar] of [['style',styleButtons],['position',positionButtons]]){
      bar.hidden=!opts?.enabled;
      for(const btn of bar.children)btn.setAttribute('aria-pressed',String((opts?.[key]||labels[key][0])===btn.value));
    }
    add.disabled=!b.imageAssetId;add.textContent=b.compareAssetId?'替换对比图':'添加对比图';
    remove.hidden=!b.compareAssetId;
  }
  function bind(){
    const panel=$('images');
    function check(label,id){
      const row=element(panel,'label','backupRow',label);
      const el=element(row,'input');el.type='checkbox';el.id=id;el.setAttribute('role','switch');
      return el;
    }
    groupCheck=check('同步裁切/缩放','figureSync');
    groupCheck.onchange=()=>toggle(selected);
    numberCheck=check('本页子图编号','figureLabels');
    function update(key,value){
      const s=slide();
      record('','更改子图编号');
      s.figureLabeling={style:'(a)',position:'top-left',...s.figureLabeling,[key]:value};
      paint(current);
    }
    numberCheck.onchange=()=>update('enabled',numberCheck.checked);
    function choices(key,names){
      const row=element(panel,'div','segments figureChoices');
      names.forEach((name,i)=>{
        const value=labels[key][i];
        button(row,'','子图编号 · '+name,name,()=>update(key,value)).value=value;
      });
      return row;
    }
    styleButtons=choices('style',labels.style);
    positionButtons=choices('position',['左上','右上','左下','图注前']);
    const actions=element(panel,'div','actionsRow');
    const input=element(panel,'input');input.type='file';input.accept=$('file').accept;input.hidden=true;input.id='compareFile';
    let target;
    add=button(actions,'addCompare','选择第二张对比图','添加对比图',()=>{target=selected;input.click()});
    remove=button(actions,'removeCompare','移除对比图','移除',()=>mutate(()=>{
      delete selected.compareAssetId;delete selected.compareSplit;
    },'移除对比图'));
    input.onchange=async()=>{
      const file=input.files?.[0],b=target;input.value='';
      if(!file||!b?.imageAssetId||pending.has(b))return;
      const token=uid();pending.set(b,token);
      try{
        const {asset}=await FigureLinks.decode(file);
        if(!images(slide()).includes(b)||isLocked(b)||pending.get(b)!==token)return;
        mutate(()=>{
          project.assets[asset.id]=asset;
          b.compareAssetId=asset.id;b.compareSplit??=.5;
          return b.id;
        },'添加对比图');
      }catch(err){message(err.message||'对比图读取失败。')}
      finally{if(pending.get(b)===token)pending.delete(b)}
    };
    document.addEventListener('pointerdown',drag,true);
    for(const type of ['click','dblclick'])document.addEventListener(type,e=>{
      if(eventElement(e).closest('.compareGrip')){e.preventDefault();e.stopImmediatePropagation()}
    },true);
  }
  return {sync,bind,quick,toggle,decorate,fit,zoom,minZoom,crop,previewCrop,label,details,lensNumber,projectSplit,onPresent:/** @type {any} */(null)};
})();
