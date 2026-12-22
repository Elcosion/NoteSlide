'use strict';
/** @template T @param {T|null|undefined} value @returns {T} */
function requireValue(value){
  if(value==null)throw Error('编辑器组件未就绪');
  return value;
}
/** @param {Event} event */
function eventElement(event){
  const target=event.target;
  return target instanceof HTMLElement?target:target instanceof SVGElement?target.ownerSVGElement?.parentElement||target.parentElement||document.body:document.body;
}
/** @param {Event} event */
function eventInput(event){
  if(!(event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement||event.target instanceof HTMLSelectElement))throw Error('未找到输入控件');
  return event.target;
}
function activeElement(){
  return document.activeElement instanceof HTMLElement?document.activeElement:document.body;
}

/** @param {Event} event */
function eventFile(event){return event.target instanceof HTMLInputElement?event.target.files?.[0]:undefined}
/** @param {Event} event */
function eventChecked(event){return event.target instanceof HTMLInputElement&&event.target.checked}
