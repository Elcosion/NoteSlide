'use strict';
const PublicCopy=(()=>{
  const bytes=a=>Uint8Array.fromBase64(storage.source(a).split(',')[1]);
  const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg'};
  const defaults={...Privacy.defaults,identity:true};
  const labels={identity:'移除机构标识、徽章与水印',notes:'清除演讲者备注',backups:'移除备用页',crops:'物理裁除图框外的原图像素',paths:'移除本地路径与图片链接',metadata:'剥离图片 EXIF 与元数据',orphans:'清理未引用图片',author:'清除作者与自定义文档信息',hidden:'清除版式中暂存的隐藏内容'};
  // Parse the already restricted vector vocabulary in a detached XML tree.
  // Keyframes may be transparent for one frame. Only static hidden layers
  // and the rules which hide them are removed, never a transient fade.
  function publicSvg(raw){
    const xml=new DOMParser().parseFromString(sanitizeSvg(raw),'image/svg+xml');
    const root=xml.documentElement;
    if(root.localName!=='svg'||xml.querySelector('parsererror'))throw Error('无法安全解析公开 SVG。');
    const invisible=(key,value)=>{
      if(!value)return false;
      const v=value.trim().toLowerCase();
      return key==='display'?v==='none':key==='visibility'?['hidden','collapse'].includes(v):
        v!==''&&Number(v.replace(/%$/,''))<=0;
    };
    const props=['display','visibility','opacity'];
    const hides=style=>props.some(k=>invisible(k,style.getPropertyValue(k)));
    const remove=new Set(xml.querySelectorAll('metadata,title,desc'));
    for(const el of xml.querySelectorAll('*')){
      if(props.some(k=>invisible(k,el.getAttribute(k)))||hides(/** @type {SVGElement} */(el).style))remove.add(el);
    }
    function clean(rules){
      for(let i=rules.cssRules.length-1;i>=0;i--){
        const rule=rules.cssRules[i];
        if(rule instanceof CSSKeyframesRule)continue;
        if(rule instanceof CSSStyleRule&&hides(rule.style)){
          for(const el of xml.querySelectorAll(rule.selectorText))remove.add(el);
          rules.deleteRule(i);
        }else if(rule.cssRules)clean(rule);
      }
    }
    for(const style of xml.querySelectorAll('style')){
      const sheet=new CSSStyleSheet();
      sheet.replaceSync(style.textContent||'');
      clean(sheet);
      style.textContent=Array.from(sheet.cssRules,r=>r.cssText).join('\n');
    }
    if(remove.has(root))throw Error('图片整幅不可见，请先检查 SVG 图层。');
    for(const el of remove)el.remove();
    return new XMLSerializer().serializeToString(xml);
  }
  async function encode(asset,box,options,id){
    let src=storage.source(asset),mimeType=asset.mimeType,width=asset.width,height=asset.height;
    if(!box&&mimeType==='image/svg+xml'){
      const body=publicSvg(new TextDecoder().decode(bytes(asset)));
      src='data:image/svg+xml;base64,'+new TextEncoder().encode(body).toBase64();
    }else if(box||options.metadata){
      const img=new Image();img.src=frozenGraphic(src);await img.decode();
      const canvas=document.createElement('canvas'),r=box||cropBox(asset);
      canvas.width=width=r.width;canvas.height=height=r.height;
      try{
        const ctx=requireValue(canvas.getContext('2d'));
        ctx.drawImage(img,r.left,r.top,width,height,0,0,width,height);
        src=canvas.toDataURL('image/png');
        if(!src.startsWith('data:image/png;base64,'))throw Error('图像过大，无法安全重编码。');
        mimeType='image/png';
      }finally{canvas.width=0}
    }
    return {id,width,height,mimeType,filename:'figure-'+id+'.'+ext[mimeType],src};
  }
  function packageCopy(doc,preserve){
    const files=/** @type {Record<string,Uint8Array>} */(archive.parts(doc));
    if(preserve.length){
      const raw=JSON.parse(new TextDecoder().decode(files['project.json']));
      for(const a of preserve){
        const src='assets/'+a.id+'.'+ext[a.mimeType];
        files[src]=bytes(a);raw.assets[a.id]={...a,src};
      }
      files['project.json']=fflate.strToU8(JSON.stringify(raw));
    }
    return fflate.zipSync(files,{level:0});
  }
  async function sanitize(doc,options,before=Privacy.audit(doc,bytes)){
    const copy=Privacy.prepare(doc,options);
    const inputs=copy.assets,outputs={},cache=new Map(),referenced=new Set(),preserve=/** @type {any[]} */([]);
    async function use(old,b=/** @type {any} */(null)){
      const a=inputs[old];
      if(!a)throw Error('工程有缺图，请先修复。');
      referenced.add(old);
      const box=options.crops&&b?.imageCrop?cropBox(a,b.imageCrop):null;
      const key=old+':'+JSON.stringify(box);
      if(!cache.has(key)){
        const asset=await encode(a,box,options,uid());
        outputs[asset.id]=asset;cache.set(key,asset.id);
      }
      if(box)Privacy.rebase(b,a,box);
      if(b&&(box||options.paths))delete b.imageSource;
      return cache.get(key);
    }
    for(const b of Privacy.refs(copy))b.imageAssetId=await use(b.imageAssetId,b);
    if(copy.logo?.assetId)copy.logo.assetId=await use(copy.logo.assetId);
    if(copy.identity?.secondaryAssetId)copy.identity.secondaryAssetId=await use(copy.identity.secondaryAssetId);
    if(!options.orphans)for(const old of Object.keys(inputs)){
      // Even if orphans are retained, never restore the source of a removed
      // backup page or a cropped image as an unreferenced file.
      if(!referenced.has(old)&&old!==doc.logo?.assetId&&old!==doc.identity?.secondaryAssetId&&!Privacy.refs(doc).some(n=>n.imageAssetId===old))preserve.push(await encode(inputs[old],null,options,uid()));
    }
    copy.assets=outputs;
    const payload=packageCopy(copy,preserve);
    const reread=(await archive.open(payload)).doc;
    const after=Privacy.audit(reread,bytes);
    for(const key of Object.keys(labels))if(options[key]&&after[key])throw Error('复核失败：'+labels[key]);
    return {payload,audit:{before,after,selected:options,slides:reread.slides.length,images:Object.keys(reread.assets).length}};
  }
  async function clean(base64){
    const raw=Uint8Array.fromBase64(base64);
    const {doc,kind}=await archive.open(raw);
    if(kind!=='deck')throw Error('请选择 .noteslide 文稿。');
    const before=Privacy.audit(doc,bytes);
    if(raw[0]===80){
      const files=archive.unzip(raw);
      const source=JSON.parse(new TextDecoder().decode(files['project.json']));
      const media=Object.keys(files).filter(k=>k.startsWith('assets/')&&files[k].length);
      const live=new Set(Privacy.refs(doc).map(n=>source.assets[n.imageAssetId]?.src));live.add(source.assets[doc.logo?.assetId]?.src);live.add(source.assets[doc.identity?.secondaryAssetId]?.src);
      before.orphans=media.filter(k=>!live.has(k)).length;
      before.metadata=media.filter(k=>Privacy.metadata(files[k])).length;
    }
    const {payload,audit}=await sanitize(doc,defaults,before);
    return {encoded:payload.toBase64(),audit};
  }
  function bind(api,hide){
    $('sanitize').onclick=event=>{hide();host.run(async()=>{
      await host.hydrate();
      const before=Privacy.audit(project,bytes),options={...defaults};
      const modal=element(document.body,'dialog','editOnly personalDialog');modal.id='publicAudit';
      element(modal,'h2','','公开分享脱敏检查');
      element(modal,'p','','仅生成独立副本，原稿不会被修改。');
      for(const [key,label] of Object.entries(labels)){
        const row=element(modal,'label','auditItem');
        const input=element(row,'input');input.type='checkbox';input.checked=options[key];input.name=key;
        input.onchange=()=>options[key]=input.checked;
        element(row,'span','',label);element(row,'strong','',before[key]);
      }
      element(modal,'p','auditHint','同图若有未裁切的可见副本，仍会保留完整画面。请另行检查正文、图中文字与联系方式。');
      const actions=element(modal,'div','personalActions');
      button(actions,'','取消','取消',()=>modal.close());
      button(actions,'makePublic','保存脱敏副本','保存脱敏副本',e=>{
        modal.close();
        host.run(async()=>{
          const {payload}=await sanitize(project,options,before);
          if(api){if(!await api.publicCopy(payload,host.exportOptions(e.shiftKey||event.shiftKey)))return}
          else downloadBlob(new Blob([payload]),'NoteSlide_public.noteslide');
          message('已按选择项生成公开副本。');
        });
      }).className='primary';
      modal.onclose=()=>modal.remove();
      modal.showModal();
    })};
  }
  return {bind,clean};
})();
Object.assign(globalThis,{PublicCopy});
