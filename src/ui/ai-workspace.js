'use strict';
const AIWorkspace=(()=>{
  const storageKey='noteslide.ai.v5',initialShortcut='Ctrl+Shift+A';
  const styles={surface:'apple-light',showAccents:false,showNumbers:false,inlineNumbers:true,tableStyle:'apple-clean',imageRadiusPt:0,minBodyPt:11,density:'standard'};
  let prefs=/** @type {any} */({});
  try{prefs=JSON.parse(localStorage.getItem(storageKey)||'{}')||{}}catch{}
  function preferences(){
    return {stylePreference:prefs.stylePreference||{},global:prefs.global||'',project:project.aiInstructions||'',page:slide()?.aiInstructions||''};
  }
  const live=()=>typeof LiveEditor!=='undefined'?LiveEditor:null;
  const connected=()=>host.desktop&&live()?.enabled()&&live()?.connected();
  let load=()=>{};
  const localKey=()=>host.sourcePath()||host.sessionInfo().tabId;
  const pending=new Map();
  async function feedback(file,current,delivery=undefined){
    const api=storage.api;
    if(!api)return;
    const before=await api.feedback('baseline',file);
    return api.feedback(delivery?'deliver':'report',file,delivery,HumanFeedback.compare(before,current),delivery?current:undefined);
  }
  function deliver(previous){
    const baseline=HumanFeedback.snapshot(project);
    if(!host.sourcePath())pending.set(host.sessionInfo().tabId,baseline);
    feedback(localKey(),previous,baseline).catch(e=>message('未记录交付基线：'+e.message));
  }
  function saved(t){
    if(!storage.api||!t.filePath)return;
    const current=HumanFeedback.snapshot(t.project),first=pending.get(t.tabId);
    pending.delete(t.tabId);
    const job=first?storage.api.feedback('deliver',t.filePath,first,[]).then(()=>feedback(t.filePath,current)):feedback(t.filePath,current);
    job.catch(e=>message('未记录修改反馈：'+e.message));
  }
  function settings(){
    const body=element($('aiPane'),'section','aiPrefs');
    $('aiPane').prepend(body);
    const row=element(body,'label'),enable=element(row,'input');
    enable.type='checkbox';enable.id='aiSessionEnabled';enable.disabled=!host.desktop;
    row.append('允许本地 AI 客户端连接当前会话'+(host.desktop?'':'（桌面版）'));
    const msg=$('settingsStatus');
    enable.onchange=async()=>{
      enable.disabled=true;
      try{await live()?.toggle(enable.checked)}
      catch(e){msg.textContent=String(e)}
      finally{enable.disabled=false;enable.checked=!!live()?.enabled()}
    };
    const details=element(body,'details');
    element(details,'summary','','设计规范与制稿指令');
    function area(key,label,rows=2){
      const el=element(element(details,'label','',label),'textarea');
      el.id='aiPref'+key;el.rows=rows;el.spellcheck=false;return el;
    }
    const style=area('Style','个人设计规范 JSON · 本机',6);
    element(details,'small','','清空 JSON 可恢复默认。全局偏好只保存在本机，工程和单页指令随文稿保存。');
    const globalPref=area('Global','全局个人 AI 制稿偏好'),deckPref=area('Deck','本工程追加指令'),pagePref=area('Page','本页追加指令');
    const shortcut=element(element(details,'label','','框选快捷键 · 按下新组合，退格复位'),'input');
    shortcut.readOnly=true;shortcut.id='aiShortcut';
    shortcut.onkeydown=e=>{
      if(e.key==='Tab'||e.key==='Escape')return;
      e.preventDefault();e.stopPropagation();
      if(e.key==='Backspace')shortcut.value=initialShortcut;
      else if((e.ctrlKey||e.metaKey)&&e.shiftKey&&/^[a-z]$/i.test(e.key))shortcut.value=chord(e);
    };
    button(details,'saveAIPreferences','保存偏好','保存偏好',()=>{
      try{
        const json=JSON.parse(style.value.trim()||'{}');
        if(!json||typeof json!=='object'||Array.isArray(json)||Object.keys(json).some(k=>!Object.hasOwn(styles,k)||typeof json[k]!==typeof styles[k])||
          json.surface!==undefined&&!['apple-light','dark-keynote','swiss-paper','pure-white'].includes(json.surface)||
          json.density!==undefined&&!['standard','compact','spacious'].includes(json.density)||
          json.tableStyle!==undefined&&!Object.hasOwn(TableStyle.presets,json.tableStyle)||
          json.imageRadiusPt<0||json.imageRadiusPt>100||json.minBodyPt<11||json.minBodyPt>72)throw Error('请检查风格字段、母版与表格样式名称、圆角和字号');
        const next={stylePreference:json,global:globalPref.value,shortcut:shortcut.value};
        localStorage.setItem(storageKey,JSON.stringify(next));prefs=next;
        if(deckPref.value!==(project.aiInstructions||'')||pagePref.value!==(slide().aiInstructions||'')){
          record('','修改制稿指令');project.aiInstructions=deckPref.value;slide().aiInstructions=pagePref.value;
        }
        msg.textContent='偏好已保存';msg.classList.remove('failed');
      }catch(e){msg.textContent=String(e);msg.classList.add('failed')}
    }).className='primary';
    const learned=element(body,'details');
    learned.hidden=!storage.api;
    const summary=element(learned,'summary','','人工修改与偏好');
    const list=element(learned,'div');
    async function refresh(){
      if(!storage.api)return;
      const key=localKey(),report=await feedback(key,HumanFeedback.snapshot(project));
      if(key!==localKey())return;
      list.replaceChildren();
      summary.textContent='人工修改与偏好 · '+report.suggestions.length+' 条待确认';
      element(list,'p','',report.hasBaseline?'相对上次 AI 交付有 '+report.changes.length+' 项变化。':'本稿暂无 AI 交付基线。');
      element(list,'p','','本机已确认 '+JSON.stringify(report.stylePreference));
      element(list,'small','',report.preferencesPath);
      if(report.changes.length){
        const record=element(list,'details');
        element(record,'summary','','查看变化明细');
        const labels={showNumbers:'编号',showAccents:'彩线',imageCrop:'裁边',imageTransform:'图像视野',rect:'位置与尺寸',
          fontSizePt:'字号',tableStyle:'表格风格',surface:'母版',density:'密度',content:'内容',notes:'备注',imageFingerprint:'图像'};
        for(const c of report.changes){
          const i=project.slides.findIndex(s=>s.id===c.slideId);
          const where=i<0?'全稿':'第 '+(i+1)+' 页';
          const value=['content','notes','imageFingerprint'].includes(c.field)?'已修改':JSON.stringify(c.before)+' → '+JSON.stringify(c.after);
          element(record,'p','',where+' · '+(labels[c.field]||c.field)+' '+value);
        }
      }
      for(const item of report.suggestions){
        const label='确认 '+item.field+' = '+item.value+'（'+item.count+' 次）';
        button(list,'',label,label,()=>host.run(async()=>{
          const prev=prefs.stylePreference||{};
          if(style.value!==JSON.stringify(prefs.stylePreference??styles,null,2))throw Error('请先保存正在编辑的偏好。');
          if(Object.hasOwn(prev,item.field)&&prev[item.field]!==item.value&&!confirm('将已有 '+item.field+' 从 '+prev[item.field]+' 改为 '+item.value+'？'))return;
          if(localKey()!==key)throw Error('当前文稿已变更，请重新打开偏好。');
          await storage.api?.feedback('confirm',key,item);
          prefs.stylePreference={...prev,[item.field]:item.value};
          localStorage.setItem(storageKey,JSON.stringify(prefs));load();
        }));
      }
      button(list,'clearFeedback','清空本机反馈记录和已提炼偏好','清空反馈与提炼偏好',()=>host.run(async()=>{
        await storage.api?.feedback('clear',key);pending.clear();
        for(const [k,v] of Object.entries(report.stylePreference))if(prefs.stylePreference?.[k]===v)delete prefs.stylePreference[k];
        localStorage.setItem(storageKey,JSON.stringify(prefs));load();
      }));
    }
    load=()=>{
      refresh().catch(e=>{summary.textContent='反馈读取失败 '+e.message});
      enable.checked=!!(host.desktop&&live()?.enabled());
      const p=preferences();
      style.value=JSON.stringify(prefs.stylePreference??styles,null,2);
      globalPref.value=p.global;deckPref.value=p.project;pagePref.value=p.page;
      shortcut.value=prefs.shortcut||initialShortcut;
    };
  }
  const objects=()=>allCards(slide()).map(n=>n.type==='table'?Free.node(n)||n:n);
  function chord(e){return 'Ctrl+Shift+'+(e.altKey?'Alt+':'')+e.key.toUpperCase()}
  const tasks=[
    ['优化当前页排版','调整间距与对齐，修复遮挡、溢出和难以阅读的字号，保持图表比例。','page'],
    ['精简当前页文字','以结论作标题，删减重复表述，保留限定条件和证据。','page'],
    ['统一全稿样式','统一标题层级、字号、配色和表格风格。','deck'],
    ['检查图表与公式','检查刻度、图注、单位和公式排版，列出可复查的问题。'],
    ['生成演讲备注','为每页起草口语化讲解、关键证据和过渡句。'],
    ['生成答辩备用页建议','预判听众的追问，列出建议的备用页和所需证据。'],
    ['翻译为英文','翻译为简洁的学术英文，保留专名、公式、数值和单位。']
  ];
  function bind(){
    settings();
    const tabs=$('inspectorTabs'),aside=requireValue(tabs.parentElement);
    const drawer=element(aside,'div','editOnly');drawer.id='aiWorkspace';drawer.hidden=true;tabs.before(drawer);
    const header=element(drawer,'div','aiRow');element(header,'strong','','AI 工作面板');
    const more=button(header,'aiMore','更多 AI 操作','更多',null);
    more.setAttribute('popovertarget','aiActions');
    button(header,'closeAIWorkspace','收起面板','收起',()=>open(false));
    const name=element(drawer,'div','aiDoc'),status=element(drawer,'div','aiBadges');
    const badge=element(status,'span'),guard=element(status,'span'),manual=element(status,'span');
    const target=element(drawer,'div','aiTabs');
    const drafts=new WeakMap();
    let scope='page',timer,session,selection,revision,overlay,work,frame;
    const tabsByScope=new Map();
    for(const [key,label] of Object.entries({selection:'选中对象',page:'当前页',deck:'全稿'})){
      tabsByScope.set(key,button(target,'aiScope'+key,label,label,()=>{clearRegion();scope=key;sync()}));
    }
    const hint=element(drawer,'small');
    const pick=button(drawer,'aiRegion','框选区域','框选区域',begin);
    const previewImage=element(drawer,'img','aiCrop');previewImage.hidden=true;previewImage.alt='已框选的画布区域';
    element(drawer,'h4','','科研任务');
    const grid=element(drawer,'div','aiTasks');
    for(const [label,instruction,key] of tasks){
      button(grid,'',label,label,()=>{
        if(key){clearRegion();scope=key}
        sync();prompt.value=instruction;feedback.textContent='';prompt.focus();
      });
    }
    const prompt=element(drawer,'textarea');
    prompt.id='aiRequest';prompt.rows=4;prompt.placeholder='描述希望 AI 完成的工作…';prompt.setAttribute('aria-label','任务需求');
    const copy=button(drawer,'copyAITask','复制完整上下文任务','复制完整上下文任务',()=>submit(false));
    const send=button(drawer,'sendAITask','发送给已连接 AI','发送给已连接 AI',()=>submit(true));
    const feedback=element(drawer,'small');feedback.setAttribute('role','status');
    element(drawer,'small','aiPrivacy','任务含文件路径、制稿指令及框选截图，请确认分享范围。');
    function sync(){
      if(!slide())return;
      if(!valid()){
        const expired=!!frame&&session===project;
        if(session!==project){scope='page';prompt.value=drafts.get(project)||''}
        clearRegion();session=project;selection=slide();revision=project.meta.updatedAt;
        feedback.textContent=expired?'页面已变更，请重新框选。':'';
        if(expired){scope='selection';prompt.value=''}
      }
      const online=!!connected();
      send.disabled=!online;send.title=online?'提交到本机会话':'等待本地 AI 客户端连接';
      send.className=online?'primary':'';copy.className=online?'':'primary';
      const setText=(el,text)=>{if(el.textContent!==text)el.textContent=text};
      setText(name,host.sourcePath()?.split(/[\\/]/).pop()||project.meta.title||'未命名工程');
      setText(badge,online?'已连接':!host.desktop?'离线网页':live()?.enabled()?'等待连接':'会话关闭');
      const g=AIGuard.policy(project.aiGuard);
      setText(guard,g.protectNumbersAndUnits&&g.protectFormulas?'数据保护中':g.protectNumbersAndUnits||g.protectFormulas||g.protectImages?'部分保护':'数据未保护');
      const n=objects().filter(item=>item.manualOverrides||item.aiPermissions).length;
      setText(manual,'人工保护 '+n);
      for(const [k,b] of tabsByScope)b.setAttribute('aria-pressed',String(scope===k));
      setText(hint,frame?'已框选 · 命中 '+frame.elementIds.length+' 个对象':scope==='selection'?'已选 '+picked.length+' 个对象':scope==='page'?'第 '+(current+1)+' 页 · '+slideTitle(slide()):'共 '+project.slides.length+' 页');
      setText(pick,'框选区域   '+(prefs.shortcut||initialShortcut));
    }
    function open(on){
      drawer.hidden=!on;aside.classList.toggle('aiWorking',on);
      $('quickAI').setAttribute('aria-expanded',String(on));clearInterval(timer);
      if(on){
        if(aside.inert)$('edgeRight').dispatchEvent(new PointerEvent('pointerenter'));
        aside.scrollTop=0;sync();timer=setInterval(sync,450);
      }else{
        if(session&&!frame)drafts.set(session,prompt.value);
        clearRegion();session=null;selection=null;prompt.value='';
      }
    }
    $('quickAI').onclick=()=>open(drawer.hidden);
    function valid(){return selection===slide()&&session===project&&revision===project.meta.updatedAt}
    function clearRegion(){
      frame=null;work=null;previewImage.hidden=true;previewImage.removeAttribute('src');
      overlay?.remove();overlay=null;
      if(drawer.hidden){selection=null;session=null}
    }
    async function submit(transmit){
      try{
        if(!valid()&&frame){sync();throw Error('页面已变更，请重新框选')}
        sync();
        const before=selection,stamp=revision;
        const ids=frame?.elementIds||picked.map(n=>Free.node(n)?.id||n.id);
        if(scope==='selection'&&!ids.length&&!frame)throw Error('请先选中对象或框选区域');
        const request=prompt.value.trim()||'检查当前范围的版式并给出改进建议。';
        const state=await live()?.state();
        if(drawer.hidden||!valid()||before!==selection||stamp!==revision)throw Error('内容已变化，请重新确认任务');
        const context={
          version:'5.1.0',documentName:state?.documentName||name.textContent,filePath:host.sourcePath()||null,
          deckRevision:state?.deckRevision||project.meta.updatedAt,slideId:slide().id,slideIndex:current+1,
          scope:frame?'region':scope,selectedElementIds:ids,aiGuard:AIGuard.policy(project.aiGuard),
          preferences:preferences(),manualProtection:true,slideLocked:!!slide().aiLock?.locked,
          protectedElements:objects().filter(n=>n.manualOverrides||n.aiPermissions||n.aiLock?.locked).map(n=>({
            elementId:n.id,manualOverrides:n.manualOverrides,aiPermissions:n.aiPermissions,aiLock:n.aiLock
          }))
        };
        const text=[
          '请使用 NoteSlide 5.1 完成以下任务。',request,
          '仅在指定范围内修改，保持原始数据、误差、公式、单位和实验图不变，尊重所有人工调整与对象锁。',
          frame?'仅处理截图中命中的元素，禁止修改 protectedElementIds 或框外内容。':'',
          '先用 noteslide_get_editor_state 核对文件与修订号，按需使用 noteslide_get_outline、noteslide_get_slide 读取内容。',
          '若无本地会话，请向我索取 .noteslide 文件并在副本上工作。',
          '通过 noteslide_apply_operations 提交 expectedRevision 与 operations，先 dryRun 预演，冲突时重新读取。由我在编辑器中确认修改。',
          'CLI 可用 noteslide get_editor_state 和 noteslide apply @active --ops ops.json。',
          JSON.stringify(context)
        ].filter(Boolean).join('\n');
        if(transmit){
          if(!connected())throw Error('请先连接本地客户端');
          await live()?.send({prompt:text,context,region:frame||undefined});
          feedback.textContent='已提交到本地会话，等待 AI 读取任务。';
        }else{
          await navigator.clipboard.writeText(text+(frame?'\n区域截图与坐标（PNG base64）\n'+JSON.stringify(frame):''));
          feedback.textContent='已复制任务和上下文。';
        }
      }catch(e){feedback.textContent=e instanceof Error?e.message:String(e)}
    }
    async function capture(region){
      const p={slideId:slide().id,region};
      const img=await AIVision.query('render_region',p);
      if(!('png' in img))throw Error('未生成截图');
      const page=await AIVision.query('get_slide',{slideId:p.slideId});
      if(!('elements' in page))throw Error('页面信息缺失');
      const ids=img.elements.map(n=>n.elementId);
      return {...img,elementIds:ids,logicalRect:{x:region.x*960,y:region.y*540,w:region.w*960,h:region.h*540},
        protectedElementIds:page.elements.filter(n=>n.locked||!ids.includes(n.elementId)).map(n=>n.elementId)};
    }
    function begin(){
      if(!host.idle()||isPresenting()||preview||cropping||annotating||dragging||document.querySelector('dialog[open]'))return;
      activeElement().blur();clearRegion();sync();feedback.textContent='';
      const node=element(document.body,'div','aiLasso editOnly');overlay=node;
      node.id='aiLasso';
      const mask=element(node,'div','aiMask'),box=element(mask,'div','aiBox');box.hidden=true;
      function position(){
        const {left,top,width,height}=pages[current].getBoundingClientRect();
        Object.assign(mask.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      }
      position();
      const tip=element(node,'div','aiChoice','拖动框选区域 · Esc 取消');
      tip.style.left='calc(50% - 92px)';tip.style.bottom='40px';
      node.onpointerdown=e=>{if(e.target===node||e.target===tip)clearRegion()};
      mask.onpointerdown=e=>{
        if(e.button||work)return;
        e.preventDefault();e.stopPropagation();position();
        mask.setPointerCapture(e.pointerId);
        const b=mask.getBoundingClientRect();
        const x0=clamp(e.clientX-b.left,0,b.width),y0=clamp(e.clientY-b.top,0,b.height);
        let left=0,top=0,w=0,h=0;
        function draw(ev){
          const x=clamp(ev.clientX-b.left,0,b.width),y=clamp(ev.clientY-b.top,0,b.height);
          left=Math.min(x,x0);top=Math.min(y,y0);w=Math.abs(x-x0);h=Math.abs(y-y0);
          Object.assign(box.style,{left:left+'px',top:top+'px',width:w+'px',height:h+'px'});
          box.hidden=false;tip.hidden=true;
        }
        mask.onpointermove=draw;mask.onpointercancel=clearRegion;
        mask.onpointerup=ev=>{
          draw(ev);mask.onpointermove=mask.onpointerup=null;
          if(w<5||h<5||!valid()){clearRegion();return}
          mask.style.cursor='default';tip.hidden=false;
          tip.textContent='让 AI 修改此区域';tip.style.bottom='';
          const icon=$('quickAI').querySelector('svg');if(icon)tip.prepend(icon.cloneNode(true));
          async function chooseTask(task){
            const shot=await work;
            if(node!==overlay)return;
            if(!shot||!valid()){clearRegion();message('请重新框选当前页面');return}
            frame=shot;node.remove();overlay=null;scope='selection';open(true);
            previewImage.src='data:image/png;base64,'+frame.png;previewImage.hidden=false;
            prompt.value=task;prompt.focus();
          }
          for(const [title,instruction] of [['优化排版',tasks[0][1]],['精简文字',tasks[1][1]],['描述需求','']]){
            button(tip,'',title,title,()=>chooseTask(instruction));
          }
          button(tip,'','取消框选','取消',clearRegion);
          tip.style.left=clamp(b.left+left+w/2-tip.offsetWidth/2,8,innerWidth-tip.offsetWidth-8)+'px';
          const y=b.top+top+h+10;
          tip.style.top=(y+tip.offsetHeight<innerHeight?y:Math.max(8,b.top+top-tip.offsetHeight-10))+'px';
          work=capture({x:left/b.width,y:top/b.height,w:w/b.width,h:h/b.height}).catch(e=>{
            if(node===overlay){clearRegion();message('截图失败 · '+String(e))}
          });
        };
      };
    }
    window.addEventListener('keydown',e=>{
      if(overlay){
        if(e.key==='Escape')clearRegion();
        e.preventDefault();e.stopImmediatePropagation();return;
      }
      if(e.shiftKey&&(e.ctrlKey||e.metaKey)&&chord(e)===(prefs.shortcut||initialShortcut)&&
        !isPresenting()&&!document.querySelector('dialog[open]')){
        e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)begin();
      }
    },true);
    return more;
  }
  return {bind,preferences,deliver,saved,loadPreferences:()=>load()};
})();
