'use strict';
// Keep the editing selection alive when contextual buttons are clicked.
const ContextBar=(()=>{
  const tools=$('tools'),image=$('contextImage'),card=$('contextCard'),multi=$('contextMulti'),table=$('contextTable');
  let adapt,asText,tint,add,link,unlink,dots,refresh,tableFormat,back;
  function control(parent,key,label,action,caption=''){
    const b=button(parent,'',label,'',action);
    iconText(b,key,caption);return b;
  }
  function bind(layout){
    adapt=layout;
    control(image,'annotate','标注',()=>$('annotate').click(),'标注').classList.add('primaryAction');
    control(image,'lens','局部放大图',()=>Magnifiers.start(selected),'局部放大图').classList.add('primaryAction');
    control(image,'crop','裁切',()=>$('startCrop').click(),'裁切');
    control(image,'trim','自动去白边',()=>$('autoTrim').click(),'去白边');
    control(image,'sync','同步裁切/缩放',()=>FigureSuite.toggle(selected),'同步').id='figureSyncQuick';
    control(image,'replace','替换图片',()=>$('replace').click(),'替换').dataset.allowEmpty='true';
    refresh=control(image,'refresh','刷新原图',()=>FigureLinks.refresh(selected),'刷新原图');

    add=[['body','文本'],['image','图'],['table','表']].map(([key,label])=>
      control(card,'plus','卡内添加'+label,()=>addBlock(key),label));
    add.forEach(b=>b.dataset.block='true');
    tint=control(card,'tint','微底色强调',()=>{
      setTint(!$('tinted').checked);
      sync();
    },'微底色');
    dots=element(card,'div');
    dots.setAttribute('aria-label','彩线色点');
    ThemeSlotDots(dots,i=>$('themeSlot').querySelectorAll('button')[i].click());
    link=control(card,'sync','设为同步',()=>groupAction(true),'同步');
    unlink=control(card,'unlink','取消同步',()=>groupAction(false),'取消同步');
    for(const [action,label] of Object.entries({header:'表头高亮',highlight:'高亮此行',addRow:'插行',addCol:'插列',delRow:'删行',delCol:'删列',merge:'合并',split:'拆分',decimal:'小数点对齐',compact:'紧凑行高',normal:'标准行高'})){
      const b=control(table,action,label,()=>editTable(selected,action),['header','highlight','decimal'].includes(action)?label:'');
      b.dataset.action=action;
    }
    tableFormat=control(table,'text','编辑单元格文字格式',()=>{
      const n=selected;
      if(!editing){
        const root=nodeEl(n);focusTable(n,root.row??0,root.col??0);
      }
      asText=n;sync();
    });
    button(multi,'organizeGrid','整理为 Bento 便签网格','整理为网格',()=>Free.organize());
    back=control($('insert'),'back','返回表格工具',()=>{asText=null;sync()});
    back.hidden=true;
    for(const [key,icon,label] of [
      ['left','left','左对齐'],['center','center','水平居中'],['right','rightAlign','右对齐'],
      ['top','left','顶对齐'],['middle','center','垂直居中'],['bottom','rightAlign','底对齐'],
      ['spreadX','spread','水平分布'],['spreadY','spread','垂直分布'],['width','equal','等宽'],['height','equal','等高']
    ]){
      const b=control(multi,icon,label,()=>Free.arrange(key));
      b.dataset.operation=key;
      if(['top','middle','bottom','spreadY','height'].includes(key))b.className='turn';
    }
    sync();
  }
  function sync(){
    if(!adapt)return;
    if(asText!==selected||!editing)asText=null;
    const cards=cardTargets(),many=Free.multi();
    const mode=many?'multi':selected?.type==='table'&&!asText?'table':
      editing?.isConnected&&!preview?'text':
      ['image','free-image'].includes(selected?.type)?'image':cards.length?'card':'none';
    back.hidden=!asText;
    if(mode==='image'){
      for(const b of image.querySelectorAll('button'))b.disabled=isLocked(selected)||(!b.dataset.allowEmpty&&!selected.imageAssetId);
      FigureSuite.quick(selected);
      refresh.hidden=!host.desktop||!selected.imageSource?.linked;
    }else if(mode==='table'){
      if(nodeEl(selected))updateTableButtons(selected,nodeEl(selected),table);
      tableFormat.disabled=isLocked(selected);
    }else if(mode==='card'){
      const locked=cards.some(isLocked),hasGroup=cards.some(c=>c.syncGroupId);
      for(const b of add){b.hidden=cards.length>1;b.disabled=locked}
      tint.hidden=project.theme.surface?.presetId==='pure-white';
      tint.setAttribute('aria-pressed',String(cards.every(c=>c.tinted)));
      tint.disabled=locked;
      link.hidden=hasGroup&&cards.length===1;
      link.disabled=locked||!Bento.canSync(cards);
      link.title=link.disabled?'按 Ctrl 或 ⌘ 点选多张同构便签后同步':'设为同步';
      unlink.hidden=!hasGroup;unlink.disabled=locked;
      dots.hidden=!cards[0].accent;
      if(!dots.hidden){
        dots.update(cards[0].accent.slot);
        for(const b of dots.children)b.disabled=locked;
      }
    }else if(mode==='multi'){
      for(const b of multi.querySelectorAll('button'))b.disabled=picked.some(isLocked)||picked.length<3&&!!b.dataset.operation?.startsWith('spread');
    }
    if(tools.dataset.mode===mode)return;
    tools.dataset.mode=mode;
    if(mode==='text')adapt();
    else for(const id of ['morePanel','linePanel'])if($(id).matches(':popover-open'))$(id).hidePopover();
  }
  return {bind,sync};
})();
