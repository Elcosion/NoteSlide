'use strict';
let project;
const $=/** @type {ControlLookup} */ (id=>document.getElementById(id));
let current=0, selected, preview=false;
const slide=()=>project.slides[current];
const pages=[], thumbs=[];
const byCard=el=>el.closest('[data-node]')?.nodeModel;
function button(parent,id,title,text,click) {
  const b=element(parent,'button','',text);
  if(id) b.id=id;
  b.title=title;
  b.setAttribute('aria-label',title);
  b.onclick=click;
  if(title==='更多表格操作')iconText(b,'more');
  if(title==='放大图片')iconText(b,'plus');
  return b;
}
if(sample.slides.length){project=migrate(sample);current=Math.min(1,project.slides.length-1)}
