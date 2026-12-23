'use strict';
const Timeline=(()=>{
  // The browser has no path identity. Keep named revisions in IndexedDB under a deck key.
  async function web(key,data){
    const slot='history/'+project.historyId;
    const connection=await storage.database();
    return new Promise((ok,fail)=>{
      const tx=connection.transaction('session',data?'readwrite':'readonly'),store=tx.objectStore('session');
      const q=store.get(key&&!data?slot+'/'+key:slot);
      let result;
      q.onsuccess=()=>{
        result=q.result??[];
        if(!data)return;
        const entry={name:key,key:uid(),time:Date.now(),size:data.length,pages:project.slides.length};
        store.put(data,slot+'/'+entry.key);
        store.put([entry,...result],slot);
        result=entry.key;
      };
      tx.oncomplete=()=>ok(result);tx.onabort=()=>fail(tx.error);
    });
  }
  async function recover(doc,page){
    const active=project,restored=structuredClone(page);
    if(doc.dataBindings)DataBinding.materialize({slides:[restored],dataBindings:doc.dataBindings});
    await host.hydrate();
    const at=project.slides.findIndex(s=>s.id===page.id);
    const assets={...project.assets},ids=new Map();
    for(const node of allCards(restored)){
      for(const field of ['imageAssetId','compareAssetId']){
        const ref=node[field];
        if(!ref)continue;
        const asset=doc.assets[ref];
        if(!asset)throw Error('该页原图缺失，未恢复。');
        if(!ids.has(ref)){
          const dest=assets[ref]&&host.source(assets[ref])!==asset.src?uid():ref;
          ids.set(ref,dest);assets[dest]={...asset,id:dest};
        }
        node[field]=ids.get(ref);
      }
    }
    if(project!==active)throw Error('工程已切换');
    const slides=project.slides.slice(),i=at<0?current+1:at;
    slides.splice(i,at<0?0:1,restored);
    archive.pack({...project,slides,assets});
    mutate(()=>{
      Object.assign(project,{slides,assets});
      if(!VariantOrder.indices(project).includes(i))project.activeVariantId=null;
      current=i;
    },'恢复历史单页');
    message('已恢复第 '+(i+1)+' 页，可按 Ctrl+Z 撤销。');
  }
  function bind(api,history,restore){
    const dialog=$('versionDialog'),grid=$('historyGrid'),list=$('versionList'),status=$('timelineStatus');
    const read=api?history:web;
    let ticket=0,doc,chosen;
    function reset(){
      ticket++;doc=chosen=null;grid.replaceChildren();
      $('historyPage').disabled=$('historyRestore').disabled=true;
    }
    async function select(key,b){
      reset();
      const request=ticket;
      status.textContent='正在读取…';
      for(const btn of list.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn===b));
      try{
        const result=await archive.open(new Uint8Array(await read(key)));
        if(request!==ticket)return;
        doc=result.doc;
        for(const [i,s] of doc.slides.entries()){
          const title=slideTitle(s);
          const item=button(grid,'',title,'',()=>{
            for(const other of grid.children)other.setAttribute('aria-pressed',String(item===other));
            chosen=s;
            const index=project.slides.findIndex(p=>p.id===s.id);
            $('historyPage').disabled=false;
            status.textContent=index<0?'该页已移除，恢复后将插入当前页之后。':'只替换主稿第 '+(index+1)+' 页，其他页面不变。';
          });
          const mini=element(item,'div','historyMini');mini.inert=true;
          const sheet=element(mini,'div','sheet active');
          render(sheet,structuredClone(s),i,doc);
          sheet.querySelectorAll('.editOnly,.badge,button').forEach(node=>node.remove());
          element(item,'span','',(i+1)+' · '+title);
        }
        const scale=requireValue(grid.querySelector('.historyMini')).clientWidth/1280;
        for(const p of grid.querySelectorAll('.sheet'))p.style.transform='scale('+scale+')';
        $('historyRestore').disabled=false;
        status.textContent='选择一页恢复，或将整份历史版本作为新标签打开。';
      }catch(error){if(request===ticket)status.textContent='无法加载该版本。'+String(error)}
    }
    async function refresh(){
      reset();list.replaceChildren();
      const request=ticket;
      try{
        const items=await read();
        if(request!==ticket)return;
        if(!items.length)status.textContent=api?'暂无历史。请先保存工程，再创建命名里程碑。':'可创建保存在此浏览器中的里程碑。';
        for(const entry of items){
          const label=entry.name?'里程碑 · '+entry.name:'自动滚动备份';
          const btn=button(list,'',label,label,()=>select(entry.key,btn));
          element(btn,'small','',new Date(entry.time).toLocaleString('zh-CN',{hour12:false})+' · '+(entry.pages||'?')+' 页');
        }
        list.querySelector('button')?.click();
      }catch(error){status.textContent='无法读取历史。'+String(error)}
    }
    $('freezeData').onclick=()=>{
      $('filePanel').hidePopover();dialog.showModal();
      $('historyFreeze').click();
    };
    $('historyFreeze').onclick=async()=>{
      $('historyFreeze').disabled=true;
      try{
        await host.hydrate();
        if(!api&&!project.historyId){
          record('','关联本地版本历史');project.historyId=uid();
        }
        const snapshot=DataBinding.freeze(project);
        const title='冻结 · '+($('milestoneName').value.trim()||new Date().toLocaleString('zh-CN',{hour12:false}));
        const key=await read(title,archive.pack(snapshot));
        if(typeof key!=='string'){status.textContent='请先将工程保存到本地，再冻结快照。';return}
        $('milestoneName').value='';await refresh();
      }catch(error){status.textContent=String(error)}
      finally{$('historyFreeze').disabled=false}
    };
    $('saveMilestone').onclick=async()=>{
      const title=$('milestoneName').value.trim();
      if(!title){status.textContent='请先填写名称。';return}
      $('saveMilestone').disabled=true;
      try{
        await host.hydrate();
        if(!api&&!project.historyId){
          record('','关联本地版本历史');project.historyId=uid();
        }
        const key=await read(title,archive.pack(project));
        if(typeof key!=='string'){status.textContent='请先将工程保存到本地，再创建里程碑。';return}
        $('milestoneName').value='';await refresh();
      }catch(error){status.textContent=String(error)}
      finally{$('saveMilestone').disabled=false}
    };
    $('historyPage').onclick=()=>{
      const version=doc,page=chosen;
      dialog.close();host.run(()=>recover(version,page));
    };
    $('historyRestore').onclick=()=>{
      const version=doc;dialog.close();host.run(()=>restore(version));
    };
    dialog.onclose=()=>{reset();list.replaceChildren();$('milestoneName').value=''};
    $('historyFiles').onclick=()=>{
      $('filePanel').hidePopover();dialog.showModal();refresh();
    };
  }
  return {bind};
})();
