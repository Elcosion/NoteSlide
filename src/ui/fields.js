'use strict';
function field(parent,model,key,label,rect,size,color=ink,bold=false,align='left',cls=''){
  const el=box(parent,'field '+cls,rect);
  el.dataset.key=key;
  el.dataset.placeholder=label;
  el.setAttribute('aria-label',label);
  el.setAttribute('role','textbox');
  el.spellcheck=false;
  el.contentEditable='true';
  el.binding={model,key,size,color,bold,align};
  drawField(el);
  el.oninput=e=>readField(el,e.inputType);
  return el;
}
