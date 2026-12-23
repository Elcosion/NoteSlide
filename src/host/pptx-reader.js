'use strict';
// Inspect only theme, master, first layout and three early slides. Resolve
// image relationships inside the ZIP; never dereference an external target.
async function readPptxStyle(bytes){
  if(bytes.length>256*1024*1024)throw Error('演示文稿超过 256 MB');
  const xmlPattern=/^ppt\/(?:presentation\.xml|theme\/theme1\.xml|(?:slideMasters\/(?:_rels\/)?slideMaster1|slideLayouts\/(?:_rels\/)?slideLayout1|slides\/(?:_rels\/)?slide[123])\.xml(?:\.rels)?)$/;
  let size=0;
  const files=fflate.unzipSync(bytes,{filter:entry=>{
    if(!xmlPattern.test(entry.name))return false;
    if((size+=entry.originalSize)>32*1024*1024)throw Error('母版数据过大');
    return true;
  }});
  const xml=name=>{
    if(!files[name])return;
    const raw=new TextDecoder().decode(files[name]);
    if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('不支持含实体声明的 XML');
    const tree=new DOMParser().parseFromString(raw,'application/xml');
    if(tree.querySelector('parsererror'))throw Error('无法解析 '+name);
    return tree;
  };
  const nodes=(n,name)=>Array.from(n?.getElementsByTagNameNS('*',name)||[]);
  const first=(n,name)=>nodes(n,name)[0];
  const presentation=xml('ppt/presentation.xml'),theme=xml('ppt/theme/theme1.xml');
  if(!presentation)throw Error('请选择有效的 PowerPoint 演示文稿');
  const sz=first(presentation,'sldSz'),width=Number(sz?.getAttribute('cx'))||12192000,height=Number(sz?.getAttribute('cy'))||6858000;
  const scheme=Object.create(null);
  const rgb=n=>{
    const color=first(n,'srgbClr')?.getAttribute('val')||first(n,'sysClr')?.getAttribute('lastClr');
    if(color&&/^[\da-f]{6}$/i.test(color))return '#'+color.toUpperCase();
    const key=first(n,'schemeClr')?.getAttribute('val');
    return scheme[({bg1:'lt1',bg2:'lt2',tx1:'dk1',tx2:'dk2'})[key]||key];
  };
  for(const c of first(theme,'clrScheme')?.children||[])scheme[c.localName]=rgb(c);
  const families=['minorFont','majorFont'].map(k=>first(theme,k));
  const eastAsian=families.map(f=>first(f,'ea')?.getAttribute('typeface')||nodes(f,'font').find(n=>n.getAttribute('script')==='Hans')?.getAttribute('typeface')).find(Boolean);
  const latin=families.map(f=>first(f,'latin')?.getAttribute('typeface')).find(Boolean);
  let background,logo,footer='';
  const counts=new Map();
  for(const part of ['slideMasters/slideMaster1','slideLayouts/slideLayout1','slides/slide1','slides/slide2','slides/slide3']){
    const tree=xml('ppt/'+part+'.xml');
    if(!tree)continue;
    background||=rgb(first(tree,'bg'));
    const repeated=new Set();
    for(const shape of nodes(tree,'sp')){
      const label=nodes(shape,'t').map(n=>n.textContent).join('').trim();
      if(!label||label.length>180||/^\d+(\s*\/\s*\d+)?$/.test(label))continue;
      const isFooter=first(shape,'ph')?.getAttribute('type')==='ftr'||first(shape,'cNvPr')?.getAttribute('name')==='NoteSlide Footer';
      if(isFooter&&!/^(footer|页脚|‹.*›|<.*>)$/i.test(label)){footer||=label;continue}
      const off=first(first(shape,'xfrm'),'off');
      if(Number(off?.getAttribute('y'))>.88*height)repeated.add(label);
    }
    for(const label of repeated){
      counts.set(label,(counts.get(label)||0)+1);
      if(counts.get(label)>=2)footer||=label;
    }
    if(logo)continue;
    const rels=xml('ppt/'+part.replace('/','/_rels/')+'.xml.rels');
    for(const pic of nodes(tree,'pic')){
      // A small plotted inset on a content slide is not a reusable master asset.
      if(part.startsWith('slides/')&&first(pic,'cNvPr')?.getAttribute('name')!=='NoteSlide Logo')continue;
      const tr=first(pic,'xfrm'),off=first(tr,'off'),ext=first(tr,'ext');
      if(!off||!ext)continue;
      const rect=pptxLogoBox(+off.getAttribute('x'),+off.getAttribute('y'),+ext.getAttribute('cx'),+ext.getAttribute('cy'),width,height);
      if(!rect)continue;
      const id=Array.from(first(pic,'blip')?.attributes||[]).find(a=>a.localName==='embed')?.value;
      const rel=nodes(rels,'Relationship').find(r=>r.getAttribute('Id')===id);
      if(!rel||rel.getAttribute('TargetMode')==='External')continue;
      const url=new URL(rel.getAttribute('Target')||'','https://local.invalid/ppt/'+part+'.xml');
      const path=decodeURIComponent(url.pathname.slice(1));
      if(url.hostname!=='local.invalid'||!/^ppt\/media\/[^/]+\.(png|jpe?g|svg|webp)$/i.test(path))continue;
      const media=fflate.unzipSync(bytes,{filter:e=>e.name===path&&e.originalSize<=12*1024*1024})[path];
      if(!media)continue;
      const mimeType='image/'+path.split('.').pop()?.toLowerCase().replace(/^jpg$/,'jpeg').replace(/^svg$/,'svg+xml');
      try{
        const src=sanitizeSvgSource('data:'+mimeType+';base64,'+media.toBase64());
        const img=new Image();img.src=src;await img.decode();
        logo={rect,asset:{id:uid(),src,mimeType,filename:path.split('/').pop(),width:img.naturalWidth,height:img.naturalHeight}};
        break;
      }catch{continue}
    }
  }
  const style=pptxStyle({scheme,background,eastAsian,latin});
  const count=style.theme.palette.filter((v,i)=>scheme['accent'+(i+1)]===v).length;
  return {...style,logo,footer,summary:'已提取 '+count+' 个主题色 · '+masters[style.theme.surface.presetId].title+(logo?' · Logo':'')+(footer?' · 页脚':'')};
}
