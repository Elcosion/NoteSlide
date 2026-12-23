'use strict';
const DataLinks=(()=>{
  const api=window.noteSlideHost;
  function issue(message){return message?.message||String(message)}
  function pathOf(b){return b.sourcePath||b.localPath}
  function parse(file,sheet=''){
    return DataBinding.parse(file.bytes,file.source.format,fflate.unzipSync,sheet);
  }
  async function selectedFile(file){
    if(file.size>16*1024*1024)throw Error('数据文件应小于 16 MiB');
    const native=await api?.selectedData?.(file);
    if(native)return native;
    const bytes=new Uint8Array(await file.arrayBuffer());
    const fileHash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).toHex();
    return {bytes,source:{localPath:file.name,fileHash,mtimeMs:file.lastModified,format:file.name.split('.').at(-1).toLowerCase(),linked:false}};
  }
  function variable(data,source,key,path,precision,unit){
    if(!DataBinding.validKey(key))throw Error('变量名请以字母、汉字或下划线开头，最多 64 字符');
    if(precision&&(!Number.isInteger(Number(precision))||Number(precision)<1||Number(precision)>15))throw Error('有效位数应为 1–15 的整数');
    const {localPath,...rest}=source;
    return DataBinding.binding(data,{...rest,sourcePath:localPath,jsonPathOrCell:path,
      precision:precision?Number(precision):undefined,unit});
  }
  function linkTable(table,data,source,path){
    const patch=DataBinding.patchTable(table,DataBinding.values(data,path));
    return {...patch,dataSource:{...source,jsonPath:path}};
  }
  function tablePreview(table,patch){
    const lines=[];
    let count=0;
    for(const [i,row] of patch.rows.entries())for(const [j,cell] of row.entries()){
      const prev=plain(table.rows[i]?.[j]);
      if(prev!==plain(cell)){
        count++;
        if(lines.length<8)lines.push((i+1)+' 行 '+(j+1)+' 列 · '+(prev||'空')+' → '+(plain(cell)||'空'));
      }
    }
    return table.rows.length+' × '+table.colWeights.length+' → '+patch.rows.length+' × '+patch.colWeights.length+
      '，'+count+' 个值变动\n'+lines.join('\n')+(count>lines.length?'\n…':'');
  }
  function dialog(table=/** @type {any} */(null),insert=false){
    const doc=project,target=insert?editing:null,range=rangeAt.slice();
    if(table&&isLocked(table))return message('请先解锁表格');
    const d=document.createElement('dialog');d.className='figureDialog editOnly dataDialog';
    const head=element(d,'header');
    element(head,'strong','',table?'绑定表格数据':'动态数值');
    button(head,'','关闭','关闭',()=>d.close());
    if(!table){
      element(d,'p','',target?'选取变量插入当前位置，或绑定新变量。':'在正文中输入 {{变量名}} 即可显示数值。先选中文字，再点工具栏「变量」可直接插入。');
      const list=element(d,'div','variables');
      for(const [name,b] of Object.entries(doc.dataBindings||{})){
        const item=element(list,'div');
        button(item,'','插入 {{'+name+'}}','{{'+name+'}}  '+b.formattedValue,()=>{
          if(!target)return load(name,b);
          insertKey(name);
        });
        button(item,'','重绑变量','重绑',()=>load(name,b));
      }
    }
    const file=element(d,'input');file.type='file';file.accept='.csv,.tsv,.json,.xlsx';file.ariaLabel='选择数据文件';
    const grid=element(d,'div','dataFields');
    function input(label,placeholder){
      const el=element(element(grid,'label','',label),'input');
      el.placeholder=placeholder;return el;
    }
    const key=input('变量名','resolution'),address=input('JSON 路径 / 单元格','results.width 或 B2');
    const precision=input('有效位数','保留原值'),unit=input('单位','ps');
    precision.type='number';precision.min='1';precision.max='15';unit.maxLength=32;
    const sheet=input('工作表名','默认第一个工作表');sheet.parentElement.hidden=true;
    if(table)for(const i of [key,precision,unit])i.parentElement.hidden=true;
    const status=element(d,'p','dataPreview','使用 UTF-8 CSV、TSV、JSON 或 XLSX 的已保存值。'+(api?'':'浏览器只保留嵌入值，更新时请重新选择文件。'));
    const load=(name,b)=>{
      key.value=name;address.value=b.jsonPathOrCell;precision.value=b.precision??'';unit.value=b.unit||'';
      status.textContent='请重新选择数据文件 · '+b.sourcePath;
    };
    const insertKey=name=>{
      if(!target?.isConnected||doc!==project)return;
      d.close();editing=target;restore(range);insertText('{{'+name+'}}');
    };
    let chosen,parsed;
    const ok=button(d,'','确认绑定',target?'绑定并插入':'确认绑定',()=>{
      if(!chosen||doc!==project)return;
      try{
        const result=previewSource();
        if(!result)return;
        const name=key.value.trim();
        if(table){
          if(!allCards(slide()).includes(table)||isLocked(table))return;
          mutate(()=>{Object.assign(table,result)},'绑定表格数据');
        }else{
          const bindingTarget=target?.binding,caret=range.slice();
          record('','绑定动态数值');
          (doc.dataBindings??={})[name]=result;
          if(bindingTarget){
            const t=docOf(target),items=units(t);
            const inherit=items[caret[0]-1];
            const style=inherit?.type==='text'?inherit:{};
            const next=('{{'+name+'}}').split('').map(text=>({...style,type:'text',text}));
            items.splice(caret[0],caret[1]-caret[0],...next);
            storeField(target,{...t,blocks:compactRuns(items,t,caret[0])});
          }
          redraw(selected?.id);
        }
        d.close();message('数据已绑定，请核对文字结论方向（提高/降低/优于）。');
      }catch(err){status.textContent=issue(err)}
    });
    ok.disabled=true;ok.className='figureConfirm';
    function previewSource(){
      if(!chosen)return;
      ok.disabled=true;
      try{
        const name=sheet.value.trim();
        if(!parsed||name!==(parsed.sheetName||''))parsed=parse(chosen,name);
        const data=parsed,source={...chosen.source,sheetName:data.sheetName};
        if(table){
          const patch=linkTable(table,data,source,address.value.trim());
          status.textContent=tablePreview(table,patch);ok.disabled=false;return patch;
        }
        const b=variable(data,source,key.value.trim(),address.value.trim(),precision.value,unit.value.trim());
        status.textContent='{{'+key.value.trim()+'}} → '+b.formattedValue;
        ok.disabled=false;return b;
      }catch(err){status.textContent=issue(err)}
    }
    file.onchange=async()=>{
      const f=file.files?.[0];if(!f)return;
      ok.disabled=true;chosen=parsed=null;
      try{
        const selection=await selectedFile(f);
        if(file.files?.[0]!==f)return;
        chosen=selection;
        const data=parsed=parse(chosen);
        const json=data.format==='json';
        sheet.parentElement.hidden=!data.sheets;
        sheet.value=data.sheetName||'';sheet.title=data.sheets?.join(' · ')||'';
        address.parentElement.hidden=!!table&&!json;
        address.value=table?(json?table.dataSource?.jsonPath||'':''):json?(address.value||key.value.trim()):/^[a-z]+\d+$/i.test(address.value)?address.value:'B2';
        if(!table&&!key.value&&json){
          const value=Object.keys(data.json??{}).find(k=>DataBinding.validKey(k)&&['number','string'].includes(typeof data.json[k]));
          if(value)key.value=address.value=value;
        }
        previewSource();
      }catch(err){status.textContent=issue(err)}
    };
    grid.oninput=()=>{previewSource()};
    document.body.append(d);d.onclose=()=>d.remove();d.showModal();
  }
  async function changes(doc){
    const items=/** @type {any[]} */([]);
    doc.slides.forEach((page,i)=>{
      for(const table of allCards(page))if(table.type==='table'&&table.dataSource?.linked&&!table.locked&&
        !page.elements.some(parent=>parent.locked&&parent.blocks?.includes(table))&&
        !page.freeElements?.some(n=>n.locked&&n.table===table))
        items.push({i,table,source:table.dataSource});
    });
    for(const [key,source] of Object.entries(doc.dataBindings||{})){
      if(source.linked!==false&&source.sourcePath)items.push({key,source});
    }
    const seen=new Map(),changed=/** @type {any[]} */([]);
    for(const item of items){
      const path=pathOf(item.source),hash=item.source.fileHash,id=path+'|'+hash;
      if(!seen.has(id))seen.set(id,await api?.dataFile?.('check',path,hash).catch(()=>null));
      if(seen.get(id)?.changed)changed.push(item);
    }
    return changed;
  }
  async function stage(items,parent){
    const cache=new Map(),staged=/** @type {any[]} */([]);
    for(const item of items){
      if(!parent.open)break;
      const {key,source,table,i}=item,path=pathOf(source);
      try{
        if(!cache.has(path))cache.set(path,await api?.dataFile('read',path,source.fileHash));
        const file=cache.get(path);
        if(!file)throw Error('未读取数据，保留当前值。');
        const data=parse(file,source.sheetName),next={...file.source,sheetName:data.sheetName};
        const patch=table?linkTable(table,data,next,source.jsonPath):
          variable(data,next,key,source.jsonPathOrCell,source.precision,source.unit);
        const label=table?'第 '+(i+1)+' 页表格 · '+tablePreview(table,patch):
          '{{'+key+'}} · '+source.formattedValue+' → '+patch.formattedValue;
        element(parent,'p','dataPreview',label);
        staged.push({...item,patch});
      }catch(err){element(parent,'p','dataPreview',path+' · '+issue(err))}
    }
    return staged;
  }
  function apply(items){
    for(const {key,table,patch} of items){
      if(table)Object.assign(table,patch);
      else project.dataBindings[key]=patch;
    }
  }
  function notice(items){
    const pages=project.slides.flatMap((s,i)=>items.some(v=>v.i===i||v.key&&DataBinding.uses(s,v.key))?[i+1]:[]);
    return (pages.length?'第 '+pages.join('、')+' 页':'本页')+'数据已更新，请核对文字结论方向（提高/降低/优于）。';
  }
  function bind(){
    $('manageData').onclick=()=>{$('filePanel').hidePopover();dialog()};
    $('insertVariable').onclick=()=>dialog(null,true);
    $('linkTable').onclick=()=>{if(selected?.type==='table')dialog(selected)};
    $('unlinkTable').onclick=()=>{
      if(selected?.type==='table'&&selected.dataSource&&!isLocked(selected))
        mutate(()=>{delete selected.dataSource},'解除表格链接');
    };
  }
  return {bind,changes,stage,apply,notice};
})();
