'use strict';
function logoDefaults(){
  return {enabled:false,rect:{x:812,y:18,w:108,h:34},opacity:1,
    showOnCover:true,showOnContent:true,showOnThankYou:true};
}

const logoFlags=['showOnCover','showOnContent','showOnThankYou'];
function syncLogo(){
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
  page.querySelector('.pageLogo')?.remove();
  const c=doc.logo;
  if(!c?.enabled||s.hideLogo||!doc.assets[c.assetId]) return;
  if(!(coverPage(s)?c.showOnCover:s.sourceTemplate==='thank-you-minimal'?c.showOnThankYou:c.showOnContent)) return;
  const el=element(page,'div','pageLogo');
  logoPosition(el,c.rect);
  const image=element(el,'img');
  image.draggable=false;
  image.alt='全稿 Logo';
  image.dataset.logo=c.assetId;
  image.src=doc.assets[c.assetId].src;
  image.style.opacity=c.opacity;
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
async function uploadLogo(file){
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
    source.logo={...logoDefaults(),...source.logo,enabled:true,assetId:id};
    sweep();
    refreshLogos();
    message('已更新全稿 Logo，可在页面上拖动并从四角等比缩放。');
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
    for(const p of pages){
      const logo=p.querySelector('.pageLogo');
      if(!logo) continue;
      logoPosition(logo,candidate);
      changed(p);
    }
  });
}
function bindLogo(){
  const panel=document.createElement('section');
  panel.id='logoPanel';
  $('footerPanel').before(panel);
  panel.innerHTML='<details><summary>全稿 Logo</summary>'+
    '<input hidden type="file" id="logoFile" accept="image/png,image/svg+xml,image/webp">'+
    '<div class="actionsRow"><button class="upload" id="uploadLogo">上传 Logo</button><button hidden id="removeLogo">移除 Logo</button></div>'+
    '<div id="logoSettings" hidden><label>封面<input id="showOnCover" type="checkbox" role="switch"></label>'+
    '<label>内容页<input id="showOnContent" type="checkbox" role="switch"></label>'+
    '<label>致谢页<input id="showOnThankYou" type="checkbox" role="switch"></label>'+
    '<label>本页隐藏<input id="hideLogo" type="checkbox" role="switch"></label>'+
    '<label>不透明度<input id="logoOpacity" type="range" min="20" max="100"><output id="logoAmount"></output></label>'+
    '<button id="resetLogo">复位至右上角</button></div></details>';
  $('uploadLogo').onclick=()=>$('logoFile').click();
  $('logoFile').onchange=e=>{uploadLogo(eventFile(e));eventInput(e).value=''};
  $('removeLogo').onclick=()=>{
    record('','调整 Logo');
    delete project.logo;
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
      const img=p.querySelector('.pageLogo img');
      if(img){img.style.opacity=project.logo.opacity;changed(p)}
    }
  };
  $('logoOpacity').onchange=()=>{group=''};
  const deselect=()=>document.querySelector('.pageLogo.logoActive')?.classList.remove('logoActive');
  document.addEventListener('pointerdown',e=>{if(!eventElement(e).closest('.pageLogo')) deselect()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape') deselect()});
}
bindLogo();
