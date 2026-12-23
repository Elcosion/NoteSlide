'use strict';
function bindFileTools(api,history,restore){
  const panel=$('filePanel');
  bindSettings(api);
  bindFileMenu(panel);
  const show=id=>{panel.hidePopover();$(id).showModal()};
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
  $('recentOptions').hidden=$('historyFiles').hidden=false;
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
  const jobs=new WeakMap(),commits=new WeakMap();
  let enabled=true;
  function auto(t){return enabled&&!t.external&&!t.writePaused&&/\.noteslide$/i.test(t.filePath||'')}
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
      const prior=commits.get(t),assets=new Map();
      for(const [name,content] of Object.entries(files))if(typeof content==='string')assets.set(name,content);
      const reuse=prior?[...assets.keys()].filter(name=>assets.get(name)===prior.assets.get(name)):[];
      const kept=await api.background(t.tabId,'begin',prior?.token,reuse);
      let committed=false;
      try{
        for(const [name,content] of Object.entries(files)){
          if(kept&&reuse.includes(name))continue;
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
        if(result?.cacheToken)commits.set(t,{token:result.cacheToken,assets});
        if(!valid())return;
        if(!result){changed(t);return}
        if(save){
          savedVersion(t);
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
      catch{$('settingsStatus').textContent='无法保存自动保存偏好。'}
    };
  }
  return {changed,cancel,setup,update,settle:t=>jobs.get(t)?.running};
}

function bindFileMenu(panel){
  const trigger=$('fileMenu');
  const opened=el=>el.matches(':popover-open');
  const items=menu=>[...menu.querySelectorAll('button')].filter(b=>b.closest('.fileList')===menu&&!b.hidden&&!b.disabled);
  let hover=0;
  function place(menu,invoker){
    const box=invoker.getBoundingClientRect(),root=menu===panel;
    const x=root?box.left:panel.getBoundingClientRect().right+2;
    menu.style.left=clamp(x,4,innerWidth-menu.offsetWidth-4)+'px';
    menu.style.top=clamp(root?box.bottom+5:box.top-6,4,innerHeight-menu.offsetHeight-4)+'px';
  }
  function watch(menu,invoker){
    // Native nested popovers handle light-dismiss and closing the entire chain.
    menu.addEventListener('beforetoggle',e=>{
      clearTimeout(hover);
      const opening=e.newState==='open';
      invoker.setAttribute('aria-expanded',String(opening));
      if(!opening)return;
      menu.scrollTop=0;
      const buttons=items(menu);
      for(const b of buttons)b.setAttribute('role','menuitem');
      requestAnimationFrame(()=>{
        if(!opened(menu))return;
        place(menu,invoker);
        if(invoker.matches(':focus-visible'))buttons[0]?.focus();
      });
    });
    invoker.addEventListener('keydown',e=>{
      if(e.key!==(menu===panel?'ArrowDown':'ArrowRight'))return;
      e.preventDefault();e.stopPropagation();
      if(!opened(menu))menu.showPopover();
      items(menu)[0]?.focus();
    });
    menu.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      const btns=items(menu),i=btns.indexOf(e.target);
      if(e.key==='ArrowLeft'||e.key==='Escape'){
        menu.hidePopover();invoker.focus();
      }else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
        const n=btns.length;
        const next={Home:0,End:n-1,ArrowDown:(i+1)%n,ArrowUp:(i+n-1)%n};
        btns[next[e.key]]?.focus();
      }else if(e.key!=='ArrowRight')return;
      e.preventDefault();e.stopPropagation();
    });
  }
  watch(panel,trigger);
  for(const b of panel.querySelectorAll(':scope > button')){
    const child=b.popoverTargetElement;
    if(child){
      b.setAttribute('aria-haspopup','menu');
      b.popoverTargetAction='show';
      watch(child,b);
    }
    b.onpointerenter=e=>{
      if(e.pointerType!=='mouse')return;
      clearTimeout(hover);
      hover=window.setTimeout(()=>{
        if(!opened(panel)||!b.matches(':hover'))return;
        const previous=panel.querySelector(':popover-open');
        if(previous&&previous!==child)previous.hidePopover();
        if(child&&!opened(child))child.showPopover();
      },180);
    };
  }
  panel.onscroll=()=>{
    const active=panel.querySelector(':scope > button[aria-expanded=true]');
    if(!active)return;
    const child=active.popoverTargetElement,box=active.getBoundingClientRect(),r=panel.getBoundingClientRect();
    if(box.bottom<=r.top||box.top>=r.bottom)child.hidePopover();
    else place(child,active);
  };
  window.addEventListener('resize',()=>{if(opened(panel))panel.hidePopover()});
}
