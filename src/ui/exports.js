'use strict';
const ExportBar=(()=>{
  const types={pdf:'PDF',exportPlayer:'独立 HTML 放映包 (.html)',exportPptx:'PowerPoint',exportMarkdown:'Markdown',handout:'讲义 PDF',sanitize:'公开脱敏副本'};
  const labels={pdf:'PDF',exportPlayer:'HTML',exportPptx:'PPTX',exportMarkdown:'MD',handout:'讲义',sanitize:'副本'};
  function read(key){try{return localStorage.getItem('ns-output-'+key)}catch{return null}}
  function remember(key,val){try{localStorage.setItem('ns-output-'+key,val)}catch{}}
  function getScale(){const n=Number(read('scale'));return [1,2,3,4].includes(n)?n:2}
  function format(){const key=read('format');return key&&Object.hasOwn(types,key)?key:'pdf'}
  function draw(){
    const name=format(),scale=getScale();
    $('export').innerHTML='<span class="verb">导出 </span>'+labels[name];
    $('export').title='导出'+types[name]+' · Shift 点击另选位置';
    $('saveRaster').title='本页 PNG · '+scale+'× · Shift 点击另选位置';
    for(const b of $('formats').querySelectorAll('[data-format]'))b.setAttribute('aria-checked',String(b.getAttribute('data-format')===name));
    for(const b of $('rasters').querySelectorAll('[data-scale]'))b.setAttribute('aria-checked',String(Number(b.getAttribute('data-scale'))===scale));
  }
  function toast({name,token}){
    const api=storage.api;
    if(!api)return;
    document.getElementById('outputToast')?.remove();
    const panel=element(document.body,'div','editOnly');panel.id='outputToast';panel.setAttribute('role','status');
    const act=op=>api.exportAction(token,op).catch(()=>message('无法访问已导出的文件。'));
    const file=element(panel,'span','outputIcon');
    file.append(toolIcon('downArrow'));
    file.title='拖动此文件到其他应用或文件夹';file.draggable=true;
    file.ondragstart=e=>{e.preventDefault();act('drag')};
    element(panel,'span','outputName','已导出 '+name).title=name;
    button(panel,'','打开文件','打开文件',()=>act('open'));
    button(panel,'','打开目录','打开目录',()=>act('folder'));
    let timer;
    function hide(){timer=setTimeout(()=>panel.remove(),4000)}
    panel.onmouseenter=()=>clearTimeout(timer);panel.onmouseleave=hide;
    hide();
  }
  function promptFor(scope){
    const p=slide(),item=selected;
    const head='请使用 NoteSlide 检查“'+(project.meta.title||'当前演示')+'”的排版与表述。';
    const target=scope==='deck'?'依次检查全稿。':'只处理“'+slideTitle(p)+'”（slideId '+p.id+'）'+
      (scope==='selection'?'的选中内容（对象 '+(item?.id||'')+'）。':'。');
    const excerpt=scope==='selection'?getSelection()?.toString().trim():'';
    const identity=host.sourcePath();
    return head+(identity?'工程路径 '+identity+'。':'请先向我索取已保存的 .noteslide 文件。')+target+
      (excerpt?'选中文字「'+excerpt.slice(0,800)+'」。':'')+
      '保留原始数据、误差、单位、公式和图片。先 inspect，再用 --sandbox 预演和修改，给出变更摘要供我审阅，不覆盖原稿。';
  }
  function place(menu,anchor){
    const r=anchor.getBoundingClientRect();
    menu.style.left=clamp(r.right-menu.offsetWidth,6,innerWidth-menu.offsetWidth-6)+'px';
    menu.style.top=clamp(r.bottom+6,6,innerHeight-menu.offsetHeight-6)+'px';
  }
  function bind(api){
    const formats=$('formats'),rasters=$('rasters'),ai=$('aiActions'),more=AIWorkspace.bind();
    let selectionPrompt='';
    for(const [menu,anchor] of [[formats,$('chooseFormat')],[rasters,$('chooseRaster')],[ai,more]]){
      menu.addEventListener('toggle',()=>{
        if(!menu.matches(':popover-open'))return;
        draw();selectedPages.disabled=!pageSet.length;
        selectedPages.textContent='导出选中页'+(pageSet.length?' ('+pageSet.length+')':'');
        selection.disabled=!selected&&!getSelection()?.toString().trim();
        place(menu,anchor);
      });
    }
    function option(menu,title,fn){
      return button(menu,'',title,title,e=>{menu.hidePopover();fn(e)});
    }
    function trigger(id,shiftKey){
      $(id).dispatchEvent(new MouseEvent('click',{shiftKey,bubbles:true}));
    }
    function main(name,shiftKey){
      if(name==='pdf')return printSlides(pdfIncludesBackup(),false,shiftKey);
      trigger(name,shiftKey);
    }
    $('export').onclick=e=>main(format(),e.shiftKey);
    for(const [key,title] of Object.entries(types)){
      const b=option(formats,title,e=>{
        remember('format',key);draw();main(key,e.shiftKey);
      });
      b.dataset.format=key;b.setAttribute('role','menuitemradio');
    }
    formats.append($('pdfBackup'));
    option(formats,'导出设置…',()=>{
      $('settings').click();$('exportFolder').scrollIntoView({block:'nearest'});
    });
    $('saveRaster').onclick=e=>PNGExport.save(getScale(),current,e.shiftKey);
    for(const n of [1,2,3,4]){
      const b=option(rasters,n+'×　'+(960*n)+' × '+(540*n),e=>{
        remember('scale',String(n));draw();PNGExport.save(n,current,e.shiftKey);
      });
      b.id='png'+n;b.dataset.scale=String(n);b.setAttribute('role','menuitemradio');
    }
    option(rasters,'导出全部页',e=>PNGExport.all(getScale(),true,e.shiftKey));
    const selectedPages=option(rasters,'导出选中页',e=>PNGExport.all(getScale(),true,e.shiftKey,pageSet.slice()));
    option(rasters,'复制当前页为高清图片',()=>PNGExport.copy());
    more.addEventListener('pointerdown',()=>{selectionPrompt=promptFor('selection')});
    function promptOption(title,scope){
      return option(ai,title,async()=>{
        try{
          await navigator.clipboard.writeText(scope==='selection'&&selectionPrompt?selectionPrompt:promptFor(scope));
          message('已复制提示词。');
        }catch{message('无法写入剪贴板。')}
      });
    }
    promptOption('复制当前工程提示词','deck');
    promptOption('复制当前页提示词','page');
    const selection=promptOption('复制选中内容提示词','selection');
    option(ai,'导出 Markdown',e=>trigger('exportMarkdown',e.shiftKey));
    function settings(){ $('settings').click();$('aiTab').click() }
    if(api){
      option(ai,'复制 MCP 接入配置',()=>{settings();$('copyMcp').click()});
      option(ai,'安装 Codex 技能',()=>{settings();$('install').click()});
      $('exportFolder').hidden=false;
      async function change(action){
        try{
          const path=await api.exportFolder(action);
          $('exportLocation').textContent=path||'工程目录下的「工程名_导出」文件夹。未保存的文稿导出到下载目录。Shift 点击可另选位置。';
          $('resetFolder').disabled=!path;
        }catch{$('exportLocation').textContent='无法配置导出目录，请重试。'}
      }
      $('chooseFolder').onclick=()=>change('choose');
      $('resetFolder').onclick=()=>change('reset');
      $('settings').addEventListener('click',()=>change('read'));
    }else{
      $('exportFolder').hidden=false;
      $('exportLocation').textContent='网页版使用浏览器的下载目录与打印设置。';
      $('chooseFolder').hidden=$('resetFolder').hidden=true;
    }
    option(ai,'AI 接入设置…',settings);
    window.addEventListener('storage',draw);draw();
  }
  return {bind,toast,getScale};
})();
