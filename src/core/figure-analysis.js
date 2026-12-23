'use strict';
const FigureAnalysis=(()=>{
  const order=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  function describe(asset){
    const label=asset.filename.replace(/^.*[\\/]/,'').replace(/\.[^.]+$/,'')
      .replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_\s]+|(?<=[a-z\d])-(?=[a-z])/gi,' ').trim()||'实验图';
    const pair=label.match(/^(?:(before|after)\s+(.+)|(.+?)\s+(before|after)|(\D*?)(\d+))$/i);
    const word=(pair?.[1]||pair?.[4]||'').toLowerCase();
    const stem=(pair?.[2]||pair?.[3]||pair?.[5]||'').trim();
    const rank=word?Number(word==='after'):Number(pair?.[6]);
    return {asset,label,stem,rank,paired:!!word};
  }
  function groups(assets){
    const entries=assets.map(describe).sort((a,b)=>order.compare(a.stem||a.label,b.stem||b.label)||
      Number(b.paired)-Number(a.paired)||a.rank-b.rank||order.compare(a.label,b.label));
    const paired=entries.every((e,i)=>{
      const mate=entries[i%2?i-1:i+1];
      return !!mate&&!!e.stem&&!order.compare(e.stem,mate.stem)&&e.paired===mate.paired&&
        (e.paired?e.rank!==mate.rank:Math.abs(e.rank-mate.rank)===1);
    });
    const n=assets.length;
    const wide=assets.filter(a=>a.width/a.height>=2.65).length>n/2;
    const size=paired?2:wide?1:n>=6&&Math.ceil(n/6)<=Math.ceil(n/4)&&n%4!==0?6:4;
    return {entries,size};
  }
  function pageTitle(batch){
    const first=batch[0];
    if(batch.length===1)return first.label;
    if(first.paired&&first.stem&&batch.every(e=>!order.compare(e.stem,first.stem)))return first.stem;
    return first.label+' — '+batch.at(-1).label;
  }
  // The contained image occupies only part of the frame. Zoom does not
  // resample the source, so each 2× zoom halves the effective print density.
  function dpi(crop,frame,zoom=1){
    if(!(frame.w>0&&frame.h>0&&zoom>0))return null;
    const density=72*Math.max(crop.width/frame.w,crop.height/frame.h)/zoom;
    const value=Math.round(density);
    return {value,density,grade:value>=300?'优秀':value>=150?'建议检查':'偏低'};
  }
  function valid(c){
    if(!Array.isArray(c?.points)||c.points.length!==2||typeof c.logX!=='boolean'||typeof c.logY!=='boolean')return false;
    for(const p of c.points){
      if(!p||![p.x,p.y,p.valueX,p.valueY].every(Number.isFinite)||p.x<0||p.x>1||p.y<0||p.y>1||
        (c.logX&&p.valueX<=0)||(c.logY&&p.valueY<=0))return false;
    }
    const [a,b]=c.points;
    return Math.abs(b.x-a.x)>1e-6&&Math.abs(b.y-a.y)>1e-6&&a.valueX!==b.valueX&&a.valueY!==b.valueY;
  }
  // Use original-image coordinates throughout. Reversed axes are permitted.
  function estimate(c,x,y){
    if(!valid(c)||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return null;
    const [a,b]=c.points;
    const lerp=(u,v,t,log)=>log?Math.exp(Math.log(u)+(Math.log(v)-Math.log(u))*t):u+(v-u)*t;
    const X=lerp(a.valueX,b.valueX,(x-a.x)/(b.x-a.x),c.logX);
    const Y=lerp(a.valueY,b.valueY,(y-a.y)/(b.y-a.y),c.logY);
    return Number.isFinite(X)&&Number.isFinite(Y)&&(!c.logX||X>0)&&(!c.logY||Y>0)?{x:X,y:Y}:null;
  }
  return {groups,pageTitle,dpi,valid,estimate};
})();
