'use strict';
function renderMath(target,latex,display=false){
  katex.render(latex,target,{displayMode:display,output:'html',throwOnError:true,trust:false,
    maxSize:20,maxExpand:500,strict:'ignore'});
}
