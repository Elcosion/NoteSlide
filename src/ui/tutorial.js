'use strict';
// The non-animated geometry is also the frame used for PDF and PNG.
function lessonGraphic(index){
  const blue='#0879ED',navy='#1D3353',light='#DAEAFF',muted='#BACDE3',white='#FFFFFF';
  const rect=(x,y,w,h,c,r=9)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>';
  const path=(d,c=blue,w=4)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
  const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
  const text=(x,y,t,size=20,c=navy)=>'<text font-family="Arial,sans-serif" font-weight="bold" font-size="'+size+'" x="'+x+'" y="'+y+'" fill="'+c+'">'+t+'</text>';
  const hand=(x,y)=>'<path transform="translate('+x+' '+y+')" d="M0 0 5 31 12 23 20 36 26 32 18 19 29 18Z" stroke="white" stroke-width="2.6" stroke-linejoin="round" fill="'+navy+'"/>';
  const plot=path('M75 138V53 M75 138H280',muted,2)+path('M80 130 115 116 147 119 180 85 211 92 254 56 274 63')+
    [[115,116],[147,119],[180,85],[211,92],[254,56]].map(([x,y])=>dot(x,y,5,blue)).join('');
  const group=(cls,g)=>'<g class="'+cls+'">'+g+'</g>';
  const bar=(x,y,w,c=muted)=>rect(x,y,w,6,c,3);
  const mini=(x,y,w,h,c=white)=>rect(x,y,w,h,c)+bar(x+12,y+12,21,blue)+bar(x+12,y+31,w-26)+bar(x+12,y+44,w*.45);
  const content=[
    mini(28,28,138,134)+group('narrow',mini(177,28,154,61))+
      group('dock',mini(177,100,154,62,light)+path('M178 101H330',blue,3)+hand(268,133)),
    [35,192].map(x=>rect(x,22,135,146,white)+group('split',rect(x+10,32,115,76,light))+
      group('divider',bar(x+46,113,43,blue)+bar(x+12,131,96)+bar(x+12,144,63))).join('')+group('divider',hand(105,115)),
    rect(42,22,276,146,white)+bar(63,42,42,blue)+group('fit',text(62,93,'Aa',40)+bar(134,77,147,navy)+bar(134,91,95))+
      group('extra',bar(64,114,225)+bar(64,128,176)+bar(64,142,131)),
    rect(24,50,80,90,white)+rect(48,43,32,14,blue)+text(42,105,'Ctrl',17)+text(75,105,'V',17,blue)+
      group('divider',hand(78,114))+path('M113 93H138L130 85M138 93L130 101')+
      group('pop',rect(151,24,178,142,white)+rect(163,36,154,53,light)+path('M173 78L212 55L247 71L294 46')+
        rect(163,98,73,56,light)+path('M171 117H228M171 135H228M197 106V146',blue,2)+text(258,135,'f(x)',23)),
    rect(36,22,288,146,white)+plot+group('trim',path('M57 70V36H92M275 36H302V70M57 120V153H92M275 153H302V120',navy,3))+
      group('pop','<rect x="161" y="68" width="65" height="42" rx="11" fill="#007aff15" stroke="'+blue+'" stroke-width="3"/>'+path('M252 134L215 106L218 121M215 106L230 106',blue,3)),
    group('zoom',rect(27,18,306,154,white)+plot)+
      '<path class="ink" d="M239 33C164 37 149 100 218 113S323 54 259 36" fill="none" stroke="#FA4138" stroke-width="4" stroke-linecap="round"/>'+
      group('laser',dot(257,36,13,'#FF453A33')+dot(257,36,6,'#FF3B30'))+text(45,52,'1 / 5',14),
    rect(22,43,120,104,white)+bar(35,60,50,blue)+rect(35,79,43,52,light)+rect(85,79,43,52,light)+
      group('divider',path('M152 93H180L171 84M180 93L171 102'))+
      ['PDF','A4','PNG   2×  3×','.noteslide'].map((t,i)=>group('out'+i,rect(194,13+i*42,145,36,white)+rect(205,22+i*42,7,18,[blue,'#4C64C6','#159B89',navy][i])+text(225,37+i*42,t,16))).join('')
  ][index];
  const frames={
    dock:'transform:translate(-132px,-58px);opacity:.24',narrow:'transform:scaleY(2.15)',
    split:'transform:scaleY(.58)',divider:'transform:translateY(-27px)',
    fit:'transform:scale(1.12) translateY(7px)',extra:'opacity:0;transform:translateY(8px)',
    pop:'transform:scale(.78);opacity:.12',trim:'transform:scale(1.17)',zoom:'transform:scale(.78)',
    laser:'transform:translate(-80px,62px)',ink:'stroke-dashoffset:365'
  };
  let animation='.ink{stroke-dasharray:365}.narrow,.split{transform-origin:50% 0%}.fit{transform-origin:0 50%}';
  for(const [name,start] of Object.entries(frames)){
    if(!content.includes('"'+name+'"'))continue;
    animation+='@keyframes '+name+'{0%,12%,100%{'+start+'}50%,80%{transform:none;opacity:1;stroke-dashoffset:0}}.'+name+'{animation:'+name+' 4.6s ease-in-out infinite}';
  }
  if(index===6)for(let i=0;i<4;i++)animation+='.out'+i+'{animation:export 3.7s '+i*.18+'s infinite}';
  const css='g,path{transform-box:fill-box;transform-origin:center}@keyframes export{0%,100%{opacity:.25;transform:translateX(-12px)}40%,84%{opacity:1;transform:none}}';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="380" viewBox="0 0 360 190">'+
    '<style id="noteslide-motion">'+css+'@media (prefers-reduced-motion:no-preference){'+animation+'}@media print{*{animation:none!important}}</style>'+
    rect(0,0,360,190,'#EEF4FB',16)+content+'</svg>';
  return 'data:image/svg+xml;base64,'+new TextEncoder().encode(svg).toBase64();
}

function tutorialProject(){
  const doc={schemaVersion:4,meta:{title:'快速上手教程',meetingAndDate:''},
    theme:{surface:surfacePreset(),presetId:'custom',palette:['#0879ED','#009A91','#625ACB','#0879ED','#D76428','#485269']},
    footer:{text:'NoteSlide   /   快速上手',showFooterText:true,showPageNumber:true,hideOnCover:true,pageNumberFormat:'number-total'},
    slides:/** @type {any[]} */([]),assets:{}};
  const page=(layout,title,subtitle)=>{
    const s=Bento.createSlide(layout,true,doc);
    doc.slides.push(s);
    for(const n of s.elements)if(n.role==='page-title'||n.role==='page-subtitle')n.doc=rich(n.role==='page-title'?title:subtitle);
    return s;
  };
  const cover=page('cover-minimal','','');
  const field=(s,role)=>s.elements.find(n=>n.role===role);
  field(cover,'cover-eyebrow').doc=rich('APPLE BENTO · 科研演示编辑器');
  field(cover,'cover-title').doc={blocks:[{runs:[{type:'text',text:'Note'},{type:'text',text:'Slide',color:'#0879ED'}]}]};
  field(cover,'cover-authors').doc=rich('贴图、写公式、拉动比例，一键输出 16∶9 矢量 PDF');
  field(cover,'cover-affiliation').doc=rich('滚动鼠标或按 PageDown 开始');
  cover.notes='每页都是可以修改的文稿。按 Ctrl+S 把练习保存到自己的工程中。';
  function cards(s,labels){
    const items=Object.values(s.cards).filter(c=>c.variant!=='banner');
    items.forEach((c,i)=>{
      const [title,caption,index]=labels[i];
      for(const b of c.blocks){
        if(b.kind==='step')b.doc=rich('0'+(i+1));
        if(b.kind==='title')b.doc=rich(title);
        if(b.kind==='body')b.doc=rich(caption);
        if(b.type==='image'&&index!=null){
          const id='tutorial-'+index;
          b.imageAssetId=id;
          doc.assets[id]={id,filename:title+'.svg',mimeType:'image/svg+xml',width:720,height:380,src:lessonGraphic(index)};
        }
      }
    });
    return items;
  }
  function banner(s,title,body){
    const c=field(s,'footer-note');
    c.blocks[0].doc=rich(title);c.blocks[0].defaultFontSizePt=20;
    c.blocks[1].doc=rich(body);
  }
  const grid=page('three-column-cards','像积木一样排布，永远对齐','拖动便签就能重排。试错时按 Ctrl+Z 撤销。');
  cards(grid,[['拖拽停靠','拖住便签顶边，移到另一张卡的边缘分栏，移到中央互换位置。',0],
    ['拉动小药丸','拖动图文之间的短条，三张卡一起调节。按住 Alt 只改一张。',1],
    ['字号自适应','多写几行，同组文字会一起缩小。删掉文字，字号自动回弹。',2]]);
  banner(grid,'试一试','直接单击这里改字，或拉动上方卡片之间的灰色小药丸。');
  grid.notes='双击分隔条恢复自动排版。手动指定字号后，点字号旁的复位按钮恢复自动。';
  const lab=page('three-column-cards','粘贴即建卡，为论文与实验图而生','单击文字、表格或公式即可编辑。选中图片时，粘贴会替换原图。');
  Bento.setHeader(lab,'footer',false);
  const [data,,math]=cards(lab,[['Ctrl+V 智能建卡','',3],['去白边与矢量标注','选中实验图，点「去白边」再点「标注」。拖出高亮框或箭头，重裁后标注仍跟随原图。',4],['极速科研公式','',null]]);
  Bento.unsync(lab,Object.values(lab.cards));
  const table=makeTable(makeBlock('table',240,78),3,2);
  table.compact=true;
  table.rows=[['样本','时间分辨率'],['A','73.6 ps'],['B','81.2 ps']].map(row=>row.map(t=>rich(t)));
  const body=data.blocks.find(n=>n.kind==='body');
  body.doc=rich('点画布空白处，粘贴图片、Excel 表格或 LaTeX 公式。');
  Bento.addBlock(data,table,body);
  Bento.removeBlock(math,math.blocks.find(n=>n.type==='image'));
  const formula=math.blocks.find(n=>n.kind==='body');
  formula.doc={blocks:[
    {runs:[{type:'text',text:'按 Alt+= 插入公式。输入 \\fr 或 \\sig 后按空格展开。'}]},
    {runs:[]},{runs:[{type:'text',text:'行内示例　'},{type:'math',latex:'\\sigma_t=73.6\\,\\text{ps}',displayMode:false}]},
    {runs:[]},{runs:[{type:'text',text:'行间示例'}]},
    {runs:[{type:'math',latex:'\\chi^2=\\sum_i\\frac{(y_i-f_i)^2}{\\sigma_i^2}',displayMode:true}]}
  ]};
  lab.notes='表格是练习数据。用 Tab 移到下一格。单击右侧公式可查看并修改 LaTeX 源文。';
  const stage=page('two-figure-compare','走上讲台，单手掌控全场','按 F5 从头放映，按 Shift+F5 从当前页开始。');
  cards(stage,[['长按画笔与放大','长按并拖动画红线，右键切换激光笔。单击图片放大，滚轮缩放；退出大图后滚轮翻页。',5],
    ['多形态离线导出','右上角导出正文 PDF 或 2× / 3× PNG。文件菜单可导出带备注的 A4 讲义和全稿图片。',6]]);
  banner(stage,'随身携带','按 Ctrl+S 保存 .noteslide 工程，文字、原图、公式和备注一起带走。');
  stage.notes='排练时可以查看下一页和备注。按 E 清除临时笔迹，按 Esc 退出放映。';
  const end=page('thank-you-minimal','','');
  field(end,'thanks-subtitle').doc=rich('按 Ctrl+T 新建空白汇报，或按 ? 查看全部快捷键');
  field(end,'thanks-contact').doc=rich();
  return doc;
}
