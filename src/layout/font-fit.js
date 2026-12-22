'use strict';
// The caller owns measurement. Probe all fields at a given binary-search
// depth together so one DOM read phase serves the entire page.
const FontFit=(()=>{
  /** @param {string} role */
  function minimum(role){
    if(role==='metric')return 22;
    if(role==='title')return 13;
    if(['page-title','cover-title','section-title','thanks-title'].includes(role))return 20;
    return 11;
  }
  /**
   * @param {Array<{base:number,role:string,slot?:string}>} fields
   * @param {(requests:{index:number,pt:number}[])=>boolean[]} measure
   */
  function solve(fields,measure){
    const states=fields.map(({base,role},index)=>{
      // Old templates can have a design size below the current role floor
      // (e.g. conclusion labels tagged metric). Never enlarge past design.
      if(!Number.isFinite(base)||base<=0||base>1000)throw Error('字号超出有效范围');
      const floor=Math.min(base,minimum(role));
      return {index,floor,base,lo:0,hi:Math.ceil(2*(base-floor)),best:floor};
    });
    let pending=states.slice();
    while(pending.length){
      const batch=pending.map(({index,base,lo,hi,floor})=>({
        index,pt:lo===0?base:floor+Math.floor((lo+hi)/2)/2
      }));
      const fits=measure(batch);
      pending=pending.filter((s,i)=>{
        const pt=batch[i].pt;
        if(fits[i]){
          s.best=pt;
          if(pt===s.base)return false;
          s.lo=Math.round(2*(pt-s.floor))+1;
        }else{
          if(pt===s.floor)return false;
          if(pt===s.base)s.lo=1;
          s.hi=Math.ceil(2*(pt-s.floor))-1;
        }
        return s.lo<=s.hi;
      });
    }
    const limits=new Map();
    for(const {index,best} of states){
      const key=fields[index].slot;
      if(key!=null)limits.set(key,Math.min(best,limits.get(key)??Infinity));
    }
    return states.map(({index,best})=>limits.get(fields[index].slot)??best);
  }
  return {minimum,solve};
})();
