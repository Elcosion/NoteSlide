'use strict';
// A local data source is always read as values. No macro or spreadsheet
// formula is evaluated, and the package never gains access to external URLs.
const DataBinding=(()=>{
  const keyPattern=/^[\p{L}_][\p{L}\p{N}_.-]{0,63}$/u;
  const token=/\{\{([\p{L}_][\p{L}\p{N}_.-]{0,63})\}\}/gu;
  const validKey=k=>keyPattern.test(k)&&!(k in Object.prototype);
  const scalar=v=>typeof v==='string'||(typeof v==='number'&&Number.isFinite(v));
  const cell=v=>{if(v==null)return '';if(scalar(v)||typeof v==='boolean')return String(v);throw Error('表格需要标量单元格')};
  function csv(text,sep=','){
    const rows=/** @type {string[][]} */([]);
    let row=/** @type {string[]} */([]),value='',quoted=false;
    text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){
        if(c!=='"')value+=c;
        else if(text[i+1]==='"'){value+=c;i++}
        else quoted=false;
      }else if(!value&&c==='"')quoted=true;
      else if(c===sep||c==='\n'){
        row.push(value);value='';
        if(c==='\n'){rows.push(row);row=[]}
      }else value+=c;
    }
    if(quoted)throw Error('CSV 引号未闭合');
    if(value||row.length||text.endsWith('"'))rows.push([...row,value]);
    return rows;
  }
  function matrix(v){
    const obj=n=>n&&typeof n==='object'&&!Array.isArray(n);
    if(obj(v))return Object.entries(v).map(([key,value])=>[key,cell(value)]);
    if(!Array.isArray(v))throw Error('请选择二维数组或记录列表');
    if(v.every(obj)){
      const keys=[...new Set(v.flatMap(r=>Object.keys(r)))];
      return [keys,...v.map(r=>keys.map(k=>cell(Object.hasOwn(r,k)?r[k]:'')))];
    }
    return v.map(row=>(Array.isArray(row)?row:[row]).map(cell));
  }
  function lookup(value,path){
    path=String(path||'').trim().replace(/^\$\.?/,'').replace(/\[(\d+)\]/g,'.$1').replace(/^\./,'');
    for(const key of path?path.split('.'):[]){
      if(value==null||typeof value!=='object'||!Object.hasOwn(value,key))throw Error('找不到字段 '+path);
      value=value[key];
    }
    return value;
  }
  function col(s){return [...s.toUpperCase()].reduce((a,v)=>a*26+v.charCodeAt(0)-64,0)-1}
  function read(data,address){
    let v;
    if(data.format==='json')v=lookup(data.json,address);
    else{
      const m=/^([a-z]+)([1-9]\d*)$/i.exec(address);
      if(!m)throw Error('请填写单元格地址，例如 B2');
      v=data.rows[+m[2]-1]?.[col(m[1])];
    }
    if(!scalar(v))throw Error('找不到标量值 '+address);
    return v;
  }
  function binding(data,record){
    const rawValue=read(data,record.jsonPathOrCell),p=Number(record.precision);
    let value=String(rawValue);
    if(p){
      if(!Number.isInteger(p)||p<1||p>15||!value.trim()||!Number.isFinite(Number(value)))throw Error('有效位数需为 1–15 且字段为数值');
      value=Number(value).toPrecision(p);
    }
    return {...record,rawValue,formattedValue:value+(record.unit?' '+record.unit:''),updatedAt:new Date().toISOString()};
  }
  function expand(text,bindings){
    return bindings&&text?.includes('{{')?text.replace(token,(s,k)=>Object.hasOwn(bindings,k)?bindings[k]?.formattedValue??s:s):text;
  }
  function segments(runs,bindings){
    if(!bindings)return runs;
    return runs.flatMap(r=>{
      if(!r.text?.includes('{{')||r.ref)return [r];
      let at=0;const out=[];
      for(const m of r.text.matchAll(token)){
        if(!Object.hasOwn(bindings,m[1]))continue;
        if(at<m.index)out.push({...r,text:r.text.slice(at,m.index)});
        out.push({...r,text:m[0],bindingKey:m[1]});
        at=m.index+m[0].length;
      }
      if(at<r.text.length)out.push({...r,text:r.text.slice(at)});
      return out;
    });
  }
  function patchTable(table,values){
    const h=values.length,w=values.reduce((n,row)=>Math.max(n,row.length),0);
    if(!h||!w||h*w>20000||w>256||h>2000)throw Error('表格为空或超出范围，请选择较小的数据区域');
    const rows=values.map((row,i)=>Array.from({length:w},(_,j)=>{
      const prev=table.rows[i]?.[j],para=prev?.blocks?.[0],run=para?.runs?.find(r=>r.type==='text');
      const text=cell(row[j]);
      return {...prev,blocks:[{...para,runs:text?[{...run,type:'text',text}]:[]}]};
    }));
    const cols=(key,fallback)=>Array.from({length:w},(_,i)=>table[key]?.[i]??fallback);
    const result={rows,colWeights:cols('colWeights',1),colAligns:cols('colAligns','center')};
    if(table.rowHeightsPt)result.rowHeightsPt=Object.fromEntries(Object.entries(table.rowHeightsPt).filter(([k])=>+k<h));
    if(table.highlightRows)result.highlightRows=table.highlightRows.filter(i=>i<h);
    if(table.highlightCols)result.highlightCols=table.highlightCols.filter(i=>i<w);
    if(table.merges)result.merges=table.merges.filter(m=>m.row+m.rowSpan<=h&&m.col+m.colSpan<=w);
    return result;
  }
  function walk(root,fn){
    const seen=new Set();
    function visit(n){
      if(!n||typeof n!=='object'||seen.has(n))return;
      seen.add(n);fn(n);
      for(const child of Object.values(n))visit(child);
    }
    visit(root);
  }
  function uses(page,key){
    let found=false;
    walk(page,n=>{if(n.type==='text'&&n.text?.includes('{{'+key+'}}'))found=true});
    return found;
  }
  function materialize(doc){
    walk(doc.slides,n=>{
      if(n.type==='text'&&typeof n.text==='string')n.text=expand(n.text,doc.dataBindings);
      delete n.dataSource;
    });
    delete doc.dataBindings;delete doc.dataSnapshot;
    return doc;
  }
  function freeze(doc,at=new Date().toISOString()){
    const snapshot=structuredClone(doc);
    walk(snapshot.slides,n=>{
      if(n.dataSource)n.dataSource.linked=false;
      if(n.imageSource)n.imageSource.linked=false;
    });
    for(const b of Object.values(snapshot.dataBindings||{}))b.linked=false;
    snapshot.dataSnapshot={frozenAt:at};
    return snapshot;
  }
  // Read OOXML shared strings, inline strings, sparse cells and cached values.
  const xmlText=s=>s.replace(/&(amp|lt|gt|quot|apos|#x[\da-f]+|#\d+);/gi,(_,v)=>v.startsWith('#')?
    String.fromCodePoint(v[1]==='x'?parseInt(v.slice(2),16):Number(v.slice(1))):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[v]);
  const attr=(s,k)=>xmlText(new RegExp('(?:^|\\s)'+k+'\\s*=\\s*["\\x27]([^"\\x27]*)["\\x27]').exec(s)?.[1]||'');
  function xlsx(bytes,unzip,sheetName=''){
    let total=0;
    const files=unzip(bytes,{filter:f=>{
      if(!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[\w-]+\.xml)$/.test(f.name))return false;
      if((total+=f.originalSize)>48*1024*1024)throw Error('工作簿过大');
      return true;
    }});
    const xml=k=>files['xl/'+k]?new TextDecoder().decode(files['xl/'+k]).replace(/<(\/?)\w+:/g,'<$1'):'';
    const sheets=[...xml('workbook.xml').matchAll(/<sheet\b([^>]*)>/g)].map(m=>({name:attr(m[1],'name'),id:attr(m[1],'r:id')}));
    const sheet=sheetName?sheets.find(s=>s.name===sheetName):sheets[0];
    if(!sheet)throw Error('未找到工作表 '+sheetName);
    const rel=[...xml('_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)>/g)].find(m=>attr(m[1],'Id')===sheet.id);
    const path=attr(rel?.[1]||'','Target').replace(/^\/?xl\//,'');
    if(!/^worksheets\/[\w-]+\.xml$/.test(path))throw Error('无法读取工作表');
    const text=raw=>[...raw.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m=>xmlText(m[1])).join('');
    const shared=[...xml('sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m=>text(m[1]));
    const rows=/** @type {string[][]} */([]);
    for(const m of xml(path).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      if(!m[2])continue;
      const ref=/^([A-Z]+)(\d+)$/.exec(attr(m[1],'r'));
      if(!ref)continue;
      const i=+ref[2]-1,j=col(ref[1]);
      if(i<0||i>=20000||j>=256)throw Error('工作表超出范围');
      const type=attr(m[1],'t'),v=xmlText(/<v[^>]*>([\s\S]*?)<\/v>/.exec(m[2])?.[1]||'');
      (rows[i]??=[])[j]=type==='s'?shared[+v]??'':type==='inlineStr'?text(m[2]):v;
    }
    return {rows:Array.from(rows,r=>r||[]),sheetName:sheet.name,sheets:sheets.map(s=>s.name)};
  }
  function parse(bytes,format,unzip=/** @type {any} */(null),sheetName=''){
    if(bytes.length>16*1024*1024)throw Error('数据文件应小于 16 MiB');
    if(format==='xlsx')return {format,...xlsx(bytes,unzip,sheetName)};
    const s=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(format==='json')return {format,json:JSON.parse(s),sheetName:undefined,sheets:undefined};
    if(!['tsv','csv'].includes(format))throw Error('请选择 CSV、TSV、JSON 或 XLSX');
    return {format,rows:csv(s,format==='tsv'?'\t':','),sheetName:undefined,sheets:undefined};
  }
  function values(data,path=''){return data.format==='json'?matrix(lookup(data.json,path)):data.rows}
  return {parse,values,csv,read,binding,validKey,expand,segments,patchTable,uses,materialize,freeze};
})();
