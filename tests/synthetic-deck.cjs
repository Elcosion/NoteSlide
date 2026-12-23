'use strict';
// Standalone fixtures for historical structures. Never open a user's example file.
const vm=require('node:vm');
module.exports=function synthetic(context,version=2,count=9){
  const {defaults,expandSlide,Bento}=vm.runInContext('({defaults,expandSlide,Bento})',context);
  const formats=['cover-minimal','single-figure-conclusion','two-figure-compare','four-grid','side-figure-notes',
    'three-column-cards','four-metrics','wide-figure-two-notes','summary-split','six-grid'];
  const text=value=>version===1?[{text:value}]:{blocks:[{runs:[{type:'text',text:value}]}]};
  const doc={schemaVersion:version,meta:{meetingAndDate:'信号分析练习'},theme:{},slides:[]};
  for(let i=0;i<count;i++){
    const id='page-'+i,layout=version===1?formats[[0,5,2][i]]:formats[i%formats.length];
    const slots=defaults[layout];
    const s={id,layout,header:{title:text('采样 '+i),subtitle:text('模拟波形'),showSubtitle:i%2===1},
      layoutConfig:{visibleCount:slots.length},notes:'合成测试 '+i,
      cards:slots.map((slot,j)=>({id:id+'-'+j,slot,title:text('信号 '+j),body:text('样本 '+(j+1)),
        stepLabel:text('0'+(j+1)),metric:text(String(10+j)),imageAssetId:'signal-'+j}))};
    if(i%2&&s.cards.length)s.cards[0].imageCrop={x:.05,y:.05,w:.9,h:.9};
    if(layout==='cover-minimal')s.coverFields={eyebrow:text('实验课'),title:s.header.title,authors:text('演示团队'),affiliation:text('实验室')};
    if(['single-figure-conclusion','side-figure-notes','three-column-cards','two-figure-compare'].includes(layout)){
      s.footerNote={id:id+'-note',slot:3,visible:layout!=='side-figure-notes',metric:text('小结'),body:text('稳定')};
    }
    if(['three-column-cards','two-figure-compare'].includes(layout))s.layoutConfig.columnWeights=slots.map(()=>1);
    if(version<3){doc.slides.push(s);continue}
    const expanded=expandSlide(s);
    if(version===3){
      if(i>=10)expanded.elements.push({id:id+'-free',type:'text',rect:{x:55,y:247,w:270,h:60},doc:text('标注'),defaultFontSizePt:16});
      doc.slides.push(expanded);
    }else{
      const page=i<10?Bento.upgrade(expanded,true):Bento.createSlide(Object.keys(defaults)[i%13],false,doc);
      if(i>16)page.isBackup=true;
      doc.slides.push(Bento.compact(page));
    }
  }
  return structuredClone(doc);
};
