'use strict';
// Operate on revived decks. Never diff aliases (elements -> cards -> blocks)
// or feed a calculated card rectangle back as an independent author edit.
const DeckDiff=(()=>{
  const equal=(a,b,computed=false)=>{
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
    const keys=new Set([...Object.keys(a),...Object.keys(b)]);
    for(const key of keys){
      if(computed&&(key==='rect'||key==='zIndex'||(key==='weights'&&a.autoLayout&&b.autoLayout)))continue;
      if(!equal(a[key],b[key],computed))return false;
    }
    return true;
  };
  const changed=(a,b,excluded=[],computed=false)=>[...new Set([...Object.keys(a),...Object.keys(b)])]
    .filter(key=>!excluded.includes(key)&&!equal(a[key],b[key],computed));
  const ids=d=>d.slides.map(s=>s.id);
  const byId=(d,id)=>d.slides.find(s=>s.id===id);
  const headers=s=>s.elements.filter(e=>e.type!=='card');
  const plainSize=c=>c.blocks?.reduce((n,b)=>n+(b.doc?.blocks||[]).flatMap(p=>p.runs)
    .reduce((k,r)=>k+(r.text||r.latex||'').length,0),0)||0;
  function describe(a,b,fields){
    if(fields.includes('imageAssetId'))return '替换实验图';
    for(const n of b.blocks||[]){
      const prev=a.blocks?.find(v=>v.id===n.id);
      if(!prev)continue;
      if(prev.imageAssetId!==n.imageAssetId)return '替换实验图';
      if(!equal(prev.annotations,n.annotations)||!equal(prev.magnifiers,n.magnifiers))return '调整图片标注';
      if(!equal(prev.rows,n.rows))return '修改表格数据';
    }
    const delta=plainSize(b)-plainSize(a);
    return delta?(delta>0?'增加文字 ':'精简文字 ')+Math.abs(delta)+' 字':'调整便签';
  }
  const pageLabels={notes:'更新演讲者备注',citation:'更新文献来源',aiLock:'调整 AI 编辑锁',
    freeElements:'调整自由层',isBackup:'调整备用状态',bento:'调整排版',elements:'修改页眉或主标题',revealEnabled:'调整显现方式'};
  function compare(before,after){
    const result=/** @type {any[]} */([]);
    const add=(kind,i,id,fields,summary,extra={})=>result.push({kind,slideIndex:i+1,slideId:id,fields,summary,...extra});
    for(const field of changed(before,after,['slides','assets','meta']))add('global',-1,null,[field],'修改全稿设置');
    const meta=changed(before.meta||{},after.meta||{},['updatedAt','savedAt','createdAt']);
    if(meta.length)add('meta',-1,null,meta,'修改文稿信息');
    const oldIds=new Set(ids(before)),newIds=new Set(ids(after));
    if(!equal([...oldIds].filter(id=>newIds.has(id)),[...newIds].filter(id=>oldIds.has(id))))
      add('order',-1,null,['slides'],'调整页面顺序');
    before.slides.forEach((s,i)=>{if(!newIds.has(s.id))add('remove',i,s.id,['slides'],'删除页面')});
    const imageChanged=n=>[n.imageAssetId,n.compareAssetId].some(id=>id&&before.assets?.[id]?.src!==after.assets?.[id]?.src);
    after.slides.forEach((s,i)=>{
      const a=byId(before,s.id);
      if(!a){add('insert',i,s.id,['slides'],s.isBackup?'新增备用页':'新增页面');return}
      if(!equal(Object.keys(a.cards).sort(),Object.keys(s.cards).sort())||a.sourceTemplate!==s.sourceTemplate){
        add('replace',i,s.id,['cards','bento','sourceTemplate'],'更新版式与便签结构');
        return;
      }
      const page=changed(a,s,['cards','elements']);
      if(!equal(headers(a),headers(s),true))page.push('elements');
      if(!page.includes('freeElements')&&s.freeElements?.some(imageChanged))page.push('freeElements');
      for(const key of page)add('page',i,s.id,[key],pageLabels[key]||'修改页面设置');
      for(const [cardId,c] of Object.entries(/** @type {Record<string,any>} */ (s.cards))){
        const prev=a.cards[cardId],fields=changed(prev,c,['blocks','rect','zIndex'],true);
        if(!equal(prev.blocks,c.blocks,true))fields.push('blocks');
        if(c.blocks?.some(imageChanged))fields.push('imageAssetId');
        if(!fields.length)continue;
        const index=s.elements.filter(x=>x.type==='card').findIndex(x=>x.id===cardId)+1;
        add('card',i,s.id,fields,describe(prev,c,fields),{cardId,cardIndex:index});
      }
    });
    return result;
  }
  function assign(dst,src,keys){
    for(const key of keys){
      if(!Object.hasOwn(src,key))delete dst[key];
      else Object.defineProperty(dst,key,{value:structuredClone(src[key]),writable:true,enumerable:true,configurable:true});
    }
  }
  // Only selected scopes are taken from disk. The other scopes start from the
  // current editor state, preserving unsaved edits made since the last save.
  function merge(local,external,changes){
    const {assets,...data}=local;
    const dest={...structuredClone(data),assets:{...assets}};
    const fromDisk=structuredClone({...external,assets:undefined});
    // Handle an externally replaced asset under the same id without altering
    // an unselected local reference to its old byte stream.
    const mapping=new Map();
    for(const [id,asset] of Object.entries(/** @type {Record<string,any>} */(external.assets))){
      let key=id;
      if(dest.assets[id]&&dest.assets[id].src!==asset.src){
        let n=0;
        do{key='review'+(++n)}while(dest.assets[key]||external.assets[key]);
        mapping.set(id,key);
      }
      dest.assets[key]={...asset,id:key};
    }
    if(mapping.size){
      if(mapping.has(fromDisk.identity?.secondaryAssetId))fromDisk.identity.secondaryAssetId=mapping.get(fromDisk.identity.secondaryAssetId);
      if(mapping.has(fromDisk.logo?.assetId))fromDisk.logo.assetId=mapping.get(fromDisk.logo.assetId);
      for(const s of fromDisk.slides)for(const n of [...s.elements,...s.freeElements||[]]){
        for(const b of n.blocks||[n])for(const key of ['imageAssetId','compareAssetId'])if(mapping.has(b[key]))b[key]=mapping.get(b[key]);
      }
    }
    for(const {kind,slideId,cardId,fields,slideIndex} of changes){
      const src=byId(fromDisk,slideId),at=dest.slides.findIndex(s=>s.id===slideId),s=dest.slides[at];
      if(kind==='global')assign(dest,fromDisk,fields);
      else if(kind==='meta')assign(dest.meta,fromDisk.meta,fields);
      else if(kind==='remove'){if(s)dest.slides.splice(at,1)}
      else if(kind==='insert'||kind==='replace'){
        if(s)dest.slides[at]=src;
        else dest.slides.splice(slideIndex-1,0,src);
      }else if(kind==='order'){
        const queue=ids(fromDisk).map(id=>byId(dest,id)).filter(Boolean);
        dest.slides=dest.slides.map(p=>byId(fromDisk,p.id)?queue.shift():p);
      }else if(!s)throw Error('本地页面已删除，请另存后再载入外部版本。');
      else if(kind==='card'){
        if(!Object.hasOwn(s.cards,cardId))throw Error('本地便签已删除，请另存后再载入外部版本。');
        s.cards[cardId]=src.cards[cardId];
      }else if(fields[0]==='elements')s.elements=headers(src);
      else assign(s,src,fields);
    }
    if(!dest.slides.length)throw Error('文稿至少需要保留一页。');
    for(const s of dest.slides)s.elements=[...headers(s),...Object.values(s.cards)];
    return dest;
  }
  return {compare,merge};
})();
