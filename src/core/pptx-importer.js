'use strict';
// A data-only OOXML reader. Parse a limited tree, never instantiate embedded
// objects, resolve external files, follow URLs or use an XML entity resolver.
const PptxImporter=(()=>{
  const unit=1024*1024;
  const types={png:'png',jpg:'jpeg',jpeg:'jpeg',webp:'webp',svg:'svg+xml'};
  const utf=new TextDecoder('utf-8',{fatal:true});
  const localName=name=>name.split(':').at(-1);
  const decode=value=>value.replace(/&(lt|gt|quot|apos|amp|#x[\da-fA-F]+|#\d+);/g,(_,s)=>
    s[0]==='#'?String.fromCodePoint(s[1]==='x'?parseInt(s.slice(2),16):Number(s.slice(1))):
      ({lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"})[s]);
  function xml(bytes){
    const data=utf.decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(data))throw Error('不允许 XML 外部文档或实体声明');
    const stack=[{tag:'',children:/** @type {any[]} */([]),text:''}];
    const token=/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+/gy;
    let count=0;
    while(token.lastIndex<data.length){
      const str=token.exec(data)?.[0],top=stack[stack.length-1];
      if(!str||++count>500000||stack.length>96)throw Error('PowerPoint XML 无效或过于复杂');
      if(str.startsWith('<!--')||str.startsWith('<?'))continue;
      if(str.startsWith('<![CDATA[')){top.text+=str.slice(9,-3);continue}
      if(str[0]!=='<'){top.text+=decode(str);continue}
      const tag=str.match(/^<\/?([\w:.-]+)/)?.[1];
      if(!tag)throw Error('无效的 XML 标记');
      if(str[1]==='/'){
        if(stack.length<=1||stack.pop()?.tag!==tag)throw Error('PowerPoint XML 标记未闭合');
        continue;
      }
      const a=Object.create(null);
      for(const [,k,d,s] of str.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))a[k]=decode(d??s);
      const child={name:localName(tag),tag,a,children:[],text:''};
      top.children.push(child);if(!str.endsWith('/>'))stack.push(child);
    }
    if(stack.length!==1||stack[0].children.length!==1)throw Error('PowerPoint XML 结构不完整');
    return stack[0].children[0];
  }
  const kids=(n,k)=>(n?.children||[]).filter(c=>c.name===k);
  const child=(n,k)=>n?.children.find(c=>c.name===k);
  function find(n,k){
    if(!n)return;
    if(n.name===k)return n;
    for(const c of n.children){
      const v=find(c,k);if(v)return v;
    }
  }
  function target(part,ref){
    if(!ref)return;
    const value=decodeURIComponent(ref);
    if(/[\\:#?\0]/.test(value)||value.startsWith('//'))return;
    const dirs=value.startsWith('/')?[]:part.split('/').slice(0,-1);
    for(const p of value.split('/')){
      if(p==='..'){if(!dirs.pop())return}
      else if(p&&p!=='.')dirs.push(p);
    }
    if(dirs[0]==='ppt')return dirs.join('/');
  }
  function load(raw,zip){
    if(raw.length>256*unit)throw Error('PPTX 超过 256 MiB，请先拆分文件');
    let total=0;
    const seen=new Set();
    const files=zip.unzipSync(raw,{filter:f=>{
      if(!/^ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|(?:slides|slideLayouts|slideMasters|theme|notesSlides)\/(?:_rels\/)?[\w.-]+\.xml(?:\.rels)?|media\/[^/\\]+\.(?:png|jpe?g|webp|svg))$/i.test(f.name))return false;
      total+=f.originalSize;
      if(seen.has(f.name)||seen.size>=12000||total>256*unit||f.originalSize>(/\.xml/i.test(f.name)?20:64)*unit)throw Error('PPTX 项目重复或展开体积过大');
      seen.add(f.name);return true;
    }});
    const cache=new Map();
    function part(name){
      if(!Object.hasOwn(files,name))return;
      if(!cache.has(name))cache.set(name,xml(files[name]));
      return cache.get(name);
    }
    function relations(name){
      const list=part(name.replace(/([^/]+)$/,'_rels/$1.rels'));
      const links=new Map();
      for(const {a} of kids(list,'Relationship')){
        if(a.TargetMode==='External')continue;
        const key=target(name,a.Target);
        if(key&&Object.hasOwn(files,key))links.set(a.Id,key);
      }
      return links;
    }
    return {files,part,relations};
  }
  const enabled=v=>v==='1'||v==='true';
  const clean=n=>n.blocks.map(p=>p.runs.map(r=>r.text).join('')).join('\n');
  const rgb=n=>/^[a-f\d]{6}$/i.test(n?.a.val)?'#'+n.a.val:undefined;
  function color(n,palette){
    const fill=child(n,'solidFill');
    const key=child(fill,'schemeClr')?.a.val;
    return rgb(child(fill,'srgbClr'))||palette[({tx1:'dk1',tx2:'dk2',bg1:'lt1',bg2:'lt2'})[key]||key];
  }
  function richText(body,palette){
    const blocks=/** @type {any[]} */([]);
    let fontSize=0,align;
    for(const p of kids(body,'p')){
      const props=child(p,'pPr'),def=child(props,'defRPr');
      align??=({ctr:'center',r:'right',l:'left'})[props?.a.algn];
      const listType=child(props,'buAutoNum')?'number':child(props,'buChar')||child(props,'buBlip')?'bullet':null;
      let runs=/** @type {any[]} */([]);
      for(const r of p.children){
        if(r.name==='br'){blocks.push({runs});runs=[];continue}
        const t=child(r,'t');if(!t)continue;
        const prop=child(r,'rPr'),a={...def?.a,...prop?.a};
        const ink=color(prop,palette)||color(def,palette);
        if(!fontSize&&+a.sz>0)fontSize=+a.sz/100;
        runs.push({type:'text',text:t.text,...(ink?{color:ink}:{}),...(a.b?{bold:enabled(a.b)}:{}),
          ...(enabled(a.i)?{italic:true}:{}),...(a.u&&a.u!=='none'?{underline:true}:{}),
          ...(a.baseline>0?{sup:true}:a.baseline<0?{sub:true}:{})});
      }
      blocks.push({runs,...(listType?{listType}:{})});
    }
    return {doc:{blocks:blocks.length?blocks:[{runs:[]}],autoFontSize:true,...(align?{align}:{})},fontSize};
  }
  function tabular(tbl,palette){
    const weights=kids(child(tbl,'tblGrid'),'gridCol').map(col=>+col.a.w);
    const rows=kids(tbl,'tr').map(row=>kids(row,'tc'));
    const cols=weights.length||rows[0]?.length;
    if(!rows.length||!cols||cols*rows.length>10000)throw Error('表格为空或超过 10000 个单元格');
    const merges=/** @type {any[]} */([]);
    const richRows=rows.map((row,i)=>Array.from({length:cols},(_,j)=>{
      const cell=row[j],a=cell?.a||{},colSpan=+a.gridSpan||1,rowSpan=+a.rowSpan||1;
      if(!enabled(a.hMerge)&&!enabled(a.vMerge)&&(colSpan>1||rowSpan>1)&&j+colSpan<=cols&&i+rowSpan<=rows.length)merges.push({row:i,col:j,rowSpan,colSpan});
      return richText(child(cell,'txBody'),palette).doc;
    }));
    const colWeights=weights.length&&weights.every(w=>w>0)?weights.map(w=>w/weights.reduce((a,b)=>a+b,0)):undefined;
    return {richRows,table:richRows.map(r=>r.map(()=>'')),merges,colWeights,hasHeaderRow:enabled(child(tbl,'tblPr')?.a.firstRow)};
  }

  function placements(tree,ref){
    const slots=new Map();
    for(const sp of kids(tree,'sp')){
      const ph=find(sp,'ph')?.a;if(!ph)continue;
      const xfrm=child(child(sp,'spPr'),'xfrm')||ref?.get(ph.type);
      if(xfrm){
        if(ph.type)slots.set(ph.type,xfrm);
        slots.set(ph.idx||'0',xfrm);
      }
    }
    return slots;
  }
  function box(xfrm,map,fallback){
    const a=child(xfrm,'off')?.a,b=child(xfrm,'ext')?.a;
    if(!a||!b)return fallback;
    const x=map.x+a.x*map.sx,y=map.y+a.y*map.sy,w=b.cx*map.sx,h=b.cy*map.sy;
    const left=Math.max(0,x),top=Math.max(0,y),right=Math.min(960,x+w),bottom=Math.min(540,y+h);
    if(![left,top,right,bottom].every(Number.isFinite)||left>=right||top>=bottom)return fallback;
    return {x:left,y:top,w:right-left,h:bottom-top};
  }
  function group(xfrm,map){
    const off=child(xfrm,'off')?.a,ext=child(xfrm,'ext')?.a;
    const start=child(xfrm,'chOff')?.a,unit=child(xfrm,'chExt')?.a;
    if(!off||!start||!(unit?.cx>0&&unit?.cy>0&&ext?.cx>0&&ext?.cy>0))return map;
    const sx=map.sx*ext.cx/unit.cx,sy=map.sy*ext.cy/unit.cy;
    return {sx,sy,x:map.x+off.x*map.sx-start.x*sx,y:map.y+off.y*map.sy-start.y*sy};
  }
  // Only a repeated, small edge label can be inferred without a placeholder.
  // Count distinct slide numbers, so duplicate shapes on one page never vote twice.
  function extractFooter(pages){
    const buckets=new Map(),matches=new Map(),parts=new Set();
    const kinds=new Set(['dt','sldNum','ftr']);
    let numbered=false;
    pages.forEach(({elements},i)=>{
      for(const n of elements){
        if(!n.rich)continue;
        if(kinds.has(n.ph)){matches.set(n,n.ph);continue}
        const {x,y}=n.rect,text=clean(n.rich).trim();
        if(n.isTitle||!text||text.length>72||n.defaultFontSizePt>14||y>27&&y<464.4)continue;
        const kind=/^\d{1,4}(?:\s*\/\s*\d{1,4})?$/.test(text)?'sldNum':
          /^\d{4}[/.-]\d{1,2}[/.-]\d{1,2}$/.test(text)?'dt':'ftr';
        const key=kind==='ftr'?kind+':'+text:kind;
        if(!buckets.has(key))buckets.set(key,[]);
        const groups=buckets.get(key);
        let g=groups.find(g=>Math.abs(g.x-x)<=16&&Math.abs(g.y-y)<=9);
        if(!g){g={x,y,kind,slides:new Set(),items:[]};groups.push(g)}
        g.slides.add(i);g.items.push(n);
      }
    });
    for(const groups of buckets.values())for(const g of groups){
      if(g.slides.size>=Math.max(2,Math.ceil(.4*pages.length)))for(const n of g.items)matches.set(n,g.kind);
    }
    let date='',explicitDate='';
    for(const page of pages){
      page.elements=page.elements.filter(n=>{
        const kind=matches.get(n);
        if(!kind)return true;
        if(!page.flags.isBackup){
          const value=clean(n.rich).trim();
          if(kind==='sldNum')numbered=true;
          else if(kind==='dt'){
              if(n.ph==='dt')explicitDate||=value;
              else date||=value;
            }
          else if(value)parts.add(value);
        }
        return false;
      });
    }
    if(explicitDate||date)parts.add(explicitDate||date);
    return {count:matches.size,numbered,text:[...parts].join(' · ')};
  }
  function parse(raw,zip,base64,mode='bento',autoTrim=false){
    if(!['native','bento'].includes(mode))throw Error('未知的导入模式');
    const {files,part,relations}=load(raw,zip);
    const manifest='ppt/presentation.xml',pres=part(manifest);
    if(!pres)throw Error('缺少 PPTX 演示文稿清单');
    const dims=child(pres,'sldSz')?.a,width=+dims?.cx||12192000,height=+dims?.cy||6858000;
    if(width<1||height<1||!Number.isFinite(width+height))throw Error('幻灯片尺寸无效');
    const links=relations(manifest),ids=kids(child(pres,'sldIdLst'),'sldId');
    const paths=ids.length?ids.map(el=>links.get(el.a['r:id']||Object.entries(el.a).find(([k])=>k.endsWith(':id'))?.[1])):
      Object.keys(files).filter(name=>/^ppt\/slides\/slide\d+\.xml$/i.test(name)).sort((a,b)=>parseInt(a.slice(16))-parseInt(b.slice(16)));
    if(!paths.length||paths.length>1024||paths.some(key=>!/^ppt\/slides\/[^/]+\.xml$/.test(key)))throw Error('无法解析幻灯片顺序或页面过多');
    const palette=Object.create(null);
    for(const c of find(part('ppt/theme/theme1.xml'),'clrScheme')?.children||[]){
      const ink=rgb(c.children[0]);if(ink)palette[c.name]=ink;
    }
    const stats={mode,slides:paths.length,images:0,tables:0,textBoxes:0,notes:0,warnings:/** @type {string[]} */([])};
    const media=new Map();
    let decoded=0;
    function picture(sp,rels,warn){
      const path=rels.get(find(sp,'blip')?.a['r:embed']);
      if(!path?.startsWith('ppt/media/'))return;
      const filename=path.split('/').at(-1),mime=types[filename.split('.').at(-1).toLowerCase()];
      if(!mime)return;
      const bytes=files[path];
      if((decoded+=bytes.length)>256*unit)throw Error('图像引用总量超过 256 MiB，请分段导入');
      if(!media.has(path))media.set(path,'data:image/'+mime+';base64,'+base64(bytes));
      const crop=find(sp,'srcRect')?.a;
      let imageCrop;
      if(crop){
        const [left,top,right,bottom]=['l','t','r','b'].map(k=>(+crop[k]||0)/100000);
        if([left,top,right,bottom].every(v=>v>=0)&&left+right<=.9&&top+bottom<=.9){
          if(left+right+top+bottom>0)imageCrop={left,top,right,bottom};
        }else warn('图片裁切范围需手动复核');
      }
      return {image:filename,url:media.get(path),filename,autoTrim,imageCrop};
    }
    const pages=paths.map((path,i)=>{
      const root=part(path),rels=relations(path),notesPath=[...rels.values()].find(p=>p.startsWith('ppt/notesSlides/'));
      const seen=new Set(),warn=msg=>{if(!seen.has(msg)){stats.warnings.push('第 '+(i+1)+' 页 · '+msg);seen.add(msg)}};
      const notes=kids(find(part(notesPath),'spTree'),'sp').filter(sp=>!['sldImg','sldNum','hdr','ftr','dt'].includes(find(sp,'ph')?.a.type))
        .map(n=>clean(richText(child(n,'txBody'),palette).doc)).filter(Boolean).join('\n');
      if(notes)stats.notes++;
      const layout=[...rels.values()].find(p=>p.startsWith('ppt/slideLayouts/'));
      const master=layout&&[...relations(layout).values()].find(p=>p.startsWith('ppt/slideMasters/'));
      const templates=placements(find(part(layout),'spTree'),placements(find(part(master),'spTree'),null));
      const elements=/** @type {any[]} */([]);
      function read(tree,map){
        for(const sp of tree?.children||[]){
          const props=sp.children.find(n=>n.name.startsWith('nv'));
          if(/^(1|true|on)$/i.test(child(props,'cNvPr')?.a.hidden)){warn('已略过隐藏对象');continue}
          if(sp.name==='grpSp'){read(sp,group(child(child(sp,'grpSpPr'),'xfrm'),map));continue}
          if(sp.name==='AlternateContent'){
            read(child(sp,'Fallback')||child(sp,'Choice'),map);warn('兼容图形请复核');continue;
          }
          if(!['sp','pic','graphicFrame','cxnSp'].includes(sp.name))continue;
          const ph=find(sp,'ph')?.a,type=ph?.type,zIndex=elements.length;
          const xfrm=child(child(sp,'spPr'),'xfrm')||child(sp,'xfrm')||(ph&&templates.get(ph.idx||'0'));
          if(+xfrm?.a.rot||enabled(xfrm?.a.flipH)||enabled(xfrm?.a.flipV))warn('旋转或翻转请复核');
          let rect=box(xfrm,map,null);
          if(!rect){
            rect={x:40,y:Math.min(425,24+zIndex*72),w:880,h:64};
            if(mode==='native')warn('缺少有效对象坐标，已使用参考位置');
          }
          const base={zIndex,rect};
          const tbl=find(sp,'tbl');
          if(tbl){
            elements.push({...base,...tabular(tbl,palette),type:'free-table'});stats.tables++;
          }else if(sp.name==='pic'){
            const pic=picture(sp,rels,warn);
            if(!pic){warn('外链、缺失或不支持的图片已跳过');continue}
            elements.push({...base,...pic,type:'free-image',radiusPt:0});stats.images++;
          }else if(sp.name==='graphicFrame'||find(sp,'oleObj'))warn('SmartArt、图表或嵌入对象需人工复核');
          else{
            const body=child(sp,'txBody'),{doc,fontSize}=richText(body,palette);
            if(find(sp,'oMath')||find(sp,'oMathPara'))warn('Office 公式需手动核对');
            if(!clean(doc).trim()&&!['ftr','dt','sldNum'].includes(type)){
              if(!ph)warn('装饰形状或连接线已省略');
              continue;
            }
            const isTitle=type==='title'||type==='ctrTitle';
            const size=fontSize?fontSize*12700*540/height:isTitle?32:16;
            const anchor=child(body,'bodyPr')?.a.anchor;
            elements.push({...base,type:'free-text',rich:doc,text:'',isTitle,ph:type,
              defaultFontSizePt:Math.min(200,Math.max(5,size)),paddingPt:0,
              verticalAlign:anchor==='ctr'?'middle':anchor==='b'?'bottom':'top',
              backgroundColor:color(child(sp,'spPr'),palette)||'transparent'});
            stats.textBoxes++;
          }
        }
      }
      const tree=find(root,'spTree');
      if(!tree)throw Error('第 '+(i+1)+' 页缺少图形树');
      read(tree,{x:0,y:0,sx:960/width,sy:540/height});
      const flags={notes,isBackup:/^(0|false|off)$/i.test(root.a.show)};
      return {flags,elements,warn};
    });
    const footer=extractFooter(pages);
    stats.textBoxes-=footer.count;
    const variants=pages.map(({flags,elements,warn})=>{
      elements.forEach((n,i)=>n.zIndex=i);
      if(!elements.length)warn('未找到可编辑内容');
      const images=elements.filter(n=>n.image);
      const compact=images.length>=4||elements.some(n=>n.richRows?.length>10);
      const common={...flags,...(compact?{density:'compact'}:{})};
      const bento={...common,...arrange(elements,warn)};
      const r=images[0]?.rect;
      if(images.length===1&&r.w*r.h>960*540*.4&&bento.cards?.length===1&&
        !bento.cards[0].richBody&&!bento.cards[0].richHeading&&!bento.footerNote)bento.fullFigure=true;
      return {bento,native:{...common,layout:'blank',hideTitle:true,freeElements:elements}};
    });
    const slides=variants.map(v=>v[mode]);
    return {stats:{...stats,footers:footer.count},variants,input:{slides,footer:{
      text:footer.text,showPageNumber:footer.numbered||mode==='bento',showFooterText:!!footer.text}}};
  }

  // Reflow is intentionally deterministic. Decide roles before generating any
  // NoteSlide objects, so literal "$", pipes or asterisks never enter a parser.
  function arrange(elements,warn){
    const ordered=[...elements].sort((a,b)=>a.rect.y-b.rect.y||a.rect.x-b.rect.x);
    const text=ordered.filter(n=>n.rich);
    const title=text.find(n=>n.isTitle)||text.find(n=>n.rect.y<=75&&n.rect.h<=99&&
      n.defaultFontSizePt>=15&&clean(n.rich).length<180);
    const sub=text.find(n=>n.ph==='subTitle');
    const richTitle=title?.rich,richSubtitle=sub===title?null:sub?.rich;
    const fields=text.filter(n=>n!==title&&n!==sub);
    const objects=ordered.filter(n=>!n.rich),pics=objects.filter(n=>n.image);
    const conclusion=pics.length===1&&objects.length===1&&fields.length===1&&
      (fields[0].rect.y>=330||clean(fields[0].rich).length<=100)?fields.pop():null;
    const cards=objects.map(n=>({...n}));
    const fullRows=pics.length===objects.length;
    let layout='blank';
    if(conclusion)layout='single-figure-conclusion';
    else if(fullRows&&pics.length===1&&fields.length===2&&fields.every(f=>f.rect.y>pics[0].rect.y+pics[0].rect.h*.8)&&pics[0].rect.w/pics[0].rect.h>2){
      layout='wide-figure-two-notes';
      for(const note of fields.splice(0))cards.push({body:' ',richBody:note.rich});
    }else if(fullRows&&pics.length===1&&fields.length>=2&&fields.length<=3&&pics[0].rect.w/pics[0].rect.h<1.7&&
        fields.every(f=>f.rect.x>=pics[0].rect.x+pics[0].rect.w*.9)){
      layout='side-figure-notes';
      for(const note of fields.splice(0))cards.push({body:' ',richBody:note.rich});
    }
    else if(fullRows&&pics.length===2)layout='two-figure-compare';
    else if(fullRows&&pics.length===3)layout='three-column-cards';
    else if(fullRows&&pics.length===4)layout='four-grid';
    else if(fullRows&&pics.length===6)layout='six-grid';
    else if(!objects.length&&fields.length===3)layout='three-column-cards';
    const merge=(doc,next)=>doc?{blocks:[...doc.blocks,...next.blocks],autoFontSize:true}:next;
    for(const field of fields){
      if(!objects.length){
        const last=cards.at(-1);
        if(cards.length<6)cards.push({body:' ',richBody:field.rich});
        else last.richBody=merge(last.richBody,field.rich);
        continue;
      }
      const r=field.rect;
      const distance=other=>{
        const b=other.rect;
        return Math.abs(r.x+r.w/2-b.x-b.w/2)+Math.min(Math.abs(r.y+r.h-b.y),Math.abs(r.y-b.y-b.h));
      };
      const card=cards.reduce((a,b)=>distance(a)<=distance(b)?a:b);
      if(!card.richHeading&&r.y+r.h<=card.rect.y+6&&clean(field.rich).length<=55){
        card.richHeading=field.rich;card.title=' ';
      }else{
        card.richBody=merge(card.richBody,field.rich);card.body=' ';
      }
    }
    if(cards.length>6){
      warn('单页超过六个图表，已转为保位置模式');
      return {layout:'blank',hideTitle:true,freeElements:elements};
    }
    return {layout,title:'',subtitle:richSubtitle?' ':undefined,hideTitle:!title,
      richTitle,richSubtitle,cards,footerNote:conclusion?{label:'结论',body:' ',rich:conclusion.rich}:undefined};
  }
  function style(doc,input){
    doc.slides.forEach((page,index)=>{
      const source=input.slides[index];
      if(source.density)page.density=source.density;
      if(source.fullFigure)page.fullFigure=true;
      if(source.freeElements){
        page.freeElements.forEach((n,i)=>{
          const ref=source.freeElements[i];
          if(ref.rich)n.doc=ref.rich;
          if(ref.table){n.table.rows=ref.richRows;TableLayout.fit(n.table)}
        });
        return;
      }
      const last=page.bento?.direction==='col'?page.bento.children.at(-1):page.bento;
      const banner=source.footerNote?page.cards[last?.cardId]:null;
      if(banner)banner.blocks[1].doc=source.footerNote.rich;
      const cards=page.elements.filter(n=>n.type==='card'&&n!==banner);
      for(const n of page.elements){
        if(n.role==='page-title'&&source.richTitle)n.doc=source.richTitle;
        if(n.role==='page-subtitle'&&source.richSubtitle)n.doc=source.richSubtitle;
      }
      source.cards.forEach((ref,i)=>{
        const card=cards[i];
        const data=card.blocks.find(b=>b.type==='table');
        if(data){data.rows=ref.richRows;TableLayout.fit(data)}
        const heading=card.blocks.find(b=>b.kind==='title'),body=card.blocks.find(b=>b.kind==='body')||card.blocks.find(b=>b.kind==='caption');
        if(ref.richHeading&&heading)heading.doc=ref.richHeading;
        if(ref.richBody&&body)body.doc=ref.richBody;
        if(card.headerRow&&card.title)card.headerRow.title=card.title.doc;
      });
      Bento.flow(page);
      Bento.layout(page,doc.theme);
    });
    return doc;
  }
  return {parse,style,extractFooter,arrange};
})();
