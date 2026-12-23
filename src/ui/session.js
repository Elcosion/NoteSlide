'use strict';
const archive=createArchive(()=>project,()=>AutoFit.flush());
const host=(()=>{
  const {api,local,source,styleStore}=storage;
  const hydrate=(doc=project)=>storage.hydrate(doc);
  let active,busy=false,timer,firstEdit=0,bar,webPage,writing=true;
  const tabs=[];
  const saver=fileScheduler(api,{tabs,remember,title,statusOf:(t,text)=>{if(active===t)status(text)}});
  const review=reviewChanges(api,{tabs,active:()=>active,remember,saver,run,mark});
  const idle=()=>!busy&&!isPresenting()&&!dragging&&!pending.size&&!printing&&!document.querySelector('dialog[open]');
  const name=t=>t.filename||t.project.meta.title||'无标题演示';
  const status=text=>$('local').textContent=text;
  function title(){
    document.title=(active?.dirty?'* ':'')+(active?name(active):project.meta.title||'无标题演示')+' · NoteSlide';
    if(bar&&active)bar.draw(tabs,active,name);
  }
  function mark(flag){
    active.dirty=flag;
    api?.dirty(active.tabId,flag);
    title();
  }
  function remember(){
    if(!active)return;
    Object.assign(active,{project,current,activeSlideId:slide().id,selection:selected?.id,
      history:{past:[...past],future:[...future]}});
  }
  function mount(t){
    LiveEditor.dismiss();
    if(canvasView.zoom!==1)canvasView.reset();
    active=t;
    project=t.project;
    current=t.current;
    group='';
    past.splice(0,past.length,...t.history.past);
    future.splice(0,future.length,...t.history.future);
    redraw(t.selection);
    syncHistory();
    status('本地离线');
    review.sync();
  }
  function activate(t){
    if(t===active||!tabs.includes(t))return;
    if(preview) togglePreview();
    const old=active;
    remember();
    try{mount(t)}catch(e){
      active=old;
      if(old)mount(old);
      throw e;
    }
    if(!api)schedule();
  }
  async function backup(){
    clearTimeout(timer);
    firstEdit=0;
    if(!active)return;
    if(dragging||busy){timer=setTimeout(backup,240);return}
    try{
      remember();
      if(!api&&writing){
        const t=active,rev=t.rev;
        await local({tabs,activeId:t.tabId});
        if(t===active&&t.rev===rev&&t.dirty)status('已本地暂存');
      }
    }catch{status('暂存失败');message('自动暂存失败，请立即另存工程。')}
  }
  function navigated(){if(!api&&active)schedule()}
  function schedule(){
    clearTimeout(timer);
    firstEdit||=Date.now();
    timer=setTimeout(backup,Math.min(480,Math.max(0,3000+firstEdit-Date.now())));
  }
  function cropPending(value){if(active&&!active.dirty)api?.dirty(active.tabId,value)}
  function edited(){
    LiveEditor.dismiss();
    active.rev++;
    if(!active.dirty)mark(true);
    status('编辑中');
    if(api)saver.changed(active);
    else schedule();
  }
  function recent(list){
    $('recent').replaceChildren();
    if(!list?.length)element($('recent'),'small','','暂无最近打开的工程');
    list?.forEach(file=>button($('recent'),'',file,file.split(/[\\/]/).pop(),()=>{hide();open(file)}));
  }
  async function add(t,accept=false){
    tabs.push(t);
    const old=active;
    try{
      activate(t);
      if(api){
        Object.assign(t,await api.register(accept));
        savedVersion(t);
        title();
      }
    }catch(e){
      tabs.pop();
      if(old)mount(old);
      else active=null;
      throw e;
    }
    if([t.project.logo?.assetId,t.project.identity?.secondaryAssetId].some(id=>id&&!t.project.assets[id]))
      message('Logo 文件缺失或无法解码，请重新上传。');
    else if(t.project.slides.flatMap(allCards).some(c=>c.imageAssetId&&!t.project.assets[c.imageAssetId]))
      message('部分原图缺失，已保留图片槽，请重新置入。');
  }
  function session(doc,filename='',dirty=false,current=0){
    const tabId=uid();
    return {tabId,recoveryId:tabId,project:doc,current,activeSlideId:doc.slides[current].id,
      filePath:/** @type {string|null} */ (''),filename,dirty,rev:0,history:{past:[],future:[]}};
  }
  async function load(result){
    if(!result?.bytes)return;
    if(/\.pptx?$/i.test(result.name))return openPowerPoint(result.name,result.bytes,async doc=>{
      await add(session(doc,doc.meta.title+' · 导入演示',true));
      mark(true);
    });
    const {doc,kind}=await archive.open(new Uint8Array(result.bytes));
    if(kind==='template'||/\.nstpl$/i.test(result.name)){
      const t=session(doc,'未命名 - 来自 '+(result.name||doc.meta.title).replace(/\.(nstpl|noteslide)$/i,''));
      await add(t);t.filePath=null;return;
    }
    await add(session(doc,result.name,!!result.recovered,0),true);
  }
  async function run(fn){
    if(cropping) finishCrop(true);
    if(busy||pending.size){message('正在处理文件，请稍后再试。');return false}
    busy=true;
    const main=requireValue($('ribbon').closest('main'));
    main.inert=$('fileMenu').disabled=true;
    try{return await fn()}
    catch(e){message('操作失败，请检查文件或保存位置。'+e.message.slice(0,80));return false}
    finally{busy=false;main.inert=$('fileMenu').disabled=false}
  }
  async function persist(as=false){
    const t=active;
    await saver.settle(t);
    if(t.external&&!as){
      t.external.hidden=false;review.sync();
      message('请先审阅外部修改或将当前文稿另存。');return false;
    }
    await hydrate();
    const version=t.rev,data=archive.pack();
    if(api){
      const result=await api.save(t.tabId,data,as);
      if(!result)return false;
      t.filename=result.name;
      t.filePath=result.filePath;
      if(version!==t.rev){title();saver.changed(t);return false}
      remember();savedVersion(t);AIWorkspace.saved(t);review.sync();
      saver.cancel(t);
    }else{
      downloadBlob(new Blob([data],{type:'application/zip'}),name(t).replace(/\.(noteslide|json)$/i,'')+'.noteslide');
      schedule();
    }
    mark(false);message(api?'工程已保存。':'已请求下载工程。');
    status(api?'已保存':'已请求下载');
    return true;
  }
  function save(as=false){return run(()=>persist(as))}
  async function allow(t){
    await saver.settle(t);
    if(!t.dirty)return true;
    activate(t);
    if(!api)return confirm(name(t)+' 有未导出的修改。放弃修改并继续？');
    const action=await api.confirm();
    return action===2||(action===0&&await persist());
  }
  /** @param {string|number} [index] @param {File} [file] */
  async function open(index=-1,file){
    if(!api&&!file){$('importFile').accept=index==='template'?'.nstpl':'.noteslide,.nstpl,.json,.pptx,.ppt';$('importFile').click();return}
    if(file&&/\.pptx?$/i.test(file.name)){
      const notice=PptxSession.warning(file.name,file.size);
      if(notice)return message(notice);
    }
    return run(async()=>load(api?await api.open(index):{name:requireValue(file).name,bytes:new Uint8Array(await requireValue(file).arrayBuffer())}));
  }
  function drop(file){
    if(!api)return open(-1,file);
    return run(async()=>load(await api.drop(file)));
  }
  async function setDefault(reset){
    hide();
    return run(async()=>{
      if(reset)await styleStore(null);
      else{
        await hydrate();
        const {theme,typography,logo,footer,progressBar,identity}=project;
        const second=project.assets[identity?.secondaryAssetId];
        if(identity?.secondaryAssetId&&!second)throw Error('请先重新上传副 Logo。');
        const asset=project.assets[logo?.assetId];
        if(logo?.assetId&&!asset)throw Error('请先重新上传缺失的 Logo。');
        await styleStore({theme,typography,logo,footer,progressBar,identity,secondary:second&&{...second,src:source(second)},asset:asset&&{...asset,src:source(asset)}});
      }
      message(reset?'已恢复出厂默认外观':'新建文稿将沿用当前外观');
    });
  }
  async function blank(){
    const doc={schemaVersion:4,meta:{title:'无标题演示',meetingAndDate:'',updatedAt:new Date().toISOString()},
      theme:{hideAllAccents:true,surface:surfacePreset('apple-light'),presetId:'bright',palette:['#007AFF','#00B785','#FF8A00','#9252F5','#FF375F','#009FCB']},
      footer:{text:'',showFooterText:true,showPageNumber:true,pageNumberFormat:'number',hideOnCover:true},assets:{},slides:[createSlide('blank')]};
    try{
      const defaults=await styleStore();
      if(defaults){
        const {theme,typography,footer,logo,progressBar,identity,asset,secondary}=defaults;
        const styled={...doc,theme,typography,footer,logo,progressBar,identity,assets:{}};
        if(secondary){
          if(!/^data:image\/(?:png|webp|svg\+xml);base64,/.test(secondary.src)||secondary.id!==identity?.secondaryAssetId)throw Error();
          styled.assets[secondary.id]=secondary;
        }
        if(asset){
          if(!/^data:image\/(?:png|webp|svg\+xml);base64,/.test(asset.src)||asset.id!==logo?.assetId)throw Error();
          styled.assets[asset.id]=asset;
        }
        archive.validate(styled);
        return session(styled);
      }
    }catch{message('默认外观无法读取，已使用出厂设置。')}
    return session(doc);
  }
  function saveTemplate(){
    return run(async()=>{
      await hydrate();
      const data=archive.pack(project,'template');
      if(api){if(!await api.template(data))return}
      else downloadBlob(new Blob([data],{type:'application/zip'}),name(active).replace(/\.(noteslide|json)$/i,'')+'.nstpl');
      message(api?'模板已保存，当前工程保持不变。':'已请求下载模板。');
    });
  }
  function hide(){ $('filePanel').hidePopover() }
  function remove(t){
    saver.cancel(t);
    const i=tabs.indexOf(t);
    tabs.splice(i,1);
    if(t===active){
      active=null;
      if(tabs.length)mount(tabs[Math.min(i,tabs.length-1)]);
      else if(api)api.window('close');
    }else title();
    if(!api)schedule();
  }
  async function close(t){
    if(!await allow(t))return false;
    if(api)await api.discard(t.tabId);
    else if(tabs.length===1) await add(await blank());
    remove(t);return true;
  }
  async function move(t,point){
    if(!api||!tabs.includes(t))return;
    remember();
    await saver.settle(t);
    const payload=TabStore.encode(t);
    if(await api.detach(t.tabId,payload,point))remove(t);
    else message('未能移至目标窗口，工程仍在当前窗口。');
  }
  async function receive({token,id,payload}){
    if(!api)return;
    const before=active;
    let t,ok=false;
    try{
      t=TabStore.decode(payload);
      if(t.tabId!==id)throw Error('工程标签身份不符');
      tabs.push(t);
      activate(t);
      ok=await api.attach(token,true);
      if(!ok)throw Error('标签接收超时');
      if(t.dirty)saver.changed(t);
    }finally{
      if(!ok){
        if(t&&tabs.includes(t))tabs.splice(tabs.indexOf(t),1);
        if(before)mount(before);
        await api.attach(token,false);
      }
    }
  }
  function act(action,t,point){
    if(!idle())return;
    hide();
    return run(async()=>{
      if(action==='new')return add(await blank());
      if(action==='activate')return activate(t);
      if(!tabs.includes(t))return;
      if(action==='close')return close(t);
      if(action==='others'){
        for(const other of [...tabs])if(other!==t&&!await close(other))return;
        activate(t);
      }
      if(action==='move')return move(t,point);
      if(api&&action==='merge')return api.window('merge');
      if(action==='reorder'){
        const i=tabs.indexOf(point);
        if(i>=0){tabs.splice(tabs.indexOf(t),1);tabs.splice(i,0,t);title();if(!api)schedule()}
      }
    });
  }
  async function event(type,data){
    if(!api)return;
    if(type==='liveChanged')return LiveEditor.status(data);
    if(type==='exported')return ExportBar.toast(data);
    if(type==='input'||type==='projectorClosed')return Present.remote(type,data);
    if(type==='close'&&isPresenting()){
      await Present.stop();
      return api.window('cancel');
    }
    if(type==='max')return bar.maximized(data);
    if(type==='recent')return recent(data);
    if(type==='automatic')return saver.update(data);
    if(type==='close'){
      const ok=!busy&&!dragging&&!pending.size&&!printing&&await run(async()=>{
        for(const t of tabs)if(!await allow(t))return false;
        return true;
      });
      return api.window(ok?'approved':'cancel');
    }
    if(type==='transfer'){
      if(!idle())return api.attach(data.token,false);
      return run(()=>receive(data));
    }
    if(!idle())return setTimeout(()=>event(type,data),90);
    if(type==='outside')return review.onDisk(data);
    if(type==='open')return drainOpens();
    if(type==='focus')return act('activate',tabs.find(t=>t.tabId===data));
    if(type==='join')return run(async()=>{
      for(const t of [...tabs])await move(t,{windowId:data});
    });
  }
  // The main process owns the queue. Wake-ups contain no document bytes.
  // Pull serially so a second arrival cannot replace the current candidate.
  let draining=false,again=false;
  async function drainOpens(){
    if(!api)return;
    if(draining){again=true;return}
    draining=true;
    try{
      do{
        again=false;
        while((await api.getPendingOpenFiles()).length){
          if(!idle()){
            if(!active){await new Promise(resolve=>setTimeout(resolve,80));continue}
            setTimeout(drainOpens,120);return;
          }
          await open('cli');
        }
      }while(again);
    }catch(e){message('无法接收待打开文稿。'+e.message)}
    finally{draining=false}
  }
  async function start(){
    if(api?.audience)return Present.audience(api);
    bar=TabStore.build(act,api);
    bindFileTools(api,(...args)=>api?.versions(active.tabId,...args),async doc=>{
      await add(session(doc,name(active).replace(/\.noteslide$/i,'')+' · 恢复版.noteslide',true));
      mark(true);
    });
    masterOptions($('masterGrid'),id=>{
      hide();
      run(()=>add(session(officialProject(id))));
    });
    $('bodyPDF').onclick=e=>{hide();printSlides(false,false,e.shiftKey)};
    $('menuSave').onclick=()=>{hide();save()};
    $('styleSave').onclick=()=>setDefault(false);
    $('styleReset').onclick=()=>setDefault(true);
    bindMarkdown(api,hide);
    PlayerExport.bind(api,hide);
    PublicCopy.bind(api,hide);
    MaterialLibrary.bind(api);
    bindPptxImport(hide,doc=>add(session(doc,'未命名 - 导入演示',true)),()=>active);
    bindPowerPoint(api,hide,doc=>add(session(doc,'未命名 - 提取的模板')));
    $('handout').onclick=e=>{hide();printSlides(true,true,e.shiftKey)};
    ExportBar.bind(api);
    await saver.setup();
    $('save').onclick=()=>save();
    for(const [id,fn] of Object.entries({blank:()=>run(async()=>add(await blank())),tutorial:()=>run(()=>add(session(tutorialProject()))),
      templateSave:saveTemplate,templateNew:()=>open('template'),saveAs:()=>save(true),open:()=>open()})){
      $(id).onclick=()=>{hide();fn()};
    }
    $('importFile').onchange=e=>{
      const f=eventFile(e);eventInput(e).value='';
      if(f)open(-1,f);
    };
    document.addEventListener('keydown',e=>{
      if(busy){e.preventDefault();e.stopImmediatePropagation();return}
      if(!(e.ctrlKey||e.metaKey)||e.isComposing||document.querySelector('dialog[open]')) return;
      const k=e.key.toLowerCase();
      if(!['s','o','t','w','tab'].includes(k))return;
      e.preventDefault();e.stopImmediatePropagation();hide();
      if(k==='s')return save(e.shiftKey);
      if(k==='o')return open();
      if(k==='t')return act('new');
      if(k==='w')return act('close',active);
      act('activate',tabs[(tabs.indexOf(active)+(e.shiftKey?-1:1)+tabs.length)%tabs.length]);
    },true);
    const original=session(project,'',false,current);
    if(api){
      $('pasteImage').hidden=false;
      // An all-windows merge may arrive concurrently from several renderers.
      // Serialize the receive side, keeping independent IPC replies responsive.
      let arrivals=Promise.resolve();
      api.onEvent((type,data)=>{
        if(type==='transfer'){
          arrivals=arrivals.then(()=>event(type,data)).catch(()=>message('接收标签失败，已保留源窗口。'));
        }else event(type,data);
      });
      await run(async()=>{
        const result=await api.start();
        recent(result.recent);
        if(result.incoming)await receive(result.incoming);
        else await load(result);
      });
      await drainOpens();
      if(!active)await add(original);
      await api.window('ready');
      await drainOpens();
    }else{
      document.addEventListener('visibilitychange',()=>{if(document.hidden&&firstEdit)backup()});
      window.addEventListener('pagehide',()=>{if(firstEdit)backup()});
      await run(async()=>{
        try{
          const state=await local();
          if(state?.tabs?.length){
            for(const tab of state.tabs){
              for(const doc of [tab.project,...[...tab.history.past,...tab.history.future].map(h=>h.data)]){
                if(doc.schemaVersion===4)for(const page of doc.slides)Bento.revive(page);
              }
            }
            tabs.push(...state.tabs);
            activate(tabs.find(t=>t.tabId===state.activeId)||tabs[0]);
          }else if(state){
            const {doc}=await archive.restore(state.doc,state.files);
            await add(session(doc,state.filename,state.dirty!==false));
          }
          if(state)status('已恢复暂存');
        }catch(e){
          writing=false;tabs.length=0;active=null;
          throw Error('暂存读取失败，已暂停覆盖。'+e.message);
        }
      });
      if(!active)await add(original);
    }
    document.body.dataset.ready='true';
  }
  async function clipboard(card){
    if(busy)return;
    try{
      if(!api){
        for(const item of await navigator.clipboard.read()){
          const mime=item.types.find(t=>t.startsWith('image/'));
          if(mime)return replaceImage(card,new File([await item.getType(mime)],'clipboard.'+mime.split('/')[1],{type:mime}));
        }
        return message('剪贴板中没有可读取的图片。');
      }
      const f=await api.image();
      if(!f) return message('剪贴板中没有可读取的图片。');
      await replaceImage(card,new File([f.data],f.name,{type:f.type}),'已从系统剪贴板粘贴');
    }catch{message('无法读取系统剪贴板图片，请尝试拖入文件。')}
  }
  async function readClipboard(){
    const {files,text,html}=await requireValue(api).clipboard();
    return {files:files.map(f=>new File([f.data],f.name,{type:f.type})),text,html};
  }
  function print(range,handout=false,ask=false,labels=[]){
    if(!api) return window.print();
    return run(async()=>{message(await api.print(active.tabId,range,handout,ask,labels)?'PDF 已保存。':'已取消 PDF 导出。')});
  }
  async function importPages(file){
    hide();
    if(!api&&!file) return $('pageFile').click();
    await run(async()=>{
      const raw=api?await api.importPages():new Uint8Array(await file.arrayBuffer());
      if(raw) showImport(await archive.open(raw));
    });
  }
  const focusPage=()=>thumbs[current]?.closest('.thumb').focus({preventScroll:true});
  function copyPage(i){
    const doc={...project,slides:[project.slides[i]]};
    return run(async()=>{
      await hydrate(doc);
      const raw=archive.pack(doc);
      if(api)await api.copy(raw);
      else webPage=raw;
      message('已复制整页，可在另一工程的缩略图栏粘贴。');
    }).finally(focusPage);
  }
  function pastePage(){
    return run(async()=>{
      const raw=api?await api.paste():webPage;
      if(!raw) return message('请先在缩略图栏复制页面。');
      await mergeSlides(await archive.open(raw),[0],true);
    }).finally(focusPage);
  }
  return {sessionInfo:()=>({documentName:active?name(active):'未命名演示',filePath:active?.filePath||'',tabId:active?.tabId||'local',dirty:!!active?.dirty,revision:active?.rev||0}),
    opened:()=>tabs.map(t=>t.filePath).filter(Boolean),sourcePath:()=>active?.filePath,exportOptions:(ask=false)=>({id:active.tabId,ask}),desktop:!!api,drop,copyCard:(...args)=>requireValue(api).copyCard(...args),saveImage:(...args)=>requireValue(api).saveImage(...args),idle,screen:(...params)=>api?.screen(...params),sheetCSS:()=>api?.sheetCSS(),
    batch:(...params)=>requireValue(api).batch(...params),savePNG:(...params)=>requireValue(api).png(...params),navigated,cropPending,hydrate,source,importPages,copyPage,pastePage,run,start,edited,title,clipboard,readClipboard,print};
})();
