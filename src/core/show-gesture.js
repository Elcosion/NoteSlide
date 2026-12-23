'use strict';
// Keep timing and distance decisions independent of display scale.
const ShowGesture=(()=>{
  const hold=400;
  function next(mode,elapsed,distance){
    if(mode!=='pending')return mode;
    if(distance>8)return 'pen';
    return elapsed>=hold?'magnifier':'pending';
  }
  const scale=(factor,delta)=>Math.min(5,Math.max(1.5,factor*Math.exp(-delta*.002)));
  function place(coord,size){
    const center=Math.min(size-116,Math.max(116,coord));
    return center-110;
  }
  return {hold,next,scale,place};
})();