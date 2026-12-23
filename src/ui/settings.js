'use strict';
function bindSettings(api){
  const systemTheme=matchMedia('(prefers-color-scheme: dark)');
  const key='noteslide-ui-theme';
  function applyAppearance(mode,save=false){
    if(!['light','dark','system'].includes(mode))mode='system';
    if(save)try{localStorage.setItem(key,mode)}catch{}
    document.documentElement.dataset.uiTheme=mode==='system'?(systemTheme.matches?'dark':'light'):mode;
    for(const b of $('uiTheme').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.value===mode));
    if(api)api.uiTheme(mode).catch(()=>message('窗口外观设置未同步'));
  }
  function refreshTheme(){let mode;try{mode=localStorage.getItem(key)}catch{}applyAppearance(mode)}
  for(const b of $('uiTheme').querySelectorAll('button'))b.onclick=()=>applyAppearance(b.value,true);
  window.addEventListener('storage',e=>{if(e.key===key)refreshTheme()});
  systemTheme.addEventListener('change',refreshTheme);refreshTheme();

  const dialog=$('settingsDialog'),status=$('settingsStatus');
  const tabs=[$('generalTab'),$('aiTab'),$('dataTab'),$('aboutTab')];
  let selected=tabs[0],revision=0,busy=false;
  $('integration').hidden=$('maintenanceActions').hidden=!api;
  $('webAI').hidden=$('webData').hidden=!!api;
  if(!api)$('autoSaveHint').textContent='网页版自动暂存在此浏览器中。使用「另存为」下载工程。';
  function report(error){
    status.textContent=String(error.message||error).split('Error: ').at(-1)||'操作失败，请重试。';
    status.classList.add('failed');
  }
  function apply(info){
    for(const [label,ok,yes,no] of [
      [$('pathStatus'),info.registered,'已就绪','未注册'],
      [$('skillStatus'),info.installed,'已安装','未安装']
    ]){
      label.classList.toggle('ready',ok);
      label.textContent=ok?yes:no;
    }
    $('register').disabled=info.registered;
    $('register').title=info.exe;
    $('install').textContent=info.installed?'更新 Codex 技能':'安装到 Codex 技能';
    $('install').title='写入 '+info.skillDir+'\\SKILL.md';
    $('openSkill').hidden=!info.installed;
    $('skillPath').title=info.skillDir;
    $('backupPath').textContent=info.backupDir;
    if(info.cacheBytes!=null)$('cacheSize').textContent=(info.cacheBytes/1048576).toFixed(1)+' MiB';
  }
  async function refresh(){
    const action={aiTab:'status',dataTab:'data'}[selected.id];
    if(!dialog.open||!api||!action||busy)return;
    const request=++revision;
    try{
      const info=await api.integration(action);
      if(request===revision)apply(info);
    }catch(e){if(request===revision)report(e)}
  }
  const actions={
    register:'已注册命令。请重新打开终端后使用。',
    install:'Codex 技能已写入。请在新会话中使用。',
    openSkill:'已打开技能目录。',
    copyMcp:'已复制 MCP 配置 JSON。',
    copyPrompt:'已复制示例提示词。',
    folder:'已打开备份目录。',
    cache:'已清理临时缓存，文稿与备份已保留。',
    copyExample:'已复制 Markdown 示例。'
  };
  for(const [id,feedback] of Object.entries(actions)){
    $(id).onclick=async()=>{
      if(busy)return;
      busy=true;
      const request=++revision;
      status.classList.remove('failed');
      status.textContent='正在处理…';
      $(id).setAttribute('aria-busy','true');
      try{
        if(id==='copyExample')await navigator.clipboard.writeText($('mdExample').textContent||'');
        else if(id==='folder'||id==='cache'){
          await api.maintenance(id);
          if(id==='cache')apply(await api.integration('data'));
        }else apply(await api.integration(id));
        if(request===revision)status.textContent=feedback;
      }catch(e){if(request===revision)report(e)}
      finally{
        busy=false;
        $(id).removeAttribute('aria-busy');
        if(request!==revision)refresh();
      }
    };
  }
  function selectTab(tab){
    ++revision;
    selected=tab;
    status.textContent='';
    status.classList.remove('failed');
    for(const item of tabs){
      const on=item===tab;
      item.tabIndex=on?0:-1;
      item.setAttribute('aria-selected',String(on));
      $(requireValue(item.getAttribute('aria-controls'))).hidden=!on;
    }
    $('settingsTitle').textContent=tab.textContent;
    if(tab===$('aboutTab')&&!$('aboutIcon').src)
      $('aboutIcon').src=requireValue(document.querySelector('link[rel=icon]')).getAttribute('href')||'';
    refresh();
  }
  for(const [i,tab] of tabs.entries()){
    tab.addEventListener('click',()=>selectTab(tab));
    tab.addEventListener('keydown',e=>{
      const n=tabs.length;
      const to={ArrowDown:(i+1)%n,ArrowUp:(i+n-1)%n,Home:0,End:n-1}[e.key];
      if(to===undefined)return;
      e.preventDefault();e.stopPropagation();
      selectTab(tabs[to]);
      tabs[to].focus();
    });
  }
  window.addEventListener('focus',refresh);
  $('settings').onclick=()=>{
    if(preview||!host.idle())return;
    if(cropping)finishCrop(true);
    endAnnotations();remember();
    $('filePanel').hidePopover();
    selectTab(tabs[0]);
    dialog.showModal();
    selected.focus();
  };
  $('settingsClose').onclick=()=>dialog.close();
  for(const id of ['styleSave','styleReset','trimDeck'])$(id).addEventListener('click',()=>dialog.close(),true);
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  window.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||e.isComposing||e.altKey||e.shiftKey||
      (e.key!==','&&e.code!=='Comma')||isPresenting())return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.repeat)return;
    if(dialog.open)dialog.close();else $('settings').click();
  },true);
}
