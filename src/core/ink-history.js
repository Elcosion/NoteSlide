'use strict';
// Page and zoom planes share a history. The active stroke remains mutable
// until pointer-up so snapping amends its original command in place.
function createInkHistory(){
  const pages=new Map();
  function stacks(page){
    if(!pages.has(page))pages.set(page,{undo:[],redo:[]});
    return pages.get(page);
  }
  function append(page,entry){
    const history=stacks(page);
    history.undo.push(entry);
    history.redo.length=0;
  }
  function begin(page,key,line){append(page,{key,line})}
  function clear(page,ink){
    const planes=[...ink].filter(([k])=>k.startsWith(page+':'));
    if(planes.length)append(page,{planes});
    for(const [k] of planes)ink.delete(k);
  }
  function step(page,ink,redo){
    const history=stacks(page),entry=(redo?history.redo:history.undo).pop();
    if(!entry)return false;
    if(entry.planes){
      for(const [key,lines] of entry.planes){
        if(redo)ink.delete(key);
        else ink.set(key,lines.slice());
      }
    }else{
      const lines=ink.get(entry.key)||[];
      if(redo)lines.push(entry.line);
      else lines.pop();
      if(lines.length)ink.set(entry.key,lines);else ink.delete(entry.key);
    }
    (redo?history.undo:history.redo).push(entry);
    return true;
  }
  return {begin,clear,step};
}
