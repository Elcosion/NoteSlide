'use strict';
const FigureTools=(()=>{
  function groups(decoded,allowCurrent){
    const {entries,size}=FigureAnalysis.groups(decoded.map(d=>d.asset));
    const d=element(document.body,'dialog','figureDialog editOnly');
    d.id='figureGroups';
    element(d,'h2','','为 '+entries.length+' 张图选择排版');
    element(d,'p','','按文件名、编号和长宽比推荐，确认后在下方新建页面。');
    const plans=element(d,'div','groupPlans');
    const preview=element(d,'div','groupPreview');
    const actions=element(d,'div','dialogActions');
    if(allowCurrent)button(actions,'keepGrid','仍按拖入时的预览插入到当前页','插入当前页',()=>d.close('current'));
    button(actions,'','取消','取消',()=>d.close());
    const confirm=button(actions,'groupConfirm','确认分组并新建页面','生成',()=>d.close('ok'));
    confirm.className='primary';
    let pages=[];
    const options=[{n:2,label:'左右对照'},{n:4,label:'2 × 2 四图'},{n:6,label:'2 × 3 六图'},{n:1,label:'每页一大图'}];
    function choose(count){
      for(const b of plans.children)b.setAttribute('aria-pressed',String(Number(b.value)===count));
      pages=[];preview.replaceChildren();
      for(let i=0;i<entries.length;i+=count){
        const row=entries.slice(i,i+count);
        pages.push(row);
        const group=element(preview,'div');
        element(group,'strong','','第 '+pages.length+' 组');
        element(group,'span','',row.map(e=>e.label).join(' · '));
      }
      confirm.textContent='生成 '+pages.length+' 页';
    }
    for(const {n,label} of options){
      const b=button(plans,'',label,label,()=>choose(n));b.value=String(n);
      const preview=element(b,'div','groupIcon');
      b.prepend(preview);
      preview.style.gridTemplateColumns='repeat('+(n===1?1:n===6?3:2)+',1fr)';
      for(let i=0;i<n;i++)element(preview,'i');
      if(n===size)element(b,'small','','推荐');
    }
    choose(size);
    return new Promise(resolve=>{
      d.onclose=()=>{d.remove();resolve(d.returnValue==='ok'?pages:d.returnValue==='current'?'current':null)};
      d.showModal();
    });
  }

  async function batch(decoded,index,allowCurrent=true){
    const target=project,original=slide();
    const plan=await groups(decoded,allowCurrent);
    if(!plan||target!==project||slide()!==original||!host.idle())return true;
    if(plan==='current')return false;
    const inputs=new Map(decoded.map(d=>[d.asset,d]));
    const result=plan.map(items=>{
      const s=createSlide('blank');
      Bento.setHeader(s,'title',true);
      s.elements.find(n=>n.role==='page-title').doc=rich(FigureAnalysis.pageTitle(items));
      const cards=items.map(({label,asset},i)=>{
        const card=makeBasicPaper(items.length===1?'image':'title-image');
        const {source,trim}=inputs.get(asset);
        card.accent.slot=i%6;
        const title=card.blocks.find(n=>n.kind==='title');
        if(title)title.doc=rich(label);
        FigureModel.apply(card.blocks.find(n=>n.type==='image'),asset,source,trim);
        return Bento.prepare(card);
      });
      if(!Bento.insertGrid(s,cards,cards.length>4?3:2))throw Error('无法排入这些图片，请选择较小分组。');
      Bento.flow(s);Bento.layout(s,project.theme);
      return s;
    });
    clearEditing();Insert43.discard();
    mutate(()=>{
      for(const {asset} of decoded)target.assets[asset.id]=asset;
      target.slides.splice(index,0,...result);current=index;
    },'分组导入科研图');
    message('已将 '+decoded.length+' 张图片整理为 '+result.length+' 页，可一次撤销。');
    return true;
  }
  function info(block,asset,rect=block.rect){
    const out=$('imageQuality');
    out.hidden=!asset;
    if(!asset)return;
    const svg=asset.mimeType==='image/svg+xml';
    const pdf=!!(block.imageSource?.pdfPage||asset.sourcePdfPage);
    const dpi=FigureAnalysis.dpi(cropBox(asset,block.imageCrop),rect,block.imageTransform?.zoom||1);
    out.textContent=svg?'SVG 矢量 · 可无损缩放':(pdf?'PDF 高清':'位图')+(dpi?' · 有效 '+dpi.value+' DPI（'+dpi.grade+'）':'');
    if(block.axisCalibration)out.textContent+=' · 已标定';
    out.dataset.low=String(!svg&&!!dpi&&dpi.value<150);
    out.title='按原图裁切后的像素、图框尺寸与当前缩放计算。300 DPI 及以上为优秀，低于 150 DPI 建议换图。';
  }

  function calibrate(block){
    const asset=project.assets[block?.imageAssetId];
    if(!asset||isLocked(block))return;
    endAnnotations();
    const original=slide();
    const d=element(document.body,'dialog','figureDialog editOnly');d.id='axisEditor';
    d.onclose=()=>d.remove();
    element(d,'h2','','标定坐标轴');
    element(d,'p','','在原图上点选两个对角刻度交点，分别填入其实际读数。两点的 X、Y 均须不同。');
    const board=element(d,'div','plotPreview');
    board.style.width='min(100%, '+(asset.width/asset.height*49)+'vh)';
    board.style.aspectRatio=String(asset.width/asset.height);
    const img=element(board,'img');img.src=frozenGraphic(host.source(asset));img.draggable=false;
    const grid=element(d,'div','axisInputs');
    element(grid,'span','','选点');
    const prior=FigureAnalysis.valid(block.axisCalibration)?block.axisCalibration:null;
    const scales=['X','Y'].map(key=>{
      const label=element(grid,'label','',key+' 轴');
      const check=element(label,'input');check.type='checkbox';
      check.checked=!!prior?.['log'+key];
      label.append('对数');
      return check;
    });
    let chosen=0;
    const rows=[0,1].map(i=>{
      const p=prior?.points?.[i],num=String(i+1);
      const marker=element(board,'b','',num);
      const pick=button(grid,'','重新选取点 '+num,'点 '+num,()=>selectPoint(i));
      const fields=['X','Y'].map(key=>{
        const el=element(grid,'input');el.type='number';el.step='any';
        el.placeholder=key+num;el.setAttribute('aria-label',key+num);
        if(p)el.value=String(p['value'+key]);
        return el;
      });
      return {x:p?.x,y:p?.y,fields,pick,marker};
    });
    function selectPoint(i){
      chosen=i;
      rows.forEach(({x,y,marker,pick},j)=>{
        pick.setAttribute('aria-pressed',String(i===j));
        marker.hidden=x==null;
        if(!marker.hidden)Object.assign(marker.style,{left:x*100+'%',top:y*100+'%'});
      });
    }
    selectPoint(0);
    board.onpointerdown=e=>{
      if(e.button!==0)return;
      const rect=board.getBoundingClientRect();
      rows[chosen].x=clamp((e.clientX-rect.left)/rect.width,0,1);
      rows[chosen].y=clamp((e.clientY-rect.top)/rect.height,0,1);
      selectPoint(1-chosen);
    };
    const warning=element(d,'p','axisWarning');
    warning.setAttribute('role','alert');
    const actions=element(d,'div','dialogActions');
    function save(data){
      d.close();
      if(original!==slide()||asset!==project.assets[block.imageAssetId]||isLocked(block))return;
      record('','标定坐标轴');
      if(data)block.axisCalibration=data;else delete block.axisCalibration;
      changed(pages[current]);syncMedia();
    }
    if(prior)button(actions,'resetAxis','移除标定','移除标定',()=>save(null));
    button(actions,'','取消','取消',()=>d.close());
    button(actions,'confirmAxis','保存坐标轴标定','保存标定',()=>{
      const points=rows.map(({x,y,fields})=>({x,y,valueX:fields[0].valueAsNumber,valueY:fields[1].valueAsNumber}));
      const data={points,logX:scales[0].checked,logY:scales[1].checked};
      if(!FigureAnalysis.valid(data)){
        warning.textContent='请检查两处选点和四个读数。对数刻度必须大于 0。';return;
      }
      save(data);
    }).className='primary';
    d.showModal();
  }

  // The original image is physically positioned inside its crop in both the
  // slideshow and zoom views. Account for letterboxing only on contained images.
  function hover(e,show,out){
    out.hidden=true;
    if(show.blank||show.press||show.lens||show.tool==='pen')return;
    const area=eventElement(e).closest('#showCurrent .slot,#zoomSheet');
    if(!area||area.closest('.waiting')||eventElement(e).closest('.compareGrip'))return;
    const block=allCards(project.slides[show.index]).find(n=>n.id===area.getAttribute('data-node'));
    if(!block?.axisCalibration)return;
    const asset=project.assets[block.imageAssetId],image=area.querySelector('img');
    if(!asset||!image)return;
    const clip=image.closest('.cropView')?.getBoundingClientRect();
    if(clip&&(e.clientX<clip.left||e.clientX>clip.right||e.clientY<clip.top||e.clientY>clip.bottom))return;
    const r=image.getBoundingClientRect(),scale=Math.min(r.width/asset.width,r.height/asset.height);
    const w=clip||show.zoom?r.width:asset.width*scale,h=clip||show.zoom?r.height:asset.height*scale;
    const x=.5+(e.clientX-r.x-r.width/2)/w,y=.5+(e.clientY-r.y-r.height/2)/h;
    const value=FigureAnalysis.estimate(block.axisCalibration,x,y);
    if(!value)return;
    const fmt=n=>Number(n.toPrecision(5));
    out.textContent='估算读数　X '+fmt(value.x)+'　Y '+fmt(value.y);
    out.hidden=false;
  }
  return {batch,info,calibrate,hover};
})();
