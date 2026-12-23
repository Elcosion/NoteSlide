'use strict';
function bindPaletteCommands(){
  const dialog=$('commands'),input=requireValue(dialog.querySelector('input')),list=requireValue(dialog.querySelector('[role=listbox]'));
  const pinyin=new Intl.Collator('zh-CN-u-co-pinyin');
  const starts=Array.from('阿八嚓哒妸发旮哈击喀垃妈拿哦啪期然撒他挖昔压匝');
  const initials=s=>s.replace(/\p{Script=Han}/gu,c=>'abcdefghjklmnopqrstwxyz'[Math.max(0,starts.findLastIndex(x=>pinyin.compare(c,x)>=0))]);
  const norm=s=>s.toLowerCase().replace(/[\s·-]/g,'');
  function score(q,item){
    if(!q)return 0;
    if(Number(q)===item.page||item.key===q)return 100;
    const title=norm(item.label);
    if(title.startsWith(q))return 80;
    if(title.includes(q))return 60;
    if(item.terms.includes(q))return 40;
    let pos=0;
    for(const c of q){
      const i=item.terms.indexOf(c,pos);
      if(i<0)return -1;
      pos=i+1;
    }
    return 1;
  }
  function items(){
    const commands=[],s=slide(),field=editing,pair=[...rangeAt];
    const add=(group,label,aliases,run,key)=>commands.push({
      group,label,key,run,terms:norm(label+' '+group+' '+aliases+' '+initials(group+label)+' '+initials(label))
    });
    add('放映','从当前页放映','presentation play slideshow shiftf5',()=>startShow('current'));
    add('放映','从头放映','start first f5',()=>startShow('first'));
    add('放映','演讲者排练视图','presenter rehearse yjzst',()=>startShow('presenter'));
    if(host.desktop)add('放映','双屏放映','dual screen',async()=>await host.screen('available')?startShow('dual'):message('请连接第二块显示器。'));
    add('导出','导出为 PowerPoint (.pptx)…','export pptx powerpoint',()=>$('exportPptx').click());
    add('文件','从 PPTX 提取模板 (.nstpl)…','extract template powerpoint',()=>$('extractPptx').click());
    add('导出','导出 PDF','print export',()=>printSlides(pdfIncludesBackup()));
    if(project.slides.some(s=>s.isBackup))add('导出','导出全部 PDF（含备用页）','export all',()=>printSlides(true));
    add('页面',s.isBackup?'恢复为正文页':'设为备用页','backup skip',()=>setBackup([current],!s.isBackup));
    add('页面','看片台总览','light table overview ctrlg',toggleTableOverview);
    for(const scale of [2,3])add('导出','导出本页高清 PNG · '+scale+'x','export png'+scale,()=>exportPNG(scale,current));
    add('文件','全稿图片一键自动去白边','trim all images crop margins',trimDeck);
    add('设置','通用与外观','preferences settings',()=>$('settings').click());
    add('设置','AI 接入','ai mcp codex cli skill path',()=>{$('settings').click();$('aiTab').click()});
    add('文件','快速上手教程','tutorial',()=>$('tutorial').click());
    add('文件','从模板新建','template nstpl',()=>$('templateNew').click());
    add('文件','另存为模板','save template nstpl',()=>$('templateSave').click());
    add('文件','打开工程','open noteslide',()=>$('open').click());
    add('文件','导入其他工程页面','import noteslide slides',()=>$('importPages').click());
    if(!fixedPage(s)){
      const conf=Bento.header(s);
      for(const [key,label,hint] of [['title','页标题','title'],['subtitle','副标题','subtitle'],['footer','底部结论条','banner conclusion footer']])
        add('页面布局',(conf[key]?'隐藏':'显示')+label,hint,()=>changeHeader(key,!conf[key]));
      if(conf.canLeft)add('页面布局',conf.placement==='left'?'恢复通栏页眉':'左置页眉','header left full',()=>changeHeader('placement',conf.placement==='left'?'full':'left'));
      add('便签','设为同步','sync link',()=>groupAction(true));
      add('便签','取消同步','unsync unlink',()=>groupAction(false));
    }
    project.slides.forEach((page,i)=>{
      add('跳转到页面',pageLabel(i).padStart(2,'0')+'　'+slideTitle(page),'go slide page',()=>go(i));
      commands.at(-1).page=+pageLabel(i);
      commands.at(-1).key=norm(pageLabel(i));
    });
    for(const [key,title] of Object.entries(layouts))
      add('新建页面',title,'new slide page '+key+' 新建'+title,()=>mutate(()=>{project.slides.splice(++current,0,createSlide(key))},'新建页面'));
    const names=['image text','big figure','image only','two figures','bullets','text','metric','formula math','banner','blank','data table'];
    libraryNames.forEach((name,i)=>add('添加便签',name,'add card note '+names[i],()=>fixedPage(s)?message('请先切换到内容页。'):insertNode(makePaper(i)),i===10?'table':undefined));
    presets.forEach(({id,label},i)=>add('切换配色',label,'theme color palette '+id,()=>applyPreset(i)));
    for(const [group,chars,names] of symbolGroups)chars.split(' ').forEach((ch,i)=>{
      const name=names.split(' ')[i];
      add('插入符号',ch+'　'+name,'symbol '+group,()=>{
        if(!field?.isConnected)return message('请先将光标放在文本或表格中。');
        editing=field;restore(pair);insertText(ch);
        recentSymbols=[ch,...recentSymbols.filter(x=>x!==ch)].slice(0,10);
      },norm(name));
    });
    return commands;
  }
  let actions=[],index=0;
  function move(to){
    const rows=list.children;
    if(!rows.length||!rows[0].matches('button'))return;
    rows[index]?.setAttribute('aria-selected',String(false));
    index=(to+rows.length)%rows.length;
    rows[index].setAttribute('aria-selected',String(true));
    rows[index].scrollIntoView({block:'nearest'});
    input.setAttribute('aria-activedescendant',rows[index].id);
  }
  function filter(){
    const q=norm(input.value);
    list.replaceChildren();index=0;
    const ranked=actions.map(item=>({item,rank:score(q,item)}));
    const threshold=ranked.some(x=>x.rank>=40)?40:0;
    ranked.filter(x=>x.rank>=threshold).sort((a,b)=>b.rank-a.rank)
      .forEach(({item},i)=>{
        const row=element(list,'button');
        row.id='command-'+i;row.tabIndex=-1;row.setAttribute('role','option');
        element(row,'span','',item.label);element(row,'small','',item.group);
        row.onclick=()=>{dialog.close();item.run()};
        row.onpointermove=()=>{if(index!==i)move(i)};
      });
    if(!list.children.length)element(list,'p','','未找到匹配的页面或指令');
    move(0);
  }
  function open(){
    if(preview||isPresenting()||!host.idle()||dragging||document.querySelector('dialog[open]'))return;
    if(cropping)finishCrop(true);
    endAnnotations();remember();
    actions=items();input.value='';
    dialog.showModal();input.focus();filter();
  }
  $('search').onmousedown=e=>e.preventDefault();
  $('search').onclick=open;
  input.oninput=filter;
  dialog.onclose=()=>{if(!dialog.open){actions=[];list.replaceChildren()}};
  dialog.onkeydown=e=>{
    if(e.isComposing)return;
    if(!['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape')dialog.close();
    else if(e.key==='Enter')list.querySelector('[aria-selected=true]')?.click();
    else move(index+(e.key==='ArrowDown'?1:-1));
  };
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
  window.addEventListener('keydown',e=>{
    if(!e.isComposing&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'&&!isPresenting()){
      e.preventDefault();e.stopImmediatePropagation();
      if(dialog.open)dialog.close();else open();
    }
  },true);
}
