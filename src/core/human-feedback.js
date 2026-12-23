'use strict';
// Store structure, counts and change fingerprints only. Never persist slide prose.
const HumanFeedback=(()=>{
  function fingerprint(value){
    let h=2166136261;
    for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);
    return (h>>>0).toString(16);
  }
  function snapshot(doc){
    const items=/** @type {any[]} */([]);
    const theme=doc.theme,assets=new Map();
    function imageKey(id){
      if(!assets.has(id))assets.set(id,fingerprint(doc.assets[id]?.src||''));
      return assets.get(id);
    }
    items.push({type:'deck',surface:theme.surface?.presetId||'apple-light',showAccents:!theme.hideAllAccents,
      density:theme.density||'standard',fonts:doc.typography});
    for(const [index,s] of doc.slides.entries()){
      const slideId=s.id;
      const page={type:'page',slideId,slideIndex:index+1,layout:s.sourceTemplate||s.layout,
        density:s.density||'inherit',showAccents:!s.hideAccents,notes:fingerprint(s.notes||''),chars:0};
      items.push(page);
      function add(node,cardId=null){
        const n=node.table||node,type=n.kind||n.role||n.type;
        const entry=/** @type {any} */({slideId,cardId,elementId:node.id,type});
        const value=n.rows?n.rows.flat().map(plain).join('\n'):plain(n.doc);
        if(n.doc||n.rows){
          entry.chars=value.replace(/\s/g,'').length;page.chars+=entry.chars;
          entry.content=fingerprint(value);
          entry.fontSizePt=n.doc?.fontSizePt??n.fontSizePt??n.defaultFontSizePt;
          entry.autoFontSize=n.doc?.autoFontSize;
          if(type==='step')entry.showNumbers=!!value.trim();
          if(n.doc?.listType||n.doc?.blocks.some(b=>b.listType))entry.listStyle=n.doc.blocks.map(b=>b.listType||n.doc.listType||'none');
        }
        if(n.rows)Object.assign(entry,{tableStyle:n.tableStyle||'apple-clean',compact:!!n.compact,colWeights:n.colWeights,striped:n.striped});
        if(n.type.endsWith('image'))Object.assign(entry,{imageFingerprint:imageKey(n.imageAssetId),imageCrop:n.imageCrop||null,
          imageTransform:n.imageTransform||original(),imageRadiusPt:n.radiusPt??(n.type==='image'?5:4)});
        if(n.type.endsWith('image')||node.type.startsWith('free-')||n.type==='card')
          entry.rect=Object.fromEntries(Object.entries(node.rect||{}).map(([k,v])=>[k,Math.round(Number(v)*10)/10]));
        if(n.type==='card')Object.assign(entry,{showAccents:!!n.accent?.visible,inlineNumbers:n.stepLayout!=='stacked'});
        items.push(entry);
      }
      for(const n of [...s.elements,...s.freeElements||[]]){
        add(n);
        for(const b of n.blocks||[])add(b,n.id);
      }
    }
    return JSON.parse(JSON.stringify(items));
  }
  function compare(before,after){
    if(!before)return [];
    const key=o=>JSON.stringify([o.slideId,o.elementId]);
    const old=new Map(before.map(o=>[key(o),o])),changes=/** @type {any[]} */([]);
    function push(o,field,from,to){
      const {type,slideId,cardId,elementId}=o;
      changes.push({type,slideId,cardId,elementId,field,before:from??null,after:to??null});
    }
    for(const row of after){
      const prev=old.get(key(row));
      if(!prev){push(row,'added',null,row.type);continue}
      old.delete(key(row));
      for(const field of new Set([...Object.keys(prev),...Object.keys(row)])){
        if(['slideId','elementId','chars'].includes(field))continue;
        if(JSON.stringify(prev[field])!==JSON.stringify(row[field]))push(row,field,prev[field],row[field]);
      }
    }
    for(const row of old.values()){
      push(row,'removed',row.type,null);
      if(row.type==='step'&&row.showNumbers)push(row,'showNumbers',true,false);
    }
    return changes;
  }
  return {snapshot,compare};
})();
