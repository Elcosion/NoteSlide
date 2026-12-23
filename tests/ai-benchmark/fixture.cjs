'use strict';
// Synthetic Gaussian pulses, with deliberately different plotting margins.
function pulse(i) {
  const x=60+i*8,y=24+i*4,w=486-i*16,h=208-i*8;
  function curve(offset,amplitude) {
    const points=Array.from({length:161},(_,j)=>{
      const a=j/160, b=0.055+amplitude*Math.exp(-((a-offset)**2)/0.021);
      return (x+a*w).toFixed(1)+','+(y+(1-b)*h).toFixed(1);
    });
    return 'M'+points.join(' L');
  }
  const grid=[1,2,3,4].map(j=>'<path d="M'+x+' '+(y+h*j/5)+'h'+w+'"/>').join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="580" height="280" viewBox="0 0 580 280">'+
    '<rect width="100%" height="100%" fill="#fff"/><g stroke="#e0e7ed">'+grid+'</g>'+
    '<g fill="none"><path d="M'+x+' '+y+'v'+h+'h'+w+'" stroke="#46566c" stroke-width="2"/>'+
    '<path d="'+curve(.4,.83)+'" stroke="#a1b1c9" stroke-width="3" stroke-dasharray="5 5"/>'+
    '<path d="'+curve(.57-i*.04,.65+.055*i)+'" stroke="#006dd2" stroke-width="4"/></g>'+
    '<g font-size="15" font-family="sans-serif" fill="#35465a"><text x="'+x+'" y="'+(y+h+23)+'">0</text>'+
    '<text x="'+(x+w-50)+'" y="'+(y+h+23)+'">60 ps</text><text x="'+(x-29)+'" y="'+(y+12)+'">1.0</text></g></svg>';
  return {svg,plotBox:{x:x/580,y:y/280,w:w/580,h:h/280}};
}
const marker='PRIVATE-BENCH-SYNTH';
function deck(){
  const table=[['通道','校正前','校正后'],['A','24 ps','19 ps'],['B','22 ps','18 ps']];
  const page=(id,title,cards)=>({id,title,layout:'two-figure-compare',cards});
  return {meta:{title:'脉冲的时间偏移',meetingAndDate:'SIGNAL LAB  /  纯合成数据'},slides:[
    {layout:'cover-minimal',id:'opening',eyebrow:'SIGNAL LAB    /    SIMULATION',title:'脉冲的时间偏移',
      authors:'合成波形对照实验',affiliation:'示例数据，仅供软件测试',notes:marker+'-NOTE'},
    page('compare','相同的参考脉冲，不同的延迟',[
      {id:'raw',title:'原始信号',...pulse(0),caption:'蓝色波形峰值略晚于参考峰。',imageCrop:{left:.02,top:.02,right:.02,bottom:.02},
        annotations:[{type:'rect',x:.48,y:.19,w:.19,h:.49,color:'#de773a'}]},
      {id:'corrected',title:'时间校正',...pulse(3),caption:'虚线表示参考波形，实线表示当前通道。'}]),
    {layout:'four-grid',id:'plots',title:'四个通道的残余时间偏移',
      cards:Array.from({length:4},(_,i)=>({title:'通道 '+String.fromCharCode(65+i),...pulse(i)}))},
    page('precision','通道精度对照',[{id:'first-table',title:'峰值处的时间分辨率',table},
      {id:'precision-text',title:'读数',body:'校正后，通道 A 的宽度为 19 ps。'}]),
    page('repeat','重复采样验证',[{title:'重复采样结果',table},
      {title:'判断依据',body:'测量宽度的定义为 $\\sigma_t=\\sqrt{\\mathrm{Var}(t)}$。'}]),
    {layout:'single-figure-conclusion',id:'detail',title:'峰值偏移逐渐缩小',cards:[{...pulse(2)}]},
    page('algorithm','怎样估计偏移量',[{title:'参考峰',body:'选用灰色虚线峰值作为原点。'},
      {title:'实测峰',body:'计算蓝色实线的峰位，记录时间差。'}]),
    page('controls','下一轮控制变量',[{title:'采样窗口',body:'固定时间窗口，只调整延迟。'},
      {title:'通道',body:'保持波形幅度一致。'}]),
    {layout:'thank-you-minimal',id:'thanks',title:'谢谢大家！',subtitle:'欢迎提问'},
    {layout:'section-divider',id:'backup',isBackup:true,title:marker+'-BACKUP',lead:'讨论材料'}
  ]};
}
module.exports={pulse,marker,deck};
