'use strict';
const EditorHints=(()=>{
  function sync(){
    const n=selected,kind=n?.type?.replace(/^free-/,'');
    let text='双击空白写字 · 拖入图片 · 按 ? 查看快捷键';
    if(picked.length>1)text=Free.multi()?'右键整理为便签网格 · 使用工具栏对齐或分布':'右键合并便签 · 选择相同结构的便签可同步';
    else if(n&&isLocked(n))text='对象已锁定 · 解锁后可调整';
    else if(kind==='image')text=n.imageAssetId?'拖动边框移动 · 拖角点缩放 · 双击裁切':'点击选图 · 拖入图片 · Ctrl+V 粘贴';
    else if(kind==='table')text='Tab 切换单元格 · 拖动边框移动 · 右键转置';
    else if(kind==='text')text=n.placement?.mode==='anchored'?'文字跟随便签 · 拖动边框调整位置':'单击编辑文字 · Alt+= 插入公式';
    else if(kind==='card')text='拖动顶部抓手重排 · 双击空白添加随卡文字';
    const label=$('contextHint');
    if(label.textContent!==text){label.textContent=text;label.title=text}
  }
  const reasons={
    undo:'暂无可撤销的更改',redo:'暂无可重做的更改',
    upPage:'已是第一页',prev:'已是第一页',downPage:'已是最后一页',next:'已是最后一页',
    addCard:'当前为固定版式，请在内容页插入便签',removePage:'每份文稿至少保留一页',
    organizeSlide:'当前页已整理，或为后续添加的页面',
    defaultRevealEnabled:'当前版式不支持逐卡显现',follow:'已在使用主题颜色',
    syncQuick:'请选择至少两张结构相同的便签',syncCards:'请选择至少两张结构相同的便签',
    unsyncQuick:'当前便签未加入同步组',unsyncCards:'当前便签未加入同步组',
    historyPage:'请先选中一个历史页面',historyRestore:'请先选择可用的历史版本',
    annoDelete:'请先选中要删除的标注或放大图',register:'命令已注册',
    resetFolder:'已使用默认导出目录',presentBack:'已是第一页且没有可回退的步骤',
    clearMaterialType:'该分类没有可清空的素材',fileMenu:'正在处理文件，请稍候'
  };
  function reason(el){
    if(reasons[el.id])return reasons[el.id];
    const action=el.dataset.action,caption=el.textContent||el.title||'';
    if(el.closest('.density'))return '已设置全稿密度，切换为「按页」后可单独调整';
    if(el.closest('.segments:has(#headerPlacement)'))return '需要并排便签和可见的页标题或副标题';
    if(el.closest('#paperTools')&&project.theme.hideAllAccents)return '全稿已隐藏彩线';
    if(el.closest('#textGroup'))return '请先点击文本框或进入单元格编辑';
    if(el.closest('#overview'))return '请选择页面，并至少保留一页';
    if(el.closest('#search'))return '当前没有匹配的文字';
    if(el.closest('#aiActions'))return '请先选中对象或文字';
    if(el.closest('#rasters'))return '请先在左侧选中要导出的页面';
    if(el.closest('#aiReview'))return '请勾选需要接受的修改';
    if(el.closest('#materialDrawer'))return '请先选择要操作的素材';
    if(picked.some(isLocked))return '请先解锁选中对象';
    if(action==='merge'||/合并单元格/.test(caption))return '需先选中多个连续单元格';
    if(action==='split')return '请先选择合并过的单元格';
    if(action==='delRow'||action==='delCol')return '至少保留一行和一列';
    if(el.dataset.operation?.startsWith('spread'))return '需选择至少三个对象才能分布';
    if(el.closest('#images')||/裁切|去白边|标注|放大图|原始图片/.test(caption))return '请先放入图片';
    if(/同步/.test(caption))return '请选择至少两张结构相同的便签';
    if(/合并|拆分/.test(caption))return '请先解除位置与比例锁定';
    return el.title&&/请|需|已|不支持/.test(el.title)?el.title:'当前选择不适用此操作，请更换对象或检查锁定状态';
  }
  // A disabled HTML button never fires click. Pointer events on the document
  // still expose the target, including nested icons and newly built menus.
  const tip=element(document.body,'div','editOnly');
  tip.id='disabledHint';tip.popover='manual';tip.setAttribute('role','tooltip');
  let target,timer;
  function close(){
    target=null;clearTimeout(timer);
    if(tip.matches(':popover-open'))tip.hidePopover();
  }
  document.addEventListener('pointerover',e=>{
    const el=eventElement(e).closest('button:disabled, input:disabled, [aria-disabled=true]');
    if(target===el)return;
    close();if(!el)return;
    target=el;
    timer=setTimeout(()=>{
      if(!el.isConnected||!el.matches(':hover')||!el.matches(':disabled,[aria-disabled=true]'))return;
      const r=el.getBoundingClientRect();
      tip.textContent=reason(el);
      tip.showPopover();
      tip.style.left=clamp(r.left+r.width/2-tip.offsetWidth/2,6,innerWidth-tip.offsetWidth-6)+'px';
      tip.style.top=(r.bottom+8+tip.offsetHeight<innerHeight?r.bottom+6:r.top-tip.offsetHeight-6)+'px';
    },260);
  },true);
  for(const type of ['blur','pointerdown','keydown','scroll'])window.addEventListener(type,close,true);
  return {sync};
})();