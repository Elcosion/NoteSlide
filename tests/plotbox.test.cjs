'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const PlotBox=vm.runInNewContext(fs.readFileSync('src/core/plotbox-detector.js','utf8')+'\nPlotBox');
function graph({dark=false,axes=true,border=false,left=74}={}){
  const width=640,height=420,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const axis=axes&&((x===left||border&&x===540)&&y>=30&&y<=360||(y===360||border&&y===30)&&x>=left&&x<=540||x===577&&y>=30&&y<=360);
    data.fill(axis!==dark?0:255,4*(y*width+x),4*(y*width+x)+3);data[4*(y*width+x)+3]=255;
  }
  return {width,height,data};
}
test('plot detection follows axes on dark or light backgrounds and excludes detached colorbar',()=>{
  for(const dark of [true,false])for(const border of [true,false])for(const left of [44,92]){
    const b=PlotBox.detect(graph({dark,border,left}));assert(PlotBox.valid(b));
    for(const [actual,intended] of [[b.x*640,left],[b.y*420,30],[(b.x+b.w)*640,540],[(b.y+b.h)*420,360]])
      assert(Math.abs(actual-intended)<=2);
  }
});
test('empty / ambiguous plots are skipped, invalid boxes cannot be aligned',()=>{
  assert.equal(PlotBox.detect(graph({axes:false})),null);
  assert(!PlotBox.valid({x:0,y:.1,w:1,h:1}));
  assert.equal(PlotBox.align([]),null);
});
function placed(cell,t){
  const {rect:r,width,height,box}=cell,k=Math.min(r.w/width,r.h/height)*t.zoom;
  const left=r.x+(r.w-width*k)/2+t.offsetX*r.w/100,top=r.y+(r.h-height*k)/2+t.offsetY*r.h/100;
  assert(left>=r.x-1e-6&&top>=r.y-1e-6&&left+width*k<=r.x+r.w+1e-6&&top+height*k<=r.y+r.h+1e-6);
  return [left+width*k*box.x,top+height*k*box.y,width*k*box.w,height*k*box.h];
}
test('multi-plot 2,4,6 cell alignment retains every label, with matching axes across rows and columns',()=>{
  for(const count of [2,4,6]){
    const cells=Array.from({length:count},(_,i)=>({
      width:640,height:420,rect:{x:320*(i%2),y:Math.floor(i/2)*225,w:308,h:213},
      box:{x:.1+i*.01,y:.04+i*.03,w:.66,h:.72}
    }));
    const init=structuredClone(cells);
    const result=PlotBox.align(cells);
    assert(result.exact);assert.deepEqual(init,cells);
    const points=result.transforms.map((t,i)=>placed(cells[i],t));
    points.forEach(([x,y,w,h],i)=>{
      assert(Math.abs(x-points[i%2][0])<1e-6);
      assert(Math.abs(y-points[i-i%2][1])<1e-6);
      assert(Math.abs(w-points[0][2])<1e-6&&Math.abs(h-points[0][3])<1e-6);
    });
  }
});
