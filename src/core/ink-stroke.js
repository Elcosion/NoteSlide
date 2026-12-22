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
  // Compare turns at a fixed distance on each side of the corner. Measuring
  // in a unit box avoids mistaking a long ellipse's tips for right angles.
  function cornerCount(points,left,top,w,h){
    const ring=points.map(p=>[(p[0]-left)/w,(p[1]-top)/h]);
    const n=ring.length;
    function ray(i,step){
      const p=ring[i];
      let q=p,remaining=.22;
      for(let k=1;k<=n;k++){
        const r=ring[(i+step*k+n)%n],d=dist(q,r);
        if(d>remaining){
          const t=remaining/d;
          return [q[0]+(r[0]-q[0])*t-p[0],q[1]+(r[1]-q[1])*t-p[1]];
        }
        remaining-=d;q=r;
      }
      return [0,0];
    }
    let count=0;
    for(const x of [0,1])for(const y of [0,1]){
      const corner=[x,y];
      let i=0;
      for(let j=1;j<n;j++)if(dist(ring[j],corner)<dist(ring[i],corner))i=j;
      if(dist(ring[i],corner)>.23)continue;
      const a=ray(i,-1),b=ray(i,1);
      const cosine=(a[0]*b[0]+a[1]*b[1])/(Math.hypot(...a)*Math.hypot(...b));
      if(cosine>-.6&&cosine<.55)count++;
    }
    return count;
  }
  function framePath(x,y,w,h){
    // Even-odd outline, 3.2 pt wide about the 6 pt corner centerline.
    function loop(delta){
      const r=Math.min(6,w/2,h/2)+delta;
      const l=x-delta,t=y-delta,b=y+h+delta,right=x+w+delta;
      const arc=' a '+r+' '+r+' 0 0 1 ';
      return 'M '+pair([l+r,t])+' H '+(right-r)+arc+pair([r,r])+
        ' V '+(b-r)+arc+pair([-r,r])+' H '+(l+r)+arc+pair([-r,-r])+
        ' V '+(t+r)+arc+pair([r,-r])+' Z';
    }
    return loop(1.6)+loop(-1.6);
  }
  function axisSnap(a,b){
    const horizontal=Math.abs(a[1]-b[1]),vertical=Math.abs(a[0]-b[0]);
    const tolerance=dist(a,b)*Math.sin(Math.PI/30)+1e-6;
    if(horizontal<=tolerance)return [b[0],a[1]];
    if(vertical<=tolerance)return [a[0],b[1]];
    return b;
  }
  function arrowPath(a,tip){
    const b=axisSnap(a,tip),length=dist(a,b),reach=Math.min(18,length*.23);
    const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length;
    const local=(t,k)=>[b[0]-t*dx+k*dy,b[1]-t*dy-k*dx];
    // One solid contour avoids an even-odd hole at the junction.
    return 'M '+[b,local(reach,reach*.48),local(.8*reach,1.5),local(length,1.5),
      local(length,-1.5),local(.8*reach,-1.5),local(reach,-reach*.48)].map(pair).join(' L ')+' Z';
  }
  function detectHoldToSnapShape(points){
    if(points.length<2)return;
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
    if(d<length*.22&&Math.min(w,h)>10){
      const fill=Math.abs(area)/(2*w*h);
      if(fill>=.74&&fill<1.1&&cornerCount(points,left,top,w,h)>=3)
        return {shape:'rect',d:framePath(left,top,w,h)};
      if(fill<.56||fill>.97)return;
      const circle=w/h>=.85&&w/h<=1.18;
      const rx=circle?(w+h)/4:w/2,ry=circle?rx:h/2;
      const loop=(u,v)=>'M '+pair([left+w/2-u,top+h/2])+' a '+u+' '+v+' 0 1 0 '+(2*u)+' 0 a '+u+' '+v+' 0 1 0 '+(-2*u)+' 0 Z';
      return {shape:'ellipse',d:loop(rx+1.6,ry+1.6)+loop(rx-1.6,ry-1.6)};
    }
    const q=points[tip],span=dist(a,q);
    if(span<15)return;
    const dx=(q[0]-a[0])/span,dy=(q[1]-a[1])/span;
    const side=p=>Math.abs((p[0]-a[0])*dy-(p[1]-a[1])*dx);
    if(!points.slice(0,tip).every(p=>side(p)<.12*span))return;
    const tail=points.slice(tip+1);
    if(span>25&&tail.length){
      let farthest=0,wing=0;
      for(const p of tail){
        const len=dist(q,p);
        farthest=Math.max(farthest,len);
        const back=(q[0]-p[0])*dx+(q[1]-p[1])*dy;
        const angle=Math.atan2(side(p),back)*180/Math.PI;
        if(angle>=15-1e-6&&angle<=65+1e-6)wing=Math.max(wing,len);
      }
      if(farthest<=span*.45&&wing>=Math.max(5,.7*farthest))
        return {shape:'arrow',d:arrowPath(a,q)};
    }
    if(d<15||length>d*1.4||!points.every(p=>Math.abs((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))<.12*d*d))return;
    const end=axisSnap(a,b),center=mid(a,end);
    return {shape:'line',d:outline([[a[0],a[1],.9],[...center,1.8],[end[0],end[1],.9]])};
  }
  function render(raw,h,threshold,snap){
    const data=raw.map(([x,y,t])=>[x*960,y*h,t]);
    const correction=snap&&detectHoldToSnapShape(data);
    if(correction)return correction;
    return {shape:'free',d:outline(smooth(data,threshold))};
  }
  return {render,geometry:detectHoldToSnapShape,detectHoldToSnapShape,smooth,outline};
})();
