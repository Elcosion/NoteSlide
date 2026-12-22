'use strict';
// Asset descriptors are immutable. The snapshots share all image payloads.
function historyLabel(key){
  if(key==='footer')return '编辑页脚';
  if(key.startsWith('notes-'))return '编辑演讲者备注';
  if(key.startsWith('logo'))return '调整 Logo';
  return key?'编辑文字':'修改内容';
}
// Immutable transitions share asset descriptors. The caller owns the editor bindings.
function dispatchHistory({past,future},command){
  if(command.type==='edit')return {past:command.entry?[...past.slice(-99),command.entry]:past,future:[]};
  const redo=command.type==='redo',source=redo?future:past;
  if(!source.length)return {past,future};
  const next=source.slice(0,-1),opposite=[...(redo?past:future),command.entry];
  return {past:redo?opposite:next,future:redo?next:opposite,restore:source.at(-1)};
}
