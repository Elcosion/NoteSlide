'use strict';
// Indent the existing rich text without adding separators, tabs, invisible
// characters or editable spans. Integer values have an implied decimal point.
const TableNumbers=(()=>{
  function split(value){
    const match=/^(\s*[+−-]?(?:\d+(?:[,\u2009\u202f]\d{3})*|\d*(?=\.)))(\.\d+)?(?:[eE][+-]?\d+)?(?:\s*±\s*[+−-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)?(?:\s*[%‰°]|\s+[^\d±\s]\S*)?\s*$/u.exec(value);
    if(!match)return null;
    const pm=value.indexOf('±');
    return pm===-1?match[1].length:pm;
  }
  // The widest left and right portions can occur on different rows.
  // Center the complete envelope, or keep each number centered if it
  // cannot fit, rather than introducing a new line solely for alignment.
  function offsets(metrics){
    let left=0,right=0,width=Infinity;
    for(const m of metrics){
      left=Math.max(left,m.left);
      right=Math.max(right,m.right);
      width=Math.min(width,m.width);
    }
    if(left+right>width)return null;
    const axis=(width+left-right)/2;
    return metrics.map(m=>axis-m.left);
  }
  return {split,offsets};
})();
