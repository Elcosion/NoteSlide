'use strict';
// Only this boundary interprets historical project formats. The caller owns
// validation of common v4 fields. Input and its original assets stay untouched.
function legacyProject(input) {
  const p=structuredClone(input);
  p.footer??={text:p.meta.meetingAndDate||'',showFooterText:true,showPageNumber:true,pageNumberFormat:'number',hideOnCover:true};
  if(p.schemaVersion===2){
    for(const s of p.slides){
      s.layoutConfig??={};
      s.layoutConfig.visibleCount??=classic(s)?(s.layoutConfig.columnWeights?.length??s.cards.length):s.cards.length;
    }
    return p;
  }
  if(p.schemaVersion!==1) throw Error('未知的示例数据版本');
  for (const s of p.slides) {
    for(const obj of [s.header,s.coverFields,...allCards(s)].filter(Boolean)){
      for(const [key,runs] of Object.entries(obj)){
        if(!Array.isArray(runs)) continue;
        const doc=rich();
        for(const r of runs) r.text.split('\n').forEach((text,i)=>{
          if(i) doc.blocks.push({runs:[]});
          if(text) doc.blocks[doc.blocks.length-1].runs.push({...r,type:'text',text});
        });
        obj[key]=doc;
      }
    }
    equalize(s,s.cards.length);
  }
  p.schemaVersion=2;
  return p;
}
function migrate(input,validate){
  const legacy=[1,2].includes(input.schemaVersion);
  const p=legacy?legacyProject(input):structuredClone(input);
  if(![2,3,4].includes(p.schemaVersion))throw Error('未知的工程版本');
  if(p.schemaVersion<4)validate?.(p);
  p.slides=p.slides.map(s=>{
    if(p.schemaVersion===4)return Bento.revive(s);
    if(legacy)return Bento.upgrade(expandSlide(s),true);
    Bento.upgrade(s);
    if(!s.templateBounds){
      // Free V3 layouts can become shorter when a separate text box is
      // wrapped. Before the first render, reserve a full line for metrics.
      for(const c of Object.values(s.cards)){
        const tree=c.contentTree;
        if(tree?.direction!=='col'||tree.children.length!==2)continue;
        const [metric,body]=tree.children.map(n=>n.block);
        if(metric?.kind!=='metric'||body?.type!=='text')continue;
        const first=1.32*(metric.doc.fontSizePt||metric.defaultFontSizePt);
        const rest=metric.rect.h+body.rect.h-first;
        if(metric.rect.h<first&&rest>=1.3*(body.doc.fontSizePt||body.defaultFontSizePt)){
          tree.weights=[first,rest];Bento.layout(s);
        }
      }
    }
    return s;
  });
  p.schemaVersion=4;
  return p;
}

function validateLegacySlide(s,{check,unique,validAccent,validImage,validText}){
  function validateConfig(s,cfg){
    const n=cfg.visibleCount;
    check(typeof cfg==='object'&&!Array.isArray(cfg)&&Number.isInteger(n)&&n>=0&&(coverPage(s)||n<=limits(s)));
    if(cfg.columnWeights) check(Array.isArray(cfg.columnWeights)&&(!classic(s)||cfg.columnWeights.length===n)&&
      cfg.columnWeights.every(v=>Number.isFinite(v)&&v>0&&v<=100000));
    if(cfg.rowHeight!=null) check(Number.isFinite(cfg.rowHeight));
    for(const x of [cfg.mediaRatio,...Object.values(cfg.mediaOverrides||{})]){
      if(x!=null) check(x>=.28&&x<=.89&&Number.isFinite(x));
    }
  }
  check(s.layout!=='blank'&&Object.hasOwn(layouts,s.layout)&&Array.isArray(s.cards)&&s.header&&(!coverPage(s)||s.coverFields)&&(!hasFooter(s)||s.footerNote));
  check(s.layoutMemory==null||(typeof s.layoutMemory==='object'&&!Array.isArray(s.layoutMemory)));
  for(const [layout,info] of Object.entries(s.layoutMemory||{})){
    check(Object.hasOwn(layouts,layout)&&layout!==s.layout&&(!hasFooter({layout})||s.footerNote));
    validateConfig({layout},info.config);
  }
  check(s.layoutConfig.visibleCount<=s.cards.length);
  check(s.cards.every(c=>c&&typeof c==='object'));
  validateConfig(s,s.layoutConfig);
  for(const c of allCards(s)){
    unique(c.id);
    validAccent(c);
    validImage(c);
  }
  for(const obj of [s.header,s.coverFields,...allCards(s)].filter(Boolean)){
    check(typeof obj==='object'&&!Array.isArray(obj));
    for(const key of ['title','body','caption','metric','stepLabel','subtitle','thanks','eyebrow','authors','affiliation']){
      if(obj[key]!=null) validText(obj[key]);
    }
  }
}
