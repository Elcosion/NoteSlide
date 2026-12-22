'use strict';
// Coordinates are logical points, with the same timestamps on both displays.
const InkStroke=(()=>{
  const dist=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1]);
  const mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
  const pair=p=>Math.round(p[0]*100)/100+' '+Math.round(p[1]*100)/100;
  function smooth(raw,threshold){
    let last=raw[0],r=1.3;
    const points=[[last[0],last[1],.9]];
    for(let i=1;i<raw.length;i++){
      const p=raw[i],d=dist(last,p);
      if(d<threshold||d<.001)continue;
      const prev=points[points.length-1],speed=d/Math.max(1,p[2]-last[2]);
      const mix=.45+.42*Math.min(1,d/11);
      r+=.38*(.9+1.2/(1+speed*1.7)-r);
      points.push([prev[0]+mix*(p[0]-prev[0]),prev[1]+mix*(p[1]-prev[1]),r]);
      last=p;
    }
    if(points.length>1)points[points.length-1]=[last[0],last[1],.9];
    return points;
  }
  function outline(points){
    if(points.length===1){
      const [x,y]=points[0];
      return 'M '+pair([x-1,y])+' a 1 1 0 1 0 2 0 a 1 1 0 1 0 -2 0 Z';
    }
    const edge=[],opposite=[];
    for(let i=0;i<points.length;i++){
      const prev=points[Math.max(i-1,0)],next=points[Math.min(i+1,points.length-1)];
      const [x,y,r]=points[i],a=Math.atan2(next[1]-prev[1],next[0]-prev[0]);
      const dx=Math.sin(a)*r,dy=Math.cos(a)*r;
      edge.push([x-dx,y+dy]);opposite.push([x+dx,y-dy]);
    }
    function curve(side){
      let d='';
      for(let j=1;j<side.length-1;j++)d+=' Q '+pair(side[j])+' '+pair(mid(side[j],side[j+1]));
      return d+' L '+pair(side.at(-1));
    }
    const cap=p=>' A .9 .9 0 0 0 '+pair(p);
    opposite.reverse();
    return 'M '+pair(edge[0])+curve(edge)+cap(opposite[0])+curve(opposite)+cap(edge[0])+' Z';
  }
  function geometry(points){
    const a=points[0],b=points.at(-1),d=dist(a,b);
    let left=a[0],right=left,top=a[1],bottom=top,area=0,length=0,tip=0;
    for(let i=1;i<points.length;i++){
      const p=points[i-1],q=points[i];
      left=Math.min(left,q[0]);right=Math.max(right,q[0]);
      top=Math.min(top,q[1]);bottom=Math.max(bottom,q[1]);
      area+=(p[0]-a[0])*(q[1]-a[1])-(q[0]-a[0])*(p[1]-a[1]);
      length+=dist(p,q);
      if(dist(a,q)>dist(a,points[tip]))tip=i;
    }
    const w=right-left,h=bottom-top;
    if(d<length*.22&&Math.min(w,h)>10&&Math.abs(area)>w*h*.86){
      const rx=w/2,ry=h/2;
      const loop=(u,v)=>'M '+pair([left+rx-u,top+ry])+' a '+u+' '+v+' 0 1 0 '+(2*u)+' 0 a '+u+' '+v+' 0 1 0 '+(-2*u)+' 0 Z';
      return {shape:'ellipse',d:loop(rx+1.6,ry+1.6)+loop(rx-1.6,ry-1.6)};
    }
    const q=points[tip],span=dist(a,q);
    if(span<15)return;
    const dx=(q[0]-a[0])/span,dy=(q[1]-a[1])/span;
    const side=p=>Math.abs((p[0]-a[0])*dy-(p[1]-a[1])*dx);
    const tail=points.slice(tip+1);
    const hook=tail.length&&tail.some(p=>dist(q,p)>5&&dist(q,p)<span*.45&&side(p)>3&&side(p)<dist(q,p)*.93);
    if(!points.slice(0,tip).every(p=>side(p)<.12*span))return;
    if(hook&&span>25){
      const reach=Math.min(18,span*.23);
      const wing=k=>[q[0]-reach*dx+k*dy*reach*.52,q[1]-reach*dy-k*dx*reach*.52,1.6];
      return {shape:'arrow',d:outline([[...a.slice(0,2),.9],[...q.slice(0,2),.9]])+outline([wing(1),[q[0],q[1],1.9],wing(-1)])};
    }
    if(d<15||length>d*1.4||!points.every(p=>Math.abs((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))<.12*d*d))return;
    const center=mid(a,b);
    return {shape:'line',d:outline([[a[0],a[1],.9],[...center,1.8],[b[0],b[1],.9]])};
  }
  function render(raw,h,threshold,snap){
    const data=raw.map(([x,y,t])=>[x*960,y*h,t]);
    const correction=snap&&geometry(data);
    if(correction)return correction;
    return {shape:'free',d:outline(smooth(data,threshold))};
  }
  return {render,geometry,smooth,outline};
})();
