'use strict';
const libraryNames=['图文竖卡','标题大图卡','纯图便签','双图并排卡','要点列表卡','纯文说明卡','大指标卡','公式推导卡','结论横条','极简空白便签','数据表格卡'];
function makeBlock(kind,w,h,x=0,y=0){
  const node={id:uid(),rect:{x,y,w,h}};
  if(kind==='table')return makeTable(node);
  if(kind==='image')return {...node,type:'image',radiusPt:5};
  const doc=rich(),bold=['title','step','metric','label'].includes(kind);
  if(kind==='list')doc.listType='bullet';
  return {...node,type:'text',kind:kind==='list'?'body':kind,doc,
    label:({step:'步骤',title:'标题',label:'结论',body:'正文',list:'列表',metric:'指标',caption:'图注'})[kind],
    defaultFontSizePt:({step:12,title:18,label:17,metric:43,caption:13})[kind]||15,
    bold,color:bold?ink:bodyInk,align:kind==='caption'?'center':'left',
    verticalAlign:'auto'};
}
const basicPaperNames={text:'纯文本',image:'纯图片',table:'纯表格','title-body':'标题与正文','title-image':'标题与图片','image-caption':'图片与图注'};
function makeBasicPaper(kind){
  const result=makePaper(9,true);
  result.accent.visible=false;
  const kinds=kind==='text'?['body']:kind.split('-');
  result.blocks=kinds.map((k,i)=>{
    const small=k==='title'||k==='caption';
    const h=small?30:kinds.length===1?158:118;
    const y=i===0?16:k==='caption'?144:56;
    return makeBlock(k,248,h,16,y);
  });
  return result;
}
function makePaper(i,minimal=false){
  const [w,h]=[[276,330],[360,280],[350,256],[510,255],[288,212],[264,280],[270,178],[370,210],[640,80],[280,190],[380,220]][i];
  const n={id:uid(),type:'card',rect:{x:0,y:0,w,h},
    style:{fill:'#FFFFFF',borderColor:'#EBEBED',borderWidthPt:.5,radiusPt:i===8?13:17,shadow:true},
    accent:{visible:i!==9,slot:i%6,orientation:i===8?'v':'h',rect:i===8?{x:110,y:15,w:4,h:50}:{x:18,y:23,w:30,h:4}},blocks:/** @type {Array<ReturnType<typeof makeBlock>>} */ ([])};
  const add=(k,x,y,w,h)=>{const b=makeBlock(k,w,h,x,y);n.blocks.push(b);return b};
  if(i===0||i===5){
    if(i===0)add('title',18,24,w-36,28);
    if(i===0)add('image',18,79,w-36,h-163);
    add('body',18,i===0?h-74:79,w-36,i===0?58:h-96);
  }else if(i===8){
    n.role='footer-note';n.cls='conclusion';
    add('label',18,13,86,54);add('body',130,13,w-148,54).verticalAlign='middle';
  }else if(i===9)add('body',18,24,w-36,h-42);
  else{
    if(!minimal||![2,3,10].includes(i))add('title',59,10,w-76,30);
    if(i===1||i===2){
      add('image',16,49,w-32,h-(i===1?100:65));
      if(i===1)add('caption',18,h-44,w-36,30);
    }else if(i===3){
      for(const x of [16,262])add('image',x,50,232,h-66);
    }else if(i===4)add('list',18,55,w-36,h-72);
    else if(i===6){add('metric',18,48,w-36,65);add('body',18,120,w-36,44)}
    else if(i===10)add('table',16,51,w-32,h-66);
    else if(i===7){
      const b=add('body',18,54,w-36,h-70);
      b.doc={blocks:[{runs:[{type:'math',displayMode:true,latex:'E=mc^2'}]},...rich('m 为质量，c 为真空光速。').blocks]};
    }
  }
  return n;
}
function insertNode(n,action='插入便签',source=null){
  if(cropping)finishCrop(true);
  const c=owner||selected;
  if(fixedPage(slide()))return;
  const anchor=c?.type==='card'?c:null;
  if(!Bento.insert(structuredClone(slide()),structuredClone(n),anchor))return message('当前区域空间不足，请调整布局或另建一页。');
  clearEditing();record('',action);Bento.insert(slide(),n,anchor);
  if(source)Placement.copyAnchors(slide(),source,slide(),n);
  paint(current);select(n);
  $('stage').focus({preventScroll:true});
}
function addBlock(kind){
  const c=owner||selected;
  if(c?.type!=='card')return;
  if(kind==='remove')return removePicked(true);
  if(kind==='title'&&c.hiddenParts?.title)return PaperControls.part(c,kind,true);
  const empty=kind==='title'&&c.blocks.find(Bento.collapsedHeader);
  if(empty){Bento.openTitle(empty,true);paint(current);select(empty);enterText(empty,true);return}
  if(kind==='copy')return insertNode(Bento.copy(c),'复制便签',c);
  record('',kind==='toggle'?'调整便签布局':'添加内容块');
  if(kind==='toggle'){Bento.toggle(c);paint(current);select(c);return}
  const image=kind==='image',b=makeBlock(kind,c.rect.w-32,image?110:48,16,40);
  if(kind==='title')Bento.openTitle(b,true);
  const anchor=image?c.blocks.findLast(n=>n.type==='image'):null;
  Bento.addBlock(c,b,anchor||null,anchor?'row':'col');
  paint(current);select(b);
  if(image)message('点击图框上传，或按 Ctrl+V 粘贴图片。');
  else if(kind==='table')focusTable(b);
  else enterText(b,true);
}
function paperIcon(kind){
  const n=makeBasicPaper(kind),r=n.rect;
  const scale=Math.min(160/r.w,96/r.h),parts=[];
  const rect=(x,y,w,h,fill,rx=2)=>parts.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'" rx="'+rx+'"/>');
  rect(0,0,r.w,r.h,'white',15);
  if(n.accent.visible)rect(...coords(n.accent.rect),presets[0].palette[n.accent.slot]);
  for(const b of n.blocks){
    const {x,y,w,h}=b.rect;
    if(b.type==='image'){
      rect(x,y,w,h,'#e2eaf5',6);
      const a=x+w/2,d=y+h/2;
      parts.push('<path fill="#adbfda" d="M'+(a-22)+' '+(d+12)+'l16 -20 8 9 8 -11 17 22Z"/>');
    }else if(b.type==='table'){
      rect(x,y,w,28,'#d8e2f1');
      for(let j=0;j<4;j++){
        rect(x,y+30+j*32,w,2,'#cad4df');
        for(let col=0;col<3;col++)rect(x+9+col*w/3,y+10+j*32,w/5,7,j?'#adbdcd':'#52698c');
      }
    }else if(b.doc.blocks[0]?.runs[0]?.type==='math'){
      parts.push('<text x="'+(x+w/2)+'" y="'+(y+50)+'" text-anchor="middle" font-family="Georgia" font-size="34" fill="#39495d">∑ xᵢ²</text>');
    }else if(b.kind==='body'){
      for(let j=0;j<Math.floor(h/17);j++){
        if(b.doc.listType)rect(x,y+4+j*17,6,6,'#52698c',3);
        rect(x+12,y+4+j*17,w*(j%2?.68:.89),6,'#b6c1d1');
      }
    }else rect(x,y+h*.35,w*(b.kind==='step'?.34:.64),b.kind==='metric'?30:9,b.bold?'#40516a':'#b0bfd3');
  }
  return '<svg viewBox="0 0 186 122"><g transform="translate('+((186-r.w*scale)/2)+' '+((122-r.h*scale)/2)+') scale('+scale+')">'+parts.join('')+'</g></svg>';
}
function bindPresets(){
  $('addCard').onclick=()=>{
    if(!$('cards').childElementCount)for(const [kind,name] of Object.entries(basicPaperNames)){
      const b=button($('cards'),'',name,'',()=>{
        $('library').close();
        const c=makeBasicPaper(kind),first=c.blocks.find(b=>b.kind==='title'||b.kind==='caption');
        if(first?.kind==='title')Bento.openTitle(first,true);
        if(first?.kind==='caption')Bento.openCaption(first,true);
        insertNode(c);
        if(selected===c){
          if(first)enterText(first);
          else if(kind==='text')enterText(c.blocks[0]);
          else if(kind==='table')focusTable(c.blocks[0]);
        }
      });
      b.innerHTML=paperIcon(kind);element(b,'span','',name);b.dataset.preset=kind;
    }
    $('library').showModal();
  };
  for(const [k,label] of Object.entries({title:'标题',body:'文本',image:'图片',table:'表格',toggle:'切换结论条',copy:'复制',remove:'删除便签'})){
    const b=button($('quick'),'',label,label,()=>addBlock(k));
    b.dataset.add=k;
    if(['title','body','image','table'].includes(k))iconText(b,'plus',label);
  }
}
