'use strict';
// This overlay is local to the controlling window. Only a confirmed page
// navigation enters the shared presentation state.
const QA=(()=>{
  let popup,keyboard,observer;
  function close(){observer?.disconnect();observer=null;popup?.remove();popup=null;keyboard=null}
  const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
  function search(root,show,jump,grid=false){
    if(popup)return;
    const items=VariantOrder.indices(project).map(i=>{
      const s=project.slides[i];
      const title=slideTitle(s),backup=show.backup.indexOf(i);
      const badge=backup<0?String(show.body.indexOf(i)+1).padStart(2,'0'):'B'+(backup+1);
      const texts=[title,plain(s.citation)];
      for(const n of allCards(s)){
        if(n.doc)texts.push(plain(n.doc));
        if(n.rows)for(const row of n.rows)texts.push(...row.map(plain));
      }
      return {title,i,badge,all:texts.filter(Boolean).join(' · ')};
    });
    popup=element(root,'div','qaBackdrop');
    const panel=element(popup,'section','qaPanel');
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label',grid?'页面总览':'答疑搜索');
    panel.classList.toggle('qaOverview',grid);
    popup.onpointerdown=e=>{if(e.target===popup)close()};
    const bar=element(panel,'div','qaTop');
    const input=element(bar,'input');input.type='search';input.id='qaSearch';
    input.placeholder=grid?'页面总览 · 搜索或选择页面':'搜索标题、正文、表格或备用页编号';
    button(bar,'','关闭答疑搜索','Esc',close);
    const list=element(panel,'div','qaResults');
    const footer=element(panel,'div','qaFooter');
    let focused=0,hits;
    function choose(i){close();jump(i)}
    function highlight(){
      for(const [i,el] of Array.from(list.children).entries())el.setAttribute('aria-selected',String(i===focused));
      list.children[focused]?.scrollIntoView({block:'nearest'});
    }
    function render(){
      const q=normalize(input.value);
      function score(item){
        if(!q)return 1;
        if(normalize(item.badge)===q)return 5;
        if(normalize(item.title).includes(q))return 4;
        const text=normalize(item.all);
        if(text.includes(q))return 3;
        let k=0;
        for(const ch of text)if(ch===q[k]&&++k===q.length)return 1;
        return 0;
      }
      hits=items.map(item=>({...item,score:score(item)})).filter(n=>n.score).sort((a,b)=>b.score-a.score);
      list.replaceChildren();focused=grid&&!q?Math.max(0,hits.findIndex(item=>item.i===show.index)):0;
      for(const {title,badge,all,i} of hits){
        const row=button(list,'',title,'',()=>choose(i));
        element(row,'b','qaNumber',badge);
        const mini=element(row,'div','qaThumb');
        // Bound the number of full sheet clones for very large decks.
        observer.observe(mini);mini.dataset.index=i;
        const detail=element(row,'div');
        element(detail,'strong','',title||'未命名页面');
        const text=all.slice(title.length).replace(/^\s*·\s*/,'');
        const pos=Math.max(0,text.toLowerCase().indexOf(input.value.toLowerCase())-18);
        element(detail,'small','',(pos?'…':'')+text.slice(pos,pos+100));
      }
      if(!hits.length)element(list,'p','','没有匹配的幻灯片');
      footer.textContent=hits.length+' 页　 '+(grid?'方向键':'↑ ↓')+' 选择　 Enter 跳转　 Backspace 返回讲解进度';
      highlight();
    }
    observer=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries)if(isIntersecting&&target.isConnected&&!target.firstChild){
        target.append(cleanSheet(Number(target.getAttribute('data-index'))));
        observer.unobserve(target);
      }
    },{root:list,rootMargin:'200px'});
    input.oninput=()=>{observer.disconnect();render()};
    keyboard=e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){close();e.preventDefault();return}
      if(!hits.length)return;
      if(e.key==='Enter'){e.preventDefault();choose(hits[focused].i)}
      if(e.key==='ArrowUp'||e.key==='ArrowDown'||(grid&&!input.value&&['ArrowLeft','ArrowRight'].includes(e.key))){
        const columns=grid?getComputedStyle(list).gridTemplateColumns.split(' ').length:1;
        const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
        e.preventDefault();focused=clamp(focused+delta,0,hits.length-1);highlight();
      }
    };
    render();input.focus();
  }
  function spot(root,show,box){
    const mask=$('spotMask');
    mask.hidden=show.tool!=='spot'||!!show.blank;
    if(mask.hidden)return;
    const base=root.getBoundingClientRect(),[x,y]=show.point;
    Object.assign(mask.style,{left:box.left-base.left+'px',top:box.top-base.top+'px',width:box.width+'px',height:box.height+'px',
      background:'radial-gradient(circle at '+x*100+'% '+y*100+'%,transparent '+show.radius+'px,rgba(0,0,0,.58) '+(show.radius+16)+'px)'});
  }
  async function preflight(){
    const modal=element(document.body,'dialog','showCheck editOnly');modal.id='showCheck';
    modal.onclose=()=>modal.remove();
    element(modal,'h2','','放映前检查');
    const list=element(modal,'div','checkList','正在核对图片与排版…');
    const actions=element(modal,'div','dialogActions');
    button(actions,'','返回编辑','返回编辑',()=>modal.close());
    const start=button(actions,'goLive','从头开始放映','立即放映',()=>{modal.close();startShow('first')});
    start.className='primary';start.disabled=true;
    modal.showModal();
    try{
      completeDeck();await host.hydrate();
      const scope=VariantOrder.indices(project).map(i=>pages[i]);
      const images=scope.flatMap(p=>Array.from(p.querySelectorAll('img')));
      const failures=(await Promise.all(images.map(img=>img.decode().then(()=>false,()=>true)))).filter(Boolean).length;
      await document.fonts.ready;AutoFit.flush();await document.fonts.ready;
      const overflow=scope.filter(p=>{check(p);return p.querySelector('.overflow,.outside')}).length;
      const missing=VariantOrder.slides(project).flatMap(allCards).filter(n=>n.imageAssetId&&!project.assets[n.imageAssetId]).length+
        (project.logo?.assetId&&!project.assets[project.logo.assetId]?1:0)+failures;
      const extras=VariantOrder.slides(project).filter(s=>s.isBackup).length;
      const external=host.desktop?await host.screen('available'):Reflect.get(screen,'isExtended');
      const dirty=document.title.startsWith('*');
      const fontError=[...document.fonts].some(f=>f.status==='error');
      list.replaceChildren();
      const row=(key,value,caution=false)=>{
        const el=element(list,'div',caution?'attention':'');element(el,'span','',key);element(el,'b','',value);
      };
      const pixels=v=>Math.round(v*devicePixelRatio);
      row('当前屏幕',pixels(screen.width)+' × '+pixels(screen.height));
      row('外接屏幕',external==null?'浏览器未提供信息':external?'已连接':'未连接');
      row('图片',missing?'异常 '+missing+' 处':'已就绪',!!missing);
      row('字体',fontError?'部分加载失败':'已就绪',fontError);
      row('排版超界',overflow?overflow+' 页':'未发现',!!overflow);
      row('文稿状态',dirty?'有未保存修改':'已保存',dirty);
      row('备用页',extras+' 页');
      start.disabled=false;
    }catch{list.textContent='未能完成检查，请返回编辑并核对素材。'}
  }
  return {search,preflight,spot,close,get keyboard(){return keyboard},active:()=>!!popup};
})();
