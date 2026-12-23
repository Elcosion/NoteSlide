'use strict';
function logoDefaults(){
  return {enabled:false,rect:{x:812,y:18,w:108,h:34},opacity:1,
    showOnCover:true,showOnContent:true,showOnThankYou:true};
}

const logoFlags=['showOnCover','showOnContent','showOnThankYou'];
function syncLogo(){
  syncIdentity();
  const c=project.logo||logoDefaults();
  const ready=!!project.assets[c.assetId];
  $('logoSettings').hidden=!ready;
  $('uploadLogo').textContent=ready?'替换 Logo':'上传 Logo';
  $('removeLogo').hidden=!c.assetId;
  $('hideLogo').checked=!!slide().hideLogo;
  $('logoOpacity').value=String(Math.round(c.opacity*100));
  $('logoAmount').value=$('logoOpacity').value+'%';
  for(const key of logoFlags) (/** @type {HTMLInputElement} */($(key))).checked=c[key];
}
function logoPosition(el,r){
  Object.assign(el.style,{left:r.x+'pt',top:r.y+'pt',width:r.w+'pt',height:r.h+'pt'});
}
function renderLogo(page,s,doc=project){
  page.querySelectorAll('.pageLogo,.orgBadge,.orgDivider,.orgBar').forEach(n=>n.remove());
  // Reserve horizontal header space in the rendered view only. Hiding a
  // co-brand mark must restore the exact original title and subtitle boxes.
  for(const el of page.querySelectorAll('[data-org-inset]')){
    applyRect(el,el.nodeModel.rect);delete el.dataset.orgInset;
  }
  const c=doc.logo,v=doc.identity||{};
  if(s.hideLogo)return;
  const cover=coverPage(s);
  if(v.bar){
    const bar=element(page,'div','orgBar');
    if(page.querySelector('.slideProgress')&&doc.progressBar?.position==='bottom')bar.style.bottom='2.5pt';
  }
  const visible=c?.enabled&&doc.assets[c.assetId]&&(cover?c.showOnCover:s.sourceTemplate==='thank-you-minimal'?c.showOnThankYou:c.showOnContent);
  if(v.badge?.trim()&&(!v.badgeCover||cover)){
    const badge=element(page,'div','orgBadge',v.badge.trim());
    if(visible&&v.secondaryAssetId&&v.layout!=='joint')badge.classList.add('orgCenter');
    else if(visible&&c.rect.x>450)badge.classList.add('orgLeft');
  }
  if(!visible)return;
  function place(id,rect,role,opacity){
    const el=element(page,'div','pageLogo '+role);
    logoPosition(el,rect);
    const image=element(el,'img');
    image.draggable=false;image.alt='全稿 Logo';
    image.dataset.logo=id;
    image.src=doc.assets[id].src;
    image.style.opacity=String(opacity);
    return el;
  }
  const pair=doc.assets[v.secondaryAssetId]?Identity.pair(c.rect,v.layout):null;
  const el=place(c.assetId,pair?.primary||c.rect,'orgPrimary',c.opacity);
  if(pair){
    for(const header of page.querySelectorAll(':scope > .field')){
      const model=header.nodeModel;
      if(!['page-title','page-subtitle','cover-eyebrow'].includes(model?.role))continue;
      applyRect(header,Identity.header(model.rect,pair));
      header.dataset.orgInset='true';
    }
    place(v.secondaryAssetId,pair.secondary,'orgSecondary',c.opacity);
    if(pair.divider)logoPosition(element(page,'div','orgDivider'),pair.divider);
  }
  if(v.watermark==='all'||cover&&v.watermark==='cover'){
    place(c.assetId,{x:779,y:396,w:135,h:96},'orgWatermark',.04);
  }
  for(const corner of ['nw','ne','se','sw']){
    const grip=element(el,'i','editOnly logoCorner');
    grip.dataset.corner=corner;
    grip.title='等比缩放 Logo';
  }
  el.onpointerdown=dragLogo;
}
function refreshLogos(){
  pages.forEach((page,i)=>{
    if(page.deferred) return;
    renderLogo(page,project.slides[i]);
    changed(page);
  });
  syncLogo();
}
async function uploadLogo(file,second=false){
  if(!file||preview||cropping) return;
  const type=file.type||({png:'image/png',svg:'image/svg+xml',webp:'image/webp'})[file.name.split('.').at(-1).toLowerCase()];
  if(!['image/png','image/svg+xml','image/webp'].includes(type)) return message('请选择 PNG、SVG 或 WebP 徽标。');
  const source=project,id=uid();
  pending.set(source,id);
  try{
    const src=sanitizeSvgSource(await asDataURL(file.type?file:new Blob([file],{type})));
    const img=new Image();
    img.src=src;
    await img.decode();
    if(!img.naturalWidth||!img.naturalHeight) throw Error('empty logo');
    if(project!==source||pending.get(source)!==id||preview||cropping) return;
    record('','调整 Logo');
    source.assets[id]={id,src,filename:file.name,mimeType:type,width:img.naturalWidth,height:img.naturalHeight};
    if(second){
      if(!source.logo?.assetId)return;
      source.identity={...source.identity,secondaryAssetId:id};
    }else source.logo={...logoDefaults(),...source.logo,enabled:true,assetId:id};
    sweep();
    refreshLogos();
    message(second?'已添加副 Logo。':'已更新全稿 Logo，可在页面上拖动并从四角等比缩放。');
  }catch{
    if(project===source) message('Logo 读取失败，请检查图片文件。');
  }finally{
    if(pending.get(source)===id) pending.delete(source);
  }
}

// Anchor the opposite corner. Project pointer movement onto the image
// diagonal, then bound the scale once to preserve the original aspect ratio.
function resizeLogo(r,corner,dx,dy,asset){
  const right=corner.endsWith('e'),bottom=corner.startsWith('s');
  const x=right?r.x:r.x+r.w,y=bottom?r.y:r.y+r.h;
  const ratio=asset.width/asset.height;
  const max=Math.min(right?960-x:x,(bottom?540-y:y)*ratio);
  const distance=((right?dx:-dx)+(bottom?dy:-dy)/ratio)/(1+1/ratio**2);
  const w=clamp(Math.min(r.w,r.h*ratio)+distance,Math.min(max,12),max),h=w/ratio;
  return {x:right?x:x-w,y:bottom?y:y-h,w,h};
}
function dragLogo(e){
  if(e.button!==0||preview||cropping||dragging) return;
  e.stopPropagation();
  e.preventDefault();
  const el=e.currentTarget,page=el.parentElement,source=project,c=source.logo;
  activeElement().blur();
  clearEditing();
  choose([]);
  el.classList.add('logoActive');
  const origin=c.rect,corner=eventElement(e).dataset.corner,scale=page.getBoundingClientRect().width/960;
  let axes;
  function snap(v,size,extent,padding,guide){
    let result=clamp(v,0,extent-size);
    guide.style.display='none';
    for(const line of [0,extent,padding,extent-padding,extent/2]){
      const target=line===extent/2?line-size/2:line<extent/2?line:line-size;
      if(target<0||target>extent-size||Math.abs(target-result)*scale>5) continue;
      guide.style.display='block';
      guide.style[extent===960?'left':'top']=line+'pt';
      result=target;
      break;
    }
    return result;
  }
  let candidate;
  trackSheet(e,(dx,dy)=>{
    axes??=['x','y'].map(key=>element(page,'i','editOnly logoGuide guide-'+key));
    candidate=corner?resizeLogo(origin,corner,dx,dy,source.assets[c.assetId]):{
      ...origin,x:snap(origin.x+dx,origin.w,960,39.5,axes[0]),
      y:snap(origin.y+dy,origin.h,540,18,axes[1])};
    logoPosition(el,candidate);
  },commit=>{
    axes?.forEach(line=>line.remove());
    if(!commit||!candidate||source!==project||source.logo!==c){
      logoPosition(el,origin);
      return;
    }
    record('','调整 Logo');
    c.rect=candidate;
    refreshLogos();
  });
}
function bindLogo(){
  const panel=document.createElement('section');
  panel.id='logoPanel';
  $('footerPanel').before(panel);
  panel.innerHTML='<details><summary>机构与身份</summary>'+
    '<input hidden type="file" id="logoFile" accept="image/png,image/svg+xml,image/webp">'+
    '<div class="actionsRow"><button class="upload" id="uploadLogo">上传 Logo</button><button hidden id="removeLogo">移除 Logo</button></div>'+
    '<div id="logoSettings" hidden><label>封面<input id="showOnCover" type="checkbox" role="switch"></label>'+
    '<label>内容页<input id="showOnContent" type="checkbox" role="switch"></label>'+
    '<label>致谢页<input id="showOnThankYou" type="checkbox" role="switch"></label>'+
    '<label>本页隐藏<input id="hideLogo" type="checkbox" role="switch"></label>'+
    '<label>不透明度<input id="logoOpacity" type="range" min="20" max="100"><output id="logoAmount"></output></label>'+
    '<button id="resetLogo">复位至右上角</button></div></details>';
  bindIdentity(panel);
  $('uploadLogo').onclick=()=>$('logoFile').click();
  $('logoFile').onchange=e=>{uploadLogo(eventFile(e));eventInput(e).value=''};
  $('removeLogo').onclick=()=>{
    record('','调整 Logo');
    delete project.logo;
    if(project.identity){
      delete project.identity.secondaryAssetId;
      delete project.identity.watermark;
    }
    sweep();
    refreshLogos();
  };
  for(const key of [...logoFlags,'hideLogo']) $(key).onchange=e=>{
    record('','调整 Logo');
    if(key==='hideLogo'){
      slide().hideLogo=eventChecked(e);
      renderLogo(pages[current],slide());
      changed(pages[current]);
    }else{
      project.logo[key]=eventChecked(e);
      refreshLogos();
    }
  };
  $('resetLogo').onclick=()=>{record('','调整 Logo');project.logo.rect=logoDefaults().rect;refreshLogos()};
  $('logoOpacity').oninput=e=>{
    record('logo-opacity');
    project.logo.opacity=Number(eventInput(e).value)/100;
    $('logoAmount').value=eventInput(e).value+'%';
    for(const p of pages){
      for(const img of p.querySelectorAll('.pageLogo:not(.orgWatermark) img'))img.style.opacity=project.logo.opacity;
      changed(p);
    }
  };
  $('logoOpacity').onchange=()=>{group=''};
  const deselect=()=>document.querySelector('.pageLogo.logoActive')?.classList.remove('logoActive');
  document.addEventListener('pointerdown',e=>{if(!eventElement(e).closest('.pageLogo')) deselect()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape') deselect()});
}
let syncIdentity;
function bindIdentity(panel){
  const details=panel.querySelector('details'),options=$('logoSettings');
  function set(key,value){
    record('','调整机构与身份');
    (project.identity??={})[key]=value;
    sweep();refreshLogos();
  }
  function flag(parent,label,key){
    const input=element(element(parent,'label','',label),'input');
    input.type='checkbox';input.role='switch';
    input.id='org-'+key;
    input.onchange=()=>set(key,input.checked);
    return input;
  }
  function selector(parent,name,key,items){
    const row=element(parent,'div','orgOptions');
    row.setAttribute('aria-label',name);row.id='org-'+key;
    for(const [value,label] of items){
      const b=button(row,'',name+' · '+label,label,()=>set(key,value));
      b.dataset.value=value;
    }
    return value=>{for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.value===value))};
  }
  const second=element(options,'input');second.type='file';second.hidden=true;second.accept='image/png,image/svg+xml,image/webp';
  second.onchange=e=>{uploadLogo(eventFile(e),true);second.value=''};
  const actions=element(options,'div','actionsRow');
  const add=button(actions,'orgAdd','上传合作单位 Logo','添加副 Logo',()=>second.click());
  const remove=button(actions,'orgRemove','仅移除副 Logo','移除',()=>set('secondaryAssetId',undefined));
  const pair=element(options,'div');
  const layout=selector(pair,'联合单位','layout',[['split','左右分置'],['joint','并排联名']]);
  button(options,'orgExtract','从主 Logo 提取机构主色并生成六色配色','从 Logo 提取配色',async()=>{
    const doc=project,id=doc.logo?.assetId,asset=doc.assets[id];
    try{
      const img=new Image();img.src=asset.src;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
      const ctx=canvas.getContext('2d');
      if(!ctx)throw Error();
      ctx.drawImage(img,0,0,96,96);
      const palette=Identity.palette(ctx.getImageData(0,0,96,96).data);
      if(project!==doc||project.logo?.assetId!==id)return;
      if(!palette)return message('未识别到黑白以外的机构色。');
      record('','应用机构配色');
      project.theme={...project.theme,palette,presetId:'custom'};
      repaintColors();message('已应用机构配色 · '+palette[0]);
    }catch{message('无法读取 Logo 颜色。')}
  });
  element(options,'div','orgTitle','角落水印 · 4%');
  const watermark=selector(options,'水印','watermark',[['off','关闭'],['cover','封面'],['all','全稿']]);
  const badge=element(details,'input');badge.type='text';badge.id='orgBadge';badge.maxLength=36;badge.placeholder='身份徽章 · 单位或课题组';
  badge.setAttribute('aria-label','身份徽章');
  badge.onchange=()=>set('badge',badge.value.trim());
  badge.onkeydown=e=>{if(e.key==='Enter')badge.blur()};
  const cover=flag(details,'徽章仅在封面显示','badgeCover');
  const bar=flag(details,'底部机构色条','bar');
  syncIdentity=()=>{
    const v=project.identity||{};
    pair.hidden=remove.hidden=!v.secondaryAssetId;
    add.textContent=v.secondaryAssetId?'替换副 Logo':'添加副 Logo';
    layout(v.layout||'split');watermark(v.watermark||'off');
    if(document.activeElement!==badge)badge.value=v.badge||'';
    cover.checked=!!v.badgeCover;cover.disabled=!v.badge;
    bar.checked=!!v.bar;
  };
}
bindLogo();
