'use strict';
function bindFileTools(api,history,restore){
  const panel=$('filePanel');
  panel.append($('about'));
  const show=id=>{panel.hidePopover();$(id).showModal()};
  $('about').onclick=()=>{
    $('aboutIcon').src=requireValue(document.querySelector('link[rel=icon]')).getAttribute('href')||'';
    $('maintenanceStatus').textContent='';
    show('aboutDialog');
  };
  $('batchPNG').onclick=()=>{
    $('batchBackupRow').hidden=!project.slides.some(s=>s.isBackup);
    $('batchBackup').checked=true;
    show('batchDialog');
  };
  for(const scale of [2,3])$('batch'+scale).onclick=()=>{
    $('batchDialog').close();
    PNGExport.all(scale,$('batchBackup').checked);
  };
  if(!api)return;
  $('maintenanceActions').hidden=$('historyFiles').hidden=false;
  for(const action of ['folder','cache']){
    $(action).onclick=async()=>{
      try{
        await api.maintenance(action);
        $('maintenanceStatus').textContent=action==='folder'?'已打开备份目录。':'已清理 Chromium 临时缓存。文稿与备份已保留。';
      }catch(e){$('maintenanceStatus').textContent=e.message}
    };
  }
  $('historyFiles').onclick=()=>{
    panel.hidePopover();
    host.run(async()=>{
      const list=$('versionList'),versions=await history();
      list.replaceChildren();
      if(!versions.length)element(list,'p','','暂无历史版本。保存到本地后，每次覆盖保存前会保留上一版，最多五版。');
      for(const {key,time,size,pages} of versions){
        const date=new Date(time).toLocaleString('zh-CN',{hour12:false});
        const item=button(list,'','在新标签页打开 '+date,date,()=>{
          $('versionDialog').close();
          host.run(()=>restore(key));
        });
        element(item,'small','',(pages?pages+' 页 · ':'')+(size/1024).toFixed(1)+' KB');
      }
      show('versionDialog');
    });
  };
}

// Timers and in-flight jobs stay outside tab payloads. A moved tab starts a
// fresh timer in its new owner. A stale completion may never clear a newer edit.
function fileScheduler(api,{tabs,remember,title,statusOf}){
  const jobs=new WeakMap();
  let enabled=true;
  function auto(t){return enabled&&/\.noteslide$/i.test(t.filePath||'')}
  function cancel(t){
    const job=jobs.get(t);
    if(job){clearTimeout(job.timer);jobs.delete(t)}
    return job?.running;
  }
  function changed(t){
    if(!api)return;
    const before=cancel(t);
    const job={rev:t.rev,running:before,timer:0};
    jobs.set(t,job);
    const valid=()=>jobs.get(t)===job&&tabs.includes(t)&&t.dirty&&job.rev===t.rev;
    async function stream(save){
      await before;
      if(!valid())return;
      remember();
      await storage.hydrate(t.project);
      if(!valid())return;
      const files=archive.parts(t.project,'deck',true);
      await api.background(t.tabId,'begin');
      let committed=false;
      try{
        for(const [name,content] of Object.entries(files)){
          const chunk=typeof content==='string'?512*1024:384*1024;
          for(let offset=0;offset<content.length;offset+=chunk){
            if(!valid())return;
            const data=typeof content==='string'?Uint8Array.fromBase64(content.slice(offset,offset+chunk))
              :content.slice(offset,offset+chunk);
            await api.background(t.tabId,'part',name,data);
          }
        }
        if(!valid())return;
        committed=true;
        const result=await api.background(t.tabId,save?'save':'snapshot');
        if(!valid())return;
        if(!result){changed(t);return}
        if(save){
          t.dirty=false;
          api.dirty(t.tabId,false);
          title();
        }
        statusOf(t,save?'已自动保存':'已留恢复副本');
      }finally{if(!committed)await api.background(t.tabId,'cancel')}
    }
    const attempt=()=>{
      if(!valid())return;
      if(!host.idle()||cropping){job.timer=window.setTimeout(attempt,250);return}
      const save=auto(t);
      job.running=stream(save).catch(async e=>{
        if(!valid())return;
        if(save)await stream(false).catch(()=>{});
        if(!valid())return;
        statusOf(t,'保存失败');
        message('后台写入失败，请立即另存。'+String(e.message).slice(-70));
      });
    };
    job.timer=window.setTimeout(attempt,auto(t)?2500:480);
  }
  function update(value){
    enabled=value;
    $('autoSave').setAttribute('aria-checked',String(value));
    for(const t of tabs)if(t.dirty)changed(t);
  }
  async function setup(){
    if(!api)return;
    update(await api.automatic());
    $('autoSave').hidden=false;
    $('autoSave').onclick=async()=>{
      try{await api.automatic(!enabled)}
      catch{message('无法保存自动保存偏好。')}
    };
  }
  return {changed,cancel,setup,update,settle:t=>jobs.get(t)?.running};
}
