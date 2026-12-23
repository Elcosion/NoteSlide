'use strict';

// The exporter consumes the expanded v4 model and already resolved originals.
// No file access, application state, random IDs or clocks are involved.
const MarkdownExport=(()=>{
  const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg'};
  const encode=c=>'&#'+c.charCodeAt(0)+';';
  function richText(doc,mode='body'){
    return (doc?.blocks||[]).map(b=>{
      const list=b.listType||doc.listType;
      const prefix=list==='number'?'1. ':list==='bullet'?'- ':'';
      const content=b.runs.map(r=>{
        if(r.type==='math'){
          const delim=r.displayMode?'$$':'$';
          return delim+r.latex+delim;
        }
        // Reserve literal delimiters without escaping characters in TeX.
        let text=r.text.replace(/&(?=#\d+;)|\$|\*(?=\*)/g,encode);
        if(mode==='cell'||mode==='label')text=text.replace(/\|/g,encode);
        if(mode==='caption')text=text.replace(/\]/g,encode);
        if(mode==='title')text=text.replace(/\{/g,encode);
        return r.bold&&text?'**'+text+'**':text;
      }).join('');
      return prefix+content.replace(/^(?:#|>|-+(?=\s|$)|\*(?=\s)|<(?=!-- ns )|\x60(?=\x60\x60)|\|)/,s=>encode(s[0])+s.slice(1))
        .replace(/^(\d+)\.(?=\s)/,'$1&#46;').replace(/^!\[/,'!&#91;');
    }).join(['label','caption','cell','title'].includes(mode)?'&#10;':'\n');
  }
  function scalar(value){
    if(typeof value!=='string')return JSON.stringify(value).replace(/ #/g,' \\u0023');
    if(value.includes('\n'))return '|-\n  '+value.split('\n').join('\n  ');
    if(/^[\w-]+$/.test(value)&&!/^(true|false|null|\d+)$/i.test(value))return value;
    return "'"+value.replace(/'/g,"''")+"'";
  }
  function splits(root){
    const list=/** @type {any[]} */([]);
    function walk(n){
      if(n?.type!=='split')return;
      list.push({direction:n.direction,weights:n.weights,autoLayout:n.autoLayout});
      n.children.forEach(walk);
    }
    walk(root);
    if(list.some(s=>s.autoLayout===false||s.weights.some(w=>w!==s.weights[0])&&!s.autoLayout))return list;
  }
  function table(t){
    const rows=t.rows.map(row=>row.map(d=>richText(d,'cell')));
    const opts=/** @type {any} */({});
    if(t.hasHeaderRow===false)opts.hasHeaderRow=false;
    if(t.merges?.length)opts.merges=t.merges;
    if(t.compact)opts.compact=true;
    if(t.striped)opts.striped=true;
    if(t.colAligns?.includes('decimal'))opts.colAligns=t.colAligns;
    if(t.colWeights?.some(w=>w!==t.colWeights[0]))opts.colWeights=t.colWeights;
    return {table:rows,...opts};
  }
  function files(doc,assetsDir='assets',source=a=>a.src){
    const out=/** @type {string[]} */([]),saved=new Map();
    const prop=(key,value)=>{if(value!=null)out.push(key+': '+scalar(value))};
    function image(n){
      const a=doc.assets[n.imageAssetId];
      if(!a)return {};
      if(!saved.has(a.id)){
        const src=source(a);
        if(!extensions[a.mimeType]||!/^[\w-]{1,128}$/.test(a.id)||!src.startsWith('data:'+a.mimeType+';base64,'))throw Error('未解析的图片资源');
        saved.set(a.id,{name:'figure-'+a.id+'.'+extensions[a.mimeType],base64:src.slice(src.indexOf(',')+1)});
      }
      const name=saved.get(a.id).name;
      const path=assetsDir?assetsDir.replace(/\\/g,'/').replace(/\/+$/,'')+'/'+name:name;
      return {image:path,annotations:n.annotations?.length?n.annotations:undefined,magnifiers:n.magnifiers?.length?n.magnifiers:undefined,
        imageCrop:n.imageCrop,imageTransform:n.imageTransform,plotBox:n.plotBox};
    }
    function free(n){
      const base={id:n.id,type:n.type,rect:n.rect,zIndex:n.zIndex,locked:n.locked};
      if(n.type==='free-table')return {...base,...table(n.table),colAligns:n.table.colAligns,highlightRows:n.table.highlightRows,verticalAlign:n.table.verticalAlign};
      if(n.type==='free-image')return {...base,...image(n),radiusPt:n.radiusPt,border:n.border,shadow:n.shadow};
      return {...base,text:richText(n.doc),defaultFontSizePt:n.defaultFontSizePt,paddingPt:n.paddingPt,verticalAlign:n.verticalAlign,backgroundColor:n.backgroundColor};
    }
    function card(c){
      const blocks=c.blocks,find=k=>blocks.find(b=>b.kind===k||b.type===k);
      const title=find('title'),step=find('step'),metric=find('metric'),pic=find('image'),t=find('table');
      const caption=pic?find('caption'):null;
      const body=blocks.find(b=>b.type==='text'&&![title,step,metric,caption].includes(b));
      const extras=blocks.filter(b=>![title,step,metric,pic,t,caption,body].includes(b));
      const align=(body||t||caption)?.verticalAlign;
      const attrs=['id='+c.id];
      if(c.cardKey)attrs.push('cardKey='+c.cardKey);
      if(c.tinted!=null)attrs.push('tinted='+String(c.tinted));
      if(c.revealStep!=null)attrs.push('step='+c.revealStep);
      if(align)attrs.push('align='+align);
      const heading=richText(title?.doc,'title');
      out.push('','### '+(heading?heading+' ':'')+'{'+attrs.join(' ')+'}');
      const {image:path,...picture}=pic?image(pic):{image:null};
      const {table:rows,...opts}=t?table(t):{table:null};
      const meta=JSON.stringify({...opts,...picture,stepLabel:step?richText(step.doc):undefined,metric:metric?richText(metric.doc):undefined,
        aiLock:c.aiLock,splits:splits(c.contentTree),
        extraBlocks:extras.length?extras.map(b=>b.type==='image'?image(b):b.type==='table'?{...table(b),colAligns:b.colAligns,highlightRows:b.highlightRows}:
          {kind:b.kind,body:richText(b.doc)}):undefined});
      if(meta!=='{}')out.push('<!-- ns '+meta+' -->');
      if(path)out.push('!['+richText(caption?.doc,'caption')+']('+path+')');
      if(body)out.push(richText(body.doc));
      if(rows){
        out.push('');
        const row=cells=>'| '+cells.join(' | ')+' |';
        rows.forEach((cells,i)=>{
          out.push(row(cells)+(t.highlightRows?.includes(i)?' {highlight}':''));
          if(!i)out.push(row(cells.map((_,j)=>({center:':---:',right:'---:',left:':---'})[t.colAligns?.[j]]||'---')));
        });
      }
    }
    out.push('---');
    prop('title',doc.meta.title);
    prop('meetingAndDate',doc.meta.meetingAndDate);
    prop('surface',doc.theme.surface?.presetId);
    prop('theme',doc.theme.presetId);
    if(doc.theme.presetId==='custom')prop('palette',doc.theme.palette);
    prop('hideAllAccents',doc.theme.hideAllAccents);
    prop('cjkFont',doc.typography?.cjkFont);prop('latinFont',doc.typography?.latinFont);
    prop('defaultRevealEnabled',doc.defaultRevealEnabled);
    prop('transition',doc.transition);prop('footer',doc.footer);prop('progressBar',doc.progressBar);
    for(const s of doc.slides){
      out.push('---');
      prop('layout',s.sourceTemplate||'blank');prop('id',s.id);
      prop('slideKey',s.slideKey);prop('aiLock',s.aiLock);
      for(const n of s.elements){
        if(n.type!=='text')continue;
        const field=n.role==='ack'?'thanks':n.role?.split('-').at(-1);
        if(field)prop(field,richText(n.doc,'field'));
      }
      if(!s.elements.some(n=>n.role?.endsWith('-title')))prop('hideTitle',true);
      prop('backup',s.isBackup);prop('reveal',s.revealEnabled);
      if(s.citation)prop('citation',richText(s.citation,'field'));
      if(s.notes)prop('notes',s.notes);
      if(s.freeElements?.length)prop('freeElements',s.freeElements.map(free));
      prop('splits',splits(s.bento));
      const banner=aiBanner(s);
      for(const c of s.elements)if(c.type==='card'&&c!==banner)card(c);
      if(banner){
        const attrs={id:banner.id,step:banner.revealStep,cardKey:banner.cardKey,aiLock:banner.aiLock};
        const [label,body]=banner.blocks;
        out.push('','> '+richText(label?.doc,'label')+' | '+richText(body?.doc,'label')+' <!-- ns-footer '+JSON.stringify(attrs)+' -->');
      }
      out.push('');
    }
    return {markdown:out.join('\n'),assets:[...saved.values()]};
  }
  return {files};
})();
