'use strict';
// Append an incremental update to a Chromium printToPDF result. Read object
// offsets from the original xref only, never search compressed stream bodies.
function withOutline(pdf,labels){
  if(!Array.isArray(labels)||!labels.length)return pdf;
  const at=Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(pdf.subarray(-120).toString('latin1'))?.[1]);
  const xref=pdf.subarray(at).toString('latin1');
  const header=/^xref\s+0\s+(\d+)\s*\r?\n/.exec(xref);
  const trailer=xref.slice(xref.lastIndexOf('trailer'));
  const root=Number(/\/Root\s+(\d+) 0 R/.exec(trailer)?.[1]);
  if(!header||!root)throw Error('不支持的 PDF 交叉引用表');
  const lines=xref.slice(header[0].length).split(/\r?\n/),base=+header[1];
  const read=id=>{
    const offset=parseInt(lines[id],10);
    if(!offset)throw Error('找不到 PDF 对象');
    const end=pdf.indexOf('endobj',offset);
    return pdf.subarray(offset,end).toString('latin1').replace(/^\d+ 0 obj\s*/,'').trim();
  };
  const catalog=read(root),pages=[],seen=new Set();
  function visit(id){
    if(seen.has(id))throw Error('PDF 页面树重复');
    seen.add(id);
    const body=read(id);
    if(/\/Type\s*\/Page\b/.test(body))return pages.push(id);
    const kids=/\/Kids\s*\[([^\]]+)\]/.exec(body);
    if(!kids)throw Error('无法读取页面树');
    for(const ref of kids[1].matchAll(/(\d+) 0 R/g))visit(+ref[1]);
  }
  visit(Number(/\/Pages\s+(\d+) 0 R/.exec(catalog)?.[1]));
  if(pages.length!==labels.length)throw Error('PDF 页数与书签不一致');
  const groups=new Map([[base,/** @type {number[]} */([])]]);
  let parent=base;
  const nodes=labels.map(({title,section},i)=>{
    const id=base+1+i;
    if(section)parent=base;
    const group=requireGroup(parent);
    const node={id,parent,group,index:group.length,title:String(title||'第 '+(i+1)+' 页').slice(0,256),page:pages[i]};
    group.push(id);
    if(section){parent=id;groups.set(id,[])}
    return node;
  });
  function requireGroup(id){
    const group=groups.get(id);
    if(!group)throw Error('无效书签分组');
    return group;
  }
  function kids(id){
    const group=groups.get(id);
    return group?.length?' /First '+group[0]+' 0 R /Last '+group[group.length-1]+' 0 R /Count '+(id===base?nodes.length:group.length):'';
  }
  const bytes=[pdf,Buffer.from('\n')],offsets=new Map();
  let length=pdf.length+1;
  function add(id,text){
    offsets.set(id,String(length).padStart(10,'0')+' 00000 n \n');
    const buf=Buffer.from(id+' 0 obj\n'+text+'\nendobj\n','latin1');
    bytes.push(buf);length+=buf.length;
  }
  add(root,catalog.slice(0,-2)+' /Outlines '+base+' 0 R /PageMode /UseOutlines >>');
  add(base,'<< /Type /Outlines'+kids(base)+' >>');
  for(const {id,parent,group,index,title,page} of nodes){
    const hex=Buffer.from('\ufeff'+title,'utf16le').swap16().toString('hex');
    const prev=index?' /Prev '+group[index-1]+' 0 R':'';
    const next=group[index+1]?' /Next '+group[index+1]+' 0 R':'';
    add(id,'<< /Title <'+hex+'> /Parent '+parent+' 0 R /Dest ['+page+' 0 R /Fit]'+prev+next+kids(id)+' >>');
  }
  const count=nodes.length+1;
  const table='xref\n'+root+' 1\n'+offsets.get(root)+base+' '+count+'\n'+Array.from({length:count},(_,i)=>offsets.get(base+i)).join('');
  bytes.push(Buffer.from(table+'trailer\n<< /Size '+(base+count)+' /Root '+root+' 0 R /Prev '+at+' >>\nstartxref\n'+length+'\n%%EOF\n'));
  return Buffer.concat(bytes);
}
module.exports={withOutline};
