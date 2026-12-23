'use strict';

// Only decode the declarative markup here. The caller resolves paths relative
// to the input file, sanitizes SVG and passes the result to compileAI.
const globalKeys=new Set(['title','meetingAndDate','template','surface','theme','cjkFont','latinFont','hideAllAccents','transition','palette','footer','progressBar','defaultRevealEnabled']);
const pageKeys=new Set(['id','slideId','slideKey','aiLock','splits','freeElements','hideTitle','layout','title','subtitle','eyebrow','authors','affiliation','number','lead','contact','thanks','reveal','backup','citation','notes']);
const choices={
  surface:['apple-light','dark-keynote','swiss-paper','pure-white'],
  theme:['bright','coast','aurora','sunset','projector','mono-blue','custom'],
  transition:['none','fade','push'],
  cjkFont:['sans','serif','kai','fangsong','round'],
  latinFont:['sans','serif','mono','calibri','georgia'],
  align:['auto','top','middle','bottom'],
  layout:['cover-minimal','section-divider','three-column-cards','two-figure-compare','single-figure-conclusion','four-metrics','four-grid','six-grid','wide-figure-two-notes','side-figure-notes','summary-split','thank-you-minimal','blank']
};
/** @returns {never} */
function fail(index,message){
  throw new SyntaxError('NoteSlide Markdown 第 '+(index+1)+' 行，'+message);
}
function valueOfKey(key,value,index){
  if(['aiLock','freeElements','splits','palette','footer','progressBar'].includes(key)){
    try{
      const result=JSON.parse(value);
      if(['freeElements','splits','palette'].includes(key)?Array.isArray(result):
        result&&typeof result==='object'&&!Array.isArray(result))return result;
    }catch{/* Report the Markdown source line below. */}
    fail(index,'无效的 JSON 字段 '+key);
  }
  if(['hideTitle','defaultRevealEnabled','hideAllAccents','backup','reveal','tinted'].includes(key)){
    if(!/^(true|false)$/i.test(value))fail(index,key+' 需为 true 或 false');
    return value.toLowerCase()==='true';
  }
  if(key==='step'){
    if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))fail(index,'step 需为非负整数');
    return Number(value);
  }
  if(key==='template'&&!/\.nstpl$/i.test(value))fail(index,'template 需为 .nstpl 路径');
  if(Object.hasOwn(choices,key)&&!choices[key].includes(value))fail(index,'无效的 '+key+' 值 '+value+'，可用值为 '+choices[key].join(' / '));
  return value;
}
function globals(deck,key,value){
  switch(key){
    case 'title':case 'meetingAndDate':(deck.meta??={})[key]=value;break;
    case 'surface':(deck.theme??={}).surfacePreset=value;break;
    case 'theme':(deck.theme??={}).presetId=value;break;
    case 'palette':case 'hideAllAccents':(deck.theme??={})[key]=value;break;
    case 'cjkFont':case 'latinFont':(deck.typography??={})[key]=value;break;
    default:deck[key]=value;
  }
}
// YAML scalar subset: strip surrounding quotes without interpreting TeX and
// Windows paths as escape sequences. A hash in a quoted title is literal.
function scalar(text,index){
  const quote=text[0];
  if(quote!=='"'&&quote!=="'")return text.replace(/\s+#.*$/,'').trim();
  const close=text.match(quote==='"'?/"(?:\s+#.*)?$/:/'(?:\s+#.*)?$/);
  if(!close?.index)fail(index,'属性值的引号未闭合');
  const value=text.slice(1,close.index);
  return quote==="'"?value.replace(/''/g,"'"):value.replace(/\\"/g,'"');
}
function cardHeading(heading,index){
  const card={};
  const seen=new Set();
  let title=heading.trim();
  while(true){
    const attr=title.match(/(?:^|\s)\{([^{}]*)\}$/);
    if(!attr)break;
    title=title.slice(0,attr.index).trimEnd();
    for(const token of attr[1].trim().split(/\s+/)){
      const [key,value,...extra]=token.split('=');
      if(!['id','cardId','cardKey','tinted','step','align'].includes(key)||extra.length||!value&&key!=='tinted')fail(index,'未知卡片属性 '+token);
      if(seen.has(key))fail(index,'卡片属性重复 '+key);
      seen.add(key);
      card[key==='align'?'verticalAlign':key]=valueOfKey(key,value??'true',index);
    }
  }
  if(title)card.title=title;
  return card;
}
// Split pipes only outside math. Escaped pipes in regular Markdown become
// literals, but TeX commands such as \| must reach KaTeX unchanged.
function tableRow(line){
  const marked=/\{highlight\}\s*$/.test(line);
  let text=line.replace(/\{highlight\}\s*$/,'').trim();
  if(text.startsWith('|'))text=text.slice(1);
  if(text.endsWith('|')&&!text.endsWith('\\|'))text=text.slice(0,-1);
  const cells=[''];
  for(const token of text.match(/\$\$[^$]+\$\$|\$[^$]+\$|\\\||[^$\\|]+|./g)||[]){
    if(token==='|')cells.push('');
    else cells[cells.length-1]+=token==='\\|'?'|':token;
  }
  return {cells:cells.map(c=>c.trim()),marked};
}
const rule=cell=>/^:?-+:?$/.test(cell);
function readTable(lines,start,card){
  if(card.table)fail(start,'同一便签只支持一个表格，请用 ### 另起便签');
  const rows=/** @type {string[][]} */([]);
  let i=start;
  while(i<lines.length){
    const line=lines[i].trim();
    if(!line.includes('|')||i>start&&/^(?:>|###|!\[|\$\$|<!-- ns )/.test(line))break;
    const {cells,marked}=tableRow(line);
    if(rows.length&&cells.length!==rows[0].length)fail(i,'表格列数不一致');
    if(i===start+1&&cells.every(rule)){
      if(!card.colAligns&&cells.some(c=>c.includes(':')))card.colAligns=cells.map(c=>c.endsWith(':')?c.startsWith(':')?'center':'right':'left');
    }else{
      if(marked)(card.highlightRows??=[]).push(rows.length);
      rows.push(cells);
    }
    i++;
  }
  card.table=rows;
  return i;
}

function parseMarkdown(text){
  if(typeof text!=='string')throw new TypeError('NoteSlide Markdown 需要文本输入');
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
  const deck=/** @type {any} */({slides:[]});
  let i=0;
  function skip(){while(i<lines.length&&!lines[i].trim())i++}
  function properties(global,slide=/** @type {any} */(null)){
    const seen=new Set(),start=i;
    while(i<lines.length){
      const line=lines[i].trim();
      if(!line||global&&line.startsWith('#')){i++;continue}
      if(global&&line==='---'){i++;return}
      const heading=!global&&line.match(/^(#{1,2})\s+(.+)$/);
      const pair=heading?[line,heading[1]==='#'?'title':'subtitle',heading[2]]:line.match(/^([A-Za-z_]\w*)\s*:\s*(.*)$/);
      if(!pair){
        if(global)fail(i,'全局属性应为 key: value');
        return;
      }
      const [,key,raw]=pair;
      const at=i++;
      if(!(global?globalKeys:pageKeys).has(key))fail(at,'未知属性 '+key);
      if(seen.has(key))fail(at,'属性重复 '+key);
      seen.add(key);
      let value=heading?raw:scalar(raw.trim(),at);
      if(!heading&&/^[|>][-+]?$/.test(raw)){
        const block=/** @type {string[]} */([]);
        const indent=lines[at].search(/\S/);
        while(i<lines.length&&(!lines[i].trim()||lines[i].search(/\S/)>indent))block.push(lines[i++]);
        const width=block.reduce((min,s)=>s.trim()?Math.min(min,s.search(/\S/)):min,Infinity);
        value=block.map(s=>s.slice(width)).join(raw[0]==='>'?' ':'\n').trimEnd();
      }
      const parsed=valueOfKey(key,value,at);
      if(global)globals(deck,key,parsed);
      else if(slide)slide[key==='reveal'?'revealEnabled':key==='backup'?'isBackup':key]=parsed;
    }
    if(global)fail(start-1,'全局属性块缺少结束行 ---');
  }
  skip();
  if(lines[i]?.trim()==='---'){i++;properties(true);skip()}
  while(i<lines.length){
    if(lines[i].trim()==='---'){i++;skip();continue}
    const slide=/** @type {any} */({layout:'blank'});
    properties(false,slide);
    let active;
    function card(){
      if(!active){active={};(slide.cards??=[]).push(active)}
      return active;
    }
    function append(line){
      const target=card();
      target.body=target.body?target.body+'\n'+line:line;
    }
    while(i<lines.length&&lines[i].trim()!=='---'){
      const at=i++,line=lines[at].trim();
      if(!line){if(active?.body)active.body+='\n';continue}
      if(/^#{1,2}(?:\s|$)/.test(line))fail(at,'页面标题应位于正文前，请确认是否缺少分隔行 ---');
      if(/^###(?:\s|$)/.test(line)){
        active=cardHeading(line.slice(3),at);
        (slide.cards??=[]).push(active);
        continue;
      }
      // Optional attributes preserve GUI-specific styling without mixing it
      // into the editable body, math, image link or pipe table.
      if(line.startsWith('<!-- ns ')){
        const options=valueOfKey('aiLock',line.slice(8).replace(/\s*-->$/,''),at);
        const allowed=['aiLock','stepLabel','metric','merges','compact','striped','colWeights','colAligns',
          'hasHeaderRow','annotations','imageCrop','imageTransform','plotBox','magnifiers','extraBlocks','splits'];
        if(!active||Object.keys(options).some(k=>!allowed.includes(k)))fail(at,'无效的便签附加属性');
        Object.assign(active,options);
        continue;
      }
      if(line.startsWith('>')){
        const split=line.indexOf('|');
        if(split<0||!line.slice(split+1).trim())fail(at,'结论条格式应为 > 标签 | 正文');
        if(slide.footerNote)fail(at,'每页仅支持一个结论条');
        const left=line.slice(1,split).trim();
        const right=line.slice(split+1).trim();
        const meta=right.match(/\s+<!-- ns-footer (.*) -->$/);
        const settings=meta?valueOfKey('aiLock',meta[1],at):{};
        if(Object.keys(settings).some(k=>!['id','step','cardKey','aiLock'].includes(k)))fail(at,'无效的结论条属性');
        slide.footerNote={...settings,label:meta?left:left||'结论',body:meta?right.slice(0,meta.index):right};
        continue;
      }
      if(line.startsWith('![')||line.startsWith('```')){
        const target=card();
        if(target.image||target.svg)fail(at,'同一便签只支持一张图，请用 ### 另起便签');
        if(line.startsWith('![')){
          const match=line.match(/^!\[([^\]]*)\]\((.+)\)\s*(\{trim\})?$/);
          if(!match)fail(at,'图片应为 ![图注](本地路径){trim}');
          target.image=match[2].trim().replace(/^<(.+)>$/,'$1');
          const pdf=target.image.match(/^(.*\.pdf)#page=([1-9]\d*)$/i);
          if(pdf){target.image=pdf[1];target.pdfPage=Number(pdf[2])}
          if(!target.image||/^(?:[a-z]+:\/\/|data:|\/\/)/i.test(target.image))fail(at,'请使用本地图片路径');
          if(match[1])target.caption=match[1];
          if(match[3])target.autoTrim=true;
        }else{
          if(!/^```\s*svg$/i.test(line))fail(at,'仅支持 svg 围栏');
          const first=i;
          while(i<lines.length&&lines[i].trim()!=='```')i++;
          if(i===lines.length)fail(at,'SVG 围栏未闭合');
          target.svg=lines.slice(first,i++).join('\n').trim();
          if(!target.svg)fail(at,'SVG 不能为空');
        }
        continue;
      }
      if(line.startsWith('$$')&&!line.includes('$$',2)){
        let formula=line.slice(2);
        while(i<lines.length&&!/^(?:---$|###(?:\s|$))/.test(lines[i].trim())&&!formula.endsWith('$$'))formula+=' '+lines[i++].trim();
        if(!formula.endsWith('$$')||!formula.slice(0,-2).trim())fail(at,'行间公式为空或缺少结束符 $$');
        append('$$'+formula.slice(0,-2).trim()+'$$');
        continue;
      }
      if(line.includes('|')&&(line.startsWith('|')||lines[i]?.includes('|')&&tableRow(lines[i]).cells.every(rule))){
        i=readTable(lines,at,card());continue;
      }
      append(line);
    }
    for(const c of slide.cards??[])if(c.body)c.body=c.body.trimEnd();
    deck.slides.push(slide);
  }
  if(!deck.slides.length)fail(0,'至少需要一页幻灯片');
  return deck;
}
module.exports={parseMarkdown};
