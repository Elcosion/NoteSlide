'use strict';
// Pixel edges describe the *inside* data rectangle in normalized original
// image coordinates. Detect only orthogonal frames; omit ambiguous scans.
const PlotBox=(()=>{
  const valid=b=>!!b&&[b.x,b.y,b.w,b.h].every(Number.isFinite)&&b.x>=0&&b.y>=0&&
    b.w>0&&b.h>0&&b.x+b.w<=1.000001&&b.y+b.h<=1.000001;
  function detect({data,width:w,height:h}){
    if(w<20||h<20||data.length!==4*w*h)return null;
    const grey=new Uint8Array(w*h);
    for(let k=0,i=0;k<grey.length;k++,i+=4){
      const value=(data[i]*54+data[i+1]*183+data[i+2]*19)/256;
      grey[k]=255-(255-value)*data[i+3]/255;
    }
    function strokes(lines,size,dy,dx){
      const hits=[];
      for(let y=1;y<lines-1;y++){
        let start=-1,last=0,count=0;
        for(let x=0;x<=size;x++){
          const i=dy*y+x*dx;
          const contrast=x<size?Math.max(Math.abs(grey[i]-grey[i-dy]),Math.abs(grey[i]-grey[i+dy])):0;
          if(contrast>=31){
            if(start<0)start=x;
            last=x;count++;
          }else if(start>=0&&(x-last>=3||x===size)){
            const length=last-start+1;
            if(length>=size*.24&&count/length>.80)hits.push({start,end:last+1,y,length});
            start=-1;count=0;
          }
        }
      }
      return hits.sort((a,b)=>b.length-a.length).slice(0,64);
    }
    const rows=strokes(h,w,w,1),cols=strokes(w,h,1,w);
    let best=0,box=null;
    for(const a of rows)for(const b of cols){
      // Intersect the two longest mutually supporting axes. A colorbar or
      // legend cannot widen the plot unless the horizontal axes reach it.
      const xGap=Math.abs(a.start-b.y)/w,yGap=Math.abs(b.end-a.y)/h;
      if(xGap>.08||yGap>.08)continue;
      const candidate={x:(b.y+.5)/w,y:b.start/h,w:(a.end-b.y-.5)/w,h:(a.y+.5-b.start)/h};
      const score=candidate.w*candidate.h-1.6*(xGap+yGap);
      if(valid(candidate)&&score>best){best=score;box=candidate}
    }
    return box;
  }
  // Group by the original *slot*, not its offset image. Every group has a
  // shared target interval constrained by all members' available margins.
  function align(items){
    if(items.length<2||items.some(n=>!valid(n.box)))return null;
    const cells=items.map(({rect,box,width,height},i)=>{
      const fit=Math.min(rect.w/width,rect.h/height);
      const w=width*fit,h=height*fit;
      return {i,rect,w,h,left:w*box.x,bottom:h*(1-box.y-box.h),pw:w*box.w,ph:h*box.h};
    });
    function group(axis,span){
      const bands=[];
      for(const c of [...cells].sort((a,b)=>a.rect[axis]-b.rect[axis])){
        const lo=c.rect[axis],hi=lo+c.rect[span];
        const band=bands.find(b=>Math.min(b.end,hi)-Math.max(b.start,lo)>.5*Math.min(b.end-b.start,hi-lo));
        if(!band)bands.push({start:lo,end:hi,members:[c]});
        else{
          band.start=Math.max(band.start,lo);band.end=Math.min(band.end,hi);
          band.members.push(c);
        }
      }
      return bands.map(b=>b.members);
    }
    const rows=group('y','h'),cols=group('x','w');
    if([...rows,...cols].every(b=>b.length===1))return null;
    // Solve zoom ratios in the row/column constraint graph. When source
    // aspect ratios conflict, keep the left and bottom baselines exact and
    // preserve image proportions; never stretch experimental measurements.
    const factors=Array(cells.length).fill(0),result=Array(cells.length);
    let exact=true;
    for(const seed of cells){
      if(factors[seed.i])continue;
      const connected=[seed];factors[seed.i]=1;
      for(const a of connected){
        for(const {bands,span} of [{bands:rows,span:'ph'},{bands:cols,span:'pw'}]){
          for(const b of bands.find(band=>band.includes(a))||[]){
            const v=factors[a.i]*a[span]/b[span];
            if(!factors[b.i]){factors[b.i]=v;connected.push(b)}
            else if(Math.abs(v-factors[b.i])>.002*v)exact=false;
          }
        }
      }
      const z=c=>factors[c.i];
      function feasible(scale,commit=false){
        for(const c of connected)if(commit)result[c.i]={zoom:z(c)*scale,offsetX:0,offsetY:0};
        for(const vertical of [true,false]){
          for(const band of vertical?rows:cols){
            if(!connected.includes(band[0]))continue;
            let lo=-Infinity,hi=Infinity;
            for(const c of band){
              const r=c.rect,k=z(c)*scale;
              lo=Math.max(lo,vertical?r.y+(c.h-c.bottom)*k:r.x+c.left*k);
              hi=Math.min(hi,vertical?r.y+r.h-c.bottom*k:r.x+r.w-(c.w-c.left)*k);
            }
            if(hi<lo)return false;
            if(commit)for(const c of band){
              const r=c.rect,k=z(c)*scale,mid=(hi+lo)/2;
              if(vertical)result[c.i].offsetY=100*(mid-(r.y+r.h/2)-(c.h/2-c.bottom)*k)/r.h;
              else result[c.i].offsetX=100*(mid-(r.x+r.w/2)-(c.left-c.w/2)*k)/r.w;
            }
          }
        }
        return true;
      }
      let lo=0,hi=Math.min(...connected.map(c=>1/z(c)));
      for(let n=0;n<34;n++){
        const mid=(lo+hi)/2;
        if(feasible(mid))lo=mid;else hi=mid;
      }
      if(connected.some(c=>z(c)*lo<.05)||!feasible(lo,true))return null;
    }
    return {transforms:result,exact};
  }
  return {detect,valid,align};
})();
