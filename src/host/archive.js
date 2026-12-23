'use strict';
function createArchive(currentProject,flush){
  const types={'image/png':'png','image/jpeg':'jpg','image/svg+xml':'svg','image/webp':'webp'};
  const limit=256*1024*1024, entries=4096;
  const idOK=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x)&&!(x in Object.prototype);
  const hex=x=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x);
  function check(ok,msg='工程结构或数据无效'){if(!ok) throw Error(msg)}
  function bytes(src){return Uint8Array.fromBase64(src.slice(src.indexOf(',')+1))}
  function state(source=currentProject(),defer=false){
    const {assets,...rest}=source;
    const result={...structuredClone(rest),assets:{}}, files=/** @type {Record<string,Uint8Array|string>} */ ({}), seen=new Map();
    let total=0;
    const refs=result.slides.flatMap(allCards);
    const secondary={imageAssetId:result.identity?.secondaryAssetId};
    if(secondary.imageAssetId)refs.push(secondary);
    const logo={imageAssetId:result.logo?.assetId};
    if(logo.imageAssetId)refs.push(logo);
    for(const card of refs)for(const field of ['imageAssetId','compareAssetId']){
        const a=assets[card[field]];
        if(!a) continue;
        const src=storage.source(a);
        const key=src.slice(src.indexOf(',')+1);
        if(seen.has(key)){card[field]=seen.get(key);continue}
        seen.set(key,a.id);
        const path='assets/'+a.id+'.'+types[a.mimeType];
        result.assets[a.id]={...a,src:path};
        files[path]=defer?key:bytes(src);
        total+=defer?Math.ceil(key.length*.75):files[path].length;
    }
    if(secondary.imageAssetId)result.identity.secondaryAssetId=secondary.imageAssetId;
    if(logo.imageAssetId)result.logo.assetId=logo.imageAssetId;
    check(total<limit,'工程图片超过 256 MiB，请拆分文稿。');
    return {doc:result,files};
  }
  // Remember only the latest serialized shape of each live slide. Undo,
  // merge and asset deduplication can change a page without a UI dirty event.
  const cachedPages=new WeakMap();
  function parts(source,kind='deck',defer=false){
    check(kind==='deck'||kind==='template','未知的文件类型');
    if(!source||source===currentProject())flush();
    const {doc,files}=state(source,defer);
    const meta={formatVersion:1,kind,appVersion:'5.1.0',schemaVersion:4,slideCount:doc.slides.length,savedAt:new Date().toISOString()};
    files['manifest.json']=fflate.strToU8(JSON.stringify(meta));
    validate(doc);
    if(defer){
      const {slides,...header}=doc;
      const fragments=slides.map((s,i)=>{
        const ref=source.slides[i],signature=JSON.stringify(s);
        const cached=cachedPages.get(ref);
        if(cached?.signature===signature)return cached.json;
        const json=JSON.stringify(Bento.compact(s));
        cachedPages.set(ref,{signature,json});return json;
      });
      files['project.json']=fflate.strToU8(JSON.stringify(header).slice(0,-1)+',"slides":['+fragments.join(',')+']}');
    }else{
      for(const s of doc.slides)Bento.compact(s);
      files['project.json']=fflate.strToU8(JSON.stringify(doc));
    }
    check(Object.keys(files).length<=entries,'工程包最多支持 4094 张不同图片');
    check(Object.values(files).reduce((s,f)=>s+(typeof f==='string'?Math.ceil(f.length*.75):f.length),0)+Object.keys(files).length*400+22<=limit,'工程包超过 256 MiB');
    return files;
  }
  function pack(source,kind='deck'){
    return fflate.zipSync(/** @type {Record<string,Uint8Array>} */(parts(source,kind)),{level:0});
  }
  // Only the three documented entry forms are accepted. Files never reach a disk path.
  const table=Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  function crc32(data){
    let n=-1;
    for(const b of data) n=table[(n^b)&255]^(n>>>8);
    return (~n)>>>0;
  }
  function unzip(raw){
    let total=0;
    const names=new Set();
    const files=fflate.unzipSync(raw,{filter(f){
      check(/^(manifest\.json|project\.json|assets\/(?:[\w-]{1,128}\.(?:png|jpe?g|webp|svg))?)$/.test(f.name)&&!names.has(f.name),'工程包目录异常');
      names.add(f.name);
      total+=f.originalSize;
      check(names.size<=entries&&total<=limit,'工程包过大');
      return true;
    }});
    const view=new DataView(raw.buffer,raw.byteOffset,raw.length);
    let end=raw.length-22;
    while(end>=0 && view.getUint32(end,true)!==0x06054b50) end--;
    check(end>=0 && view.getUint16(end+10,true)===names.size,'ZIP 目录损坏');
    let pos=view.getUint32(end+16,true);
    for(const name of names){
      const f=files[name];
      check(view.getUint32(pos,true)===0x02014b50 && f.length===view.getUint32(pos+24,true)&&crc32(f)===view.getUint32(pos+16,true),'工程包校验失败');
      pos+=46+view.getUint16(pos+28,true)+view.getUint16(pos+30,true)+view.getUint16(pos+32,true);
    }
    check(files['manifest.json']&&files['project.json'],'工程缺少清单或文稿');
    return files;
  }
  function validBox(r,collapsed=false){
    check(r&&[r.x,r.y,r.w,r.h].every(n=>Number.isFinite(n)&&Math.abs(n)<1e6)&&r.w>0&&(r.h>0||collapsed&&r.h===0),'无效画框');
  }
  function validFormula(n){
    check(typeof n.latex==='string');
    renderMath(document.createElement('span'),n.latex,n.displayMode);
  }
  function validText(d){
    check(d&&Array.isArray(d.blocks)&&d.blocks.length && (d.autoFontSize==null||typeof d.autoFontSize==='boolean') && (d.fontSizePt==null||Number.isFinite(d.fontSizePt)&&d.fontSizePt>0&&d.fontSizePt<=1000));
    for(const b of d.blocks){
      check(Array.isArray(b.runs));
      for(const r of b.runs){
        if(r.type==='math') validFormula(r);
        else check(r.type==='text'&&typeof r.text==='string');
      }
    }
  }
  function validImage(c){
    check(!c.imageAssetId||idOK(c.imageAssetId));
    check(c.compareAssetId==null||idOK(c.compareAssetId)&&!!c.imageAssetId,'对比图编号无效');
    check(c.compareSplit==null||Number.isFinite(c.compareSplit)&&c.compareSplit>=0&&c.compareSplit<=1,'对比图分隔比例无效');
    if(c.plotBox)check(PlotBox.valid(c.plotBox),'绘图区无效');
    if(c.magnifiers)check(Inset.valid(c.magnifiers),'无效的放大镜数据');
    if(c.imageSource)check(FigureModel.valid(c.imageSource),'图片来源记录无效');
    if(c.annotations)check(validAnnotations(c.annotations),'图片标注数据无效');
    if(c.imageCrop){
      const {left,right,top,bottom}=c.imageCrop;
      check([left,right,top,bottom].every(v=>Number.isFinite(v)&&v>=0&&v<=.9)&&
        left+right<=.900000001&&top+bottom<=.900000001,'裁切区域无效');
    }
    const t=c.imageTransform;
    if(t) check([t.zoom,t.offsetX,t.offsetY].every(Number.isFinite)&&t.zoom>=(c.plotBox ? .05 : .7)&&t.zoom<=1.6);
  }
  function validAccent(c){
    check(Number.isInteger(c.slot)&&c.slot>=0&&c.slot<6&&(!c.customColor||hex(c.customColor)));
  }
  function validateNode(n,top,unique){
    unique(n.id);
    validBox(n.rect,!top&&n.type==='text'&&(n.kind==='caption'||n.label==='图注'||n.rect?.h===0&&Bento.collapsedHeader(n)));
    if(top) check(Number.isFinite(n.zIndex));
    if(n.locked!=null) check(typeof n.locked==='boolean');
    if(n.verticalAlign!=null)check(['top','middle','bottom','auto'].includes(n.verticalAlign));
    if(n.tinted!=null)check(typeof n.tinted==='boolean');
    if(n.highlightRows!=null)check(n.type==='table'&&Array.isArray(n.highlightRows)&&n.highlightRows.every(i=>Number.isInteger(i)&&i>=0&&i<n.rows.length));
    if(n.type==='image') return validImage(n);
    if(n.type==='table')return check(!top&&validTable(n,validText),'表格数据无效');
    if(n.type==='math') return validFormula(n);
    if(n.type==='text'){
      check(!n.cls||['eyebrow','headline','top'].includes(n.cls));
      check(Number.isFinite(n.defaultFontSizePt)&&n.defaultFontSizePt>0&&n.defaultFontSizePt<=1000);
      return validText(n.doc);
    }
    check(top&&n.type==='card'&&Array.isArray(n.blocks));
    check(!n.cls||['summary','wideNote','conclusion'].includes(n.cls));
    check(n.revealStep===undefined||Number.isSafeInteger(n.revealStep)&&n.revealStep>=0);
    const style=n.style;
    check(style&&hex(style.fill)&&hex(style.borderColor)&&[style.borderWidthPt,style.radiusPt].every(Number.isFinite));
    if(n.accent){
      validAccent(n.accent);
      validBox(n.accent.rect);
      check(['h','v'].includes(n.accent.orientation));
    }
    for(const b of n.blocks) validateNode(b,false,unique);
  }
  function validate(doc){
    if(doc.dataBindings!=null)check(typeof doc.dataBindings==='object'&&!Array.isArray(doc.dataBindings)&&
      Object.entries(doc.dataBindings).every(([key,b])=>DataBinding.validKey(key)&&b&&typeof b.formattedValue==='string'&&
        typeof b.jsonPathOrCell==='string'&&typeof b.sourcePath==='string'),'动态数值记录无效');
    const ids=new Set();
    function unique(id){check(idOK(id)&&!ids.has(id));ids.add(id)}
    check([2,3,4].includes(doc.schemaVersion)&&typeof doc.meta.title==='string'&&typeof doc.meta.meetingAndDate==='string');
    if(doc.variants!=null){
      const variants=new Set();
      check(Array.isArray(doc.variants)&&doc.variants.every(v=>{
        if(!v||typeof v.id!=='string'||!v.id.trim()||variants.has(v.id)||typeof v.name!=='string'||!v.name.trim())return false;
        variants.add(v.id);
        return Array.isArray(v.slideIds)&&v.slideIds.every(id=>typeof id==='string'&&id.trim());
      }),'汇报版本配置无效');
    }
    check(doc.activeVariantId==null||doc.variants?.some(v=>v.id===doc.activeVariantId),'当前汇报版本无效');
    check(doc.defaultRevealEnabled==null||typeof doc.defaultRevealEnabled==='boolean');
    check(doc.transition==null||['none','fade','push'].includes(doc.transition));
    if(doc.theme.surface){
      const t=doc.theme.surface;
      for(const [key,value] of Object.entries(surfacePreset(t.presetId))){
        if(key==='presetId')check(t[key]===value);
        else if(typeof value==='string')check(hex(t[key])||(t.presetId==='pure-white'&&['cardBg','cardBorderColor'].includes(key)&&t[key]==='transparent'));
        else if(typeof value==='number')check(Number.isFinite(t[key])&&t[key]>=0&&t[key]<=100);
        else check(typeof t[key]==='boolean');
      }
    }
    check(doc.theme.hideAllAccents===undefined||typeof doc.theme.hideAllAccents==='boolean');
    check(Array.isArray(doc.theme.palette)&&doc.theme.palette.length===6&&doc.theme.palette.every(hex));
    check(Array.isArray(doc.slides)&&doc.slides.length&&doc.assets&&typeof doc.assets==='object'&&!Array.isArray(doc.assets));
    if(doc.typography){
      check(['sans','serif','kai','fangsong','round'].includes(doc.typography.cjkFont));
      check(['sans','serif','mono','calibri','georgia'].includes(doc.typography.latinFont));
    }
    if(doc.progressBar){
      validAccent(doc.progressBar);
      check(['top','bottom'].includes(doc.progressBar.position)&&typeof doc.progressBar.enabled==='boolean');
    }
    if(doc.identity!=null){
      const v=doc.identity;
      check(typeof v==='object'&&!Array.isArray(v));
      check(v.secondaryAssetId==null||idOK(v.secondaryAssetId));
      check(v.layout==null||['joint','split'].includes(v.layout));
      check(v.badge==null||typeof v.badge==='string'&&v.badge.length<=60);
      check(v.watermark==null||['all','cover','off'].includes(v.watermark));
      check(v.badgeCover==null||typeof v.badgeCover==='boolean');
      check(v.bar==null||typeof v.bar==='boolean');
    }
    if(doc.logo){
      const l=doc.logo;
      check(!l.assetId||idOK(l.assetId));
      validBox(l.rect);
      check(Number.isFinite(l.opacity)&&l.opacity>=.2&&l.opacity<=1);
    }
    const f=doc.footer;
    check(f.align==null||['left','center','right'].includes(f.align));
    check(typeof f.text==='string'&&['number','number-total'].includes(f.pageNumberFormat)&&
      [f.showFooterText,f.showPageNumber,f.hideOnCover].every(x=>typeof x==='boolean'));
    for(const s of doc.slides){
      if(s.freeElements!=null){
        check(Array.isArray(s.freeElements));
        for(const n of s.freeElements){
          check(n&&Number.isFinite(n.zIndex)&&(n.locked==null||typeof n.locked==='boolean'));
          unique(n.id);validBox(n.rect);
          if(n.placement){
            const p=n.placement;
            check(['anchored','free'].includes(p.mode),'自由对象定位无效');
            if(p.mode==='anchored'){
              check(idOK(p.parentCardId),'便签绑定无效');validBox(p.rect);
            }
          }
          if(n.type==='free-image'){
            validImage(n);
            for(const flag of [n.border,n.shadow])check(flag==null||typeof flag==='boolean');
            check(n.radiusPt==null||Number.isFinite(n.radiusPt)&&n.radiusPt>=0);
          }else if(n.type==='free-table'){
            check(n.table?.type==='table');validateNode(n.table,false,unique);
          }else{
            check(n.type==='free-text'&&Number.isFinite(n.defaultFontSizePt)&&n.defaultFontSizePt>0&&n.defaultFontSizePt<=1000);
            check(n.verticalAlign==null||['top','middle','bottom','auto'].includes(n.verticalAlign));
            check(n.paddingPt==null||Number.isFinite(n.paddingPt)&&n.paddingPt>=0);
            check(n.backgroundColor==null||n.backgroundColor==='transparent'||hex(n.backgroundColor));
            validText(n.doc);
          }
        }
      }
      if(s.citation!=null)validText(s.citation);
      check(s.revealEnabled===undefined||typeof s.revealEnabled==='boolean');
      check(s.hideAccents===undefined||typeof s.hideAccents==='boolean');
      unique(s.id);
      check(s.isBackup==null||typeof s.isBackup==='boolean');
      check((s.notes==null||typeof s.notes==='string')&&(s.hideFooter==null||typeof s.hideFooter==='boolean'));
      if(doc.schemaVersion>=3){
        if(s.thankAccent)validAccent(s.thankAccent);
        if(s.sectionAccent)validAccent(s.sectionAccent);
        if(s.headerConfig?.heightPt!=null)check(Number.isFinite(s.headerConfig.heightPt));
        check(Array.isArray(s.elements)&&(!s.stash||Array.isArray(s.stash)));
        check(s.sourceTemplate==null||typeof s.sourceTemplate==='string');
        check(s.backgroundColor==null||hex(s.backgroundColor));
        for(const node of allElements(s)) validateNode(node,true,unique);
        continue;
      }
      validateLegacySlide(s,{check,unique,validAccent,validImage,validText});
    }
  }
  async function restore(data,files,kind='deck'){
    const doc=migrate(data,validate);
    validate(doc);
    await Promise.all(Object.entries(doc.assets).map(async([id,a])=>{
      check(idOK(id)&&a.id===id&&Object.hasOwn(types,a.mimeType)&&typeof a.src==='string');
      let src;
      if(files){
        check(/^assets\/[\w-]+\.(?:png|jpe?g|webp|svg)$/.test(a.src));
        const f=files[a.src];
        if(f) src=f instanceof Uint8Array?'data:'+a.mimeType+';base64,'+f.toBase64():await asDataURL(new Blob([f],{type:a.mimeType}));
      }else if(a.src.startsWith('data:'+a.mimeType+';base64,')) src=a.src;
      else if(sample.assets[id]?.filename===a.filename && a.src==='assets/'+a.filename) src=sample.assets[id].src;
      if(!src){delete doc.assets[id];return}
      if(a.mimeType==='image/svg+xml'&&src.startsWith('data:'))src=sanitizeSvgSource(src);
      // Read intrinsic dimensions on load. Defer full pixel decoding until display.
      const img=new Image();
      const ok=await new Promise(resolve=>{
        img.onload=()=>resolve(true);
        img.onerror=()=>resolve(false);
        img.src=src;
      });
      if(!ok){delete doc.assets[id];return}
      Object.assign(a,{src,width:img.naturalWidth,height:img.naturalHeight});
    }));
    return {doc,kind};
  }
  async function open(raw){
    check(raw.length<=limit,'工程超过 256 MiB');
    const parse=data=>JSON.parse(new TextDecoder().decode(data));
    if(raw[0]!==80) return restore(parse(raw));
    const files=unzip(raw), meta=parse(files['manifest.json']), doc=parse(files['project.json']);
    check(meta.formatVersion===1&&meta.schemaVersion===doc.schemaVersion&&meta.slideCount===doc.slides.length,'清单与工程不符');
    check(meta.kind===undefined||meta.kind==='deck'||meta.kind==='template','未知的文件类型');
    return restore(doc,files,meta.kind);
  }
  // Keep untouched v4 data exactly as authored. Loading a deck for layout may
  // materialize defaults, deduplicate assets or recompute synchronized weights.
  async function patch(raw,doc,edit){
    if(raw[0]!==80)return pack(doc);
    const files=unzip(raw);
    const get=key=>JSON.parse(new TextDecoder().decode(files[key]));
    const source=get('project.json'),meta=get('manifest.json');
    if(source.schemaVersion!==4)return pack(doc);
    const at=edit.index-1;
    if(edit.action==='atomic'){
      // Archive.open normalizes geometry even on unedited siblings. Replay
      // only the actual transaction delta against the original compact data.
      function delta(raw,before,after){
        if(JSON.stringify(before)===JSON.stringify(after))return raw;
        if(!raw||!before||!after||[raw,before,after].some(x=>typeof x!=='object'))return after;
        if([raw,before,after].some(Array.isArray)){
          if(![raw,before,after].every(Array.isArray)||raw.length!==before.length||after.length!==before.length||
            before.some((b,i)=>b?.id!==after[i]?.id||b?.id!==raw[i]?.id))return after;
          return after.map((item,i)=>delta(raw[i],before[i],item));
        }
        const result={...raw};
        for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
          if(!Object.hasOwn(after,k))delete result[k];
          else if(JSON.stringify(before[k])!==JSON.stringify(after[k]))
            Object.defineProperty(result,k,{value:delta(raw[k],before[k],after[k]),enumerable:true,configurable:true,writable:true});
        }
        return result;
      }
      const old=new Map(edit.before.slides.map((s,i)=>[s.id,{slide:s,raw:source.slides[i]}]));
      source.slides=doc.slides.map(s=>{
        const match=old.get(s.id);
        if(match&&JSON.stringify(s)===JSON.stringify(match.slide))return match.raw;
        const next=Bento.compact(structuredClone(s));
        return match?delta(match.raw,Bento.compact(structuredClone(match.slide)),next):next;
      });
      for(const k of ['theme','typography'])if(JSON.stringify(doc[k])!==JSON.stringify(edit.before[k]))source[k]=doc[k];
    }else if(edit.action==='notes')source.slides[at].notes=edit.notes;
    else if(edit.action==='append'){
      for(const slide of doc.slides.slice(source.slides.length))source.slides.push(Bento.compact(structuredClone(slide)));
    }else if(edit.action==='upsert')source.slides[at]=Bento.compact(structuredClone(doc.slides[at]));
    else if(edit.action==='image'){
      const block=aiCards(doc.slides[at])[edit.cardIndex-1].blocks.find(b=>b.type==='image');
      let found=false;
      function replace(n){
        if(!n||typeof n!=='object')return;
        if(n.id===block.id&&n.type==='image'){
          for(const k of ['imageAssetId','imageCrop','imageTransform','annotations','imageSource','magnifiers'])n[k]=block[k];
          found=true;return;
        }
        for(const child of Object.values(n))replace(child);
      }
      replace(source.slides[at]);
      check(found,'找不到原图框，补丁未写入');
    }else throw Error('不支持的补丁');
    const used=new Set(doc.slides.flatMap(allCards).flatMap(b=>[b.imageAssetId,b.compareAssetId]));
    used.add(doc.logo?.assetId);used.add(doc.identity?.secondaryAssetId);
    for(const id of used){
      if(!id||source.assets[id])continue;
      const asset=doc.assets[id],src='assets/'+id+'.'+types[asset.mimeType];
      source.assets[id]={...asset,src};
      files[src]=bytes(storage.source(asset));
    }
    for(const id of Object.keys(source.assets))if(!used.has(id))delete source.assets[id];
    const keep=new Set(Object.keys(source.assets).map(id=>source.assets[id].src));
    for(const name of Object.keys(files))if(name.startsWith('assets/')&&!keep.has(name))delete files[name];
    Object.assign(meta,{slideCount:source.slides.length,appVersion:'5.1.0',savedAt:new Date().toISOString()});
    files['manifest.json']=fflate.strToU8(JSON.stringify(meta));
    files['project.json']=fflate.strToU8(JSON.stringify(source));
    const updated=fflate.zipSync(files,{level:0});
    const reopened=await open(updated);
    for(const id of used)if(id)check(reopened.doc.assets[id],'图片未能回读，补丁未写入');
    return updated;
  }
  return {unzip,pack,patch,open,state,restore,validate,parts};
}
