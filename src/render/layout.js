'use strict';
/** @param {string|number} [text] */
function element(parent,tag,cls='',text) {
  const el=document.createElement(tag);
  el.className=cls;
  if(text!=null) el.textContent=text;
  parent.append(el);
  return el;
}
// All positions are point values relative to the nearest sheet or card.
function box(parent, cls, rect) {
  const el = element(parent, 'div', cls);
  el.dataset.box = rect.join(',');
  const [left, top, width, height] = rect.map(v => v + 'pt');
  Object.assign(el.style, {left, top, width, height});
  return el;
}
