'use strict';
// Reproducible neutral benchmark: six image-bearing slides, two tables,
// metrics, formula, cover and closing. No project-specific source artwork.
const {execFileSync}=require('node:child_process');
const path=require('node:path');

function plot(phase){
  const samples=Array.from({length:96},(_,i)=>{
    const x=40+7*i, y=182-64*Math.sin(i/12+phase)-19*Math.cos(i/3);
    return x+','+y.toFixed(2);
  });
  return '<svg width="720" height="360" viewBox="0 0 720 360" xmlns="http://www.w3.org/2000/svg">'+
    '<path d="M40 24V324H705" fill="none" stroke="#999"/>'+
    '<polyline points="'+samples.join(' ')+'" fill="none" stroke="#3181ef" stroke-width="3"/>'+
    samples.map(p=>'<circle cx="'+p.replace(',','" cy="')+'" r="2" fill="#105bb6"/>').join('')+'</svg>';
}
function images(layout,count,phase){
  return {layout,title:'样区 '+phase+' 的日变化',subtitle:'每 15 分钟记录一次，共 96 个记录点。',cards:Array.from({length:count},(_,i)=>({
    title:'站点 '+(i+1),svg:plot(phase+i*.2),body:'采样间隔与记录范围相同。'
  }))};
}
function table(n){
  return {layout:'single-figure-conclusion',title:'站点 '+n+' 的逐周统计',cards:[{
    title:'模拟观测',table:[['周次','记录数','均值','标准差'],['1','672','20.4','1.1'],['2','672','21.6','1.3'],['3','672','24.7','2.1']]
  }]};
}
function generate(file,exe){
  const input={meta:{title:'城市微气候 · 合成样本',meetingAndDate:'BENCHMARK   /   DEMO'},slides:[
    {layout:'cover-minimal',eyebrow:'DAILY CYCLE',title:'城市微气候观测',authors:'街道与绿地',affiliation:'全部数据均为模拟'},
    images('two-figure-compare',2,1),images('three-column-cards',3,2),table(1),
    {layout:'four-metrics',title:'样本概览',cards:['6','96','24 h','15 min'].map((metric,i)=>({
      metric,title:['样区','每日样本','记录时长','采样间隔'][i],body:'仅计入完整记录。'
    }))},
    images('three-column-cards',3,3),images('four-grid',4,4),images('six-grid',6,5),table(2),
    {layout:'summary-split',title:'分析方法',cards:[{title:'对照',body:'逐时计算两地的温差。'},
      {title:'公式',body:'$T_d = T_{sun} - T_{shade}$'}]},
    images('two-figure-compare',2,6),{layout:'thank-you-minimal',title:'谢谢大家！',subtitle:'欢迎交流'}
  ]};
  const result=JSON.parse(execFileSync(process.execPath,['bin/noteslide-cli.mjs','build','-','-o',file],
    {input:JSON.stringify(input),env:{...process.env,NOTESLIDE_EXE:path.resolve(exe,'NoteSlide.exe')},windowsHide:true}));
  if(!result.ok||result.slideCount!==12||result.diagnostics.length)throw Error(JSON.stringify(result));
}
module.exports=generate;
