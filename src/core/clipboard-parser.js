'use strict';
// Respect quoted spreadsheet fields (embedded tabs, escaped quotes and newlines).
function parseTableText(raw){
  const text=raw.replace(/\r\n?/g,'\n').replace(/\n$/,'');
  if(!text)return;
  const delimiter=text.includes('\t')?'\t':!/^\s*\|/.test(text)&&text.includes(',')&&text.includes('\n')?',':null;
  if(delimiter){
    /** @type {string[][]} */
    const rows=[[]];let cell='',quoted=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quoted&&ch==='"'){
        if(text[i+1]==='"'){cell+='"';i++}
        else quoted=false;
      }else if(!quoted&&ch==='"'&&!cell)quoted=true;
      else if(!quoted&&(ch===delimiter||ch==='\n')){
        rows[rows.length-1].push(cell);cell='';
        if(ch==='\n')rows.push([]);
      }else cell+=ch;
    }
    if(quoted)return;
    rows[rows.length-1].push(cell);
    if(delimiter===','&&(rows.length<2||rows[0].length<2||rows.some(row=>row.length!==rows[0].length)))return;
    return {rows};
  }
  const lines=text.trim().split('\n');
  if(!lines.every(line=>line.includes('|')))return;
  const rows=lines.map(s=>s.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'')
    .split(/(?<!\\)\|/).map(item=>item.trim().replace(/\\\|/g,'|')));
  if(rows.some(r=>r.length<2))return;
  let aligns;
  if(rows[1]?.every(cell=>/^:?-+:?$/.test(cell))){
    aligns=rows.splice(1,1)[0].map(s=>s.endsWith(':')?(s.startsWith(':')?'center':'right'):'left');
  }else if(!lines.every(line=>/^\s*\|.*\|\s*$/.test(line)))return;
  return {rows,aligns};
}

function decodeCell(markup){
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return markup.replace(/<br\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'').trim()
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(raw,id)=>{
      const key=id.toLowerCase();
      if(key[0]!=='#')return named[key];
      const n=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
      return n>0&&n<=0x10ffff?String.fromCodePoint(n):raw;
    });
}
function parseHtmlTable(html){
  // Never mount pasted markup, evaluate formulas or follow resource links.
  const content=html.replace(/<!--[\s\S]*?-->|<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
  const start=content.search(/<table\b/i);
  if(start<0)return;
  const body=content.slice(start).split(/<\/table\s*>/i,1)[0];
  const rows=[],spans=new Map();
  let cells=0;
  for(const tr of body.split(/<tr\b[^>]*>/i).slice(1)){
    const row=[];
    const skip=()=>{while(spans.get(row.length)>rows.length)row.push('')};
    for(const match of tr.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)(?=<\/?t[dh]\b|<\/tr\b|$)/gi)){
      skip();
      const span=key=>Math.max(1,Number(new RegExp('\\b'+key+'span\\s*=\\s*["\\x27]?(\\d+)','i').exec(match[1])?.[1]||1));
      const h=span('row'),w=span('col');
      cells+=w*h;
      if(cells>10000)throw Error('表格超过一万格，请分段粘贴。');
      for(let i=0;i<w;i++){
        if(h>1)spans.set(row.length,rows.length+h);
        row.push(i?'':decodeCell(match[2]));
      }
    }
    skip();
    if(row.length)rows.push(row);
  }
  return rows.length?{rows}:undefined;
}
function parseEquation(value){
  const bracket=/^\$\$([\s\S]+)\$\$$|^\\\[([\s\S]+)\\\]$|^\\\(([\s\S]+)\\\)$|^\$([^$\n]+)\$$/.exec(value);
  if(bracket){
    const inner=(bracket.slice(1).find(Boolean)||'').trim();
    return inner||undefined;
  }
  const env=/^\\begin\{(align|equation|gather|cases)\*?\}([\s\S]+)\\end\{\1\*?\}$/.exec(value);
  if(env){
    if(env[1]==='equation')return env[2].trim();
    const e=env[1]==='align'?'aligned':env[1]==='gather'?'gathered':'cases';
    return '\\begin{'+e+'}'+env[2]+'\\end{'+e+'}';
  }
  if(!/[\n$。！？]|[\u3400-\u9fff]|(?:\b[a-zA-Z]{2,}\s+){2}/.test(value)
    && /\\(?:frac|dfrac|sum|int|sqrt|partial|sigma|chi|alpha|beta|gamma|mu|prod|lim|infty)(?![a-zA-Z])/.test(value))return value;
}
/** @param {{text?:string,html?:string,files?:ArrayLike<unknown>}} data */
function parseClipboard({text='',html='',files=[]}){
  const value=text.trim();
  if(files.length)return {kind:'images',files};
  if(/^(?:<\?xml[^>]*>\s*)?<svg\b[\s\S]*(?:<\/svg>|\/>)$/i.test(value))return {kind:'svg',value};
  const table=parseHtmlTable(html)||parseTableText(text);
  if(table){
    const {rows}=table,width=rows.reduce((max,row)=>Math.max(max,row.length),0);
    if(rows.length*width>10000)throw Error('表格超过一万格，请分段粘贴。');
    if(rows.length>=2&&width>=2&&rows.every(r=>r.length===width)){
      const aligns=rows[0].map((_,i)=>{
        const values=rows.slice(1).map(r=>r[i].trim()).filter(Boolean);
        return table.aligns?.[i]||(values.length&&values.every(s=>/^[+-]?(?:\d+(?:,\d{3})*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?$/i.test(s))?'right':'left');
      });
      return {kind:'table',rows,aligns};
    }
  }
  if(!value)return {kind:'empty'};
  const latex=parseEquation(value);
  if(latex)return {kind:'math',latex};
  const lines=value.split(/\r\n?|\n/);
  const list=/^(?:[-•*]|\d+[.)])\s+/;
  if(list.test(lines[0]))return {kind:'list',lines:lines.map(s=>s.trimStart().replace(list,'')),ordered:/^\d/.test(lines[0])};
  const title=lines.length>1&&lines[0].length<=32&&!/[。！？.!?]$/.test(lines[0])?lines.shift():'';
  return {kind:'text',title,lines};
}
