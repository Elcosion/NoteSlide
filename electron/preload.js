'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const call=name=>(...args)=>ipcRenderer.invoke('noteslide:'+name,...args);
const onEvent=fn=>ipcRenderer.on('tabs:event',(_,type,data)=>fn(type,data));
contextBridge.exposeInMainWorld('noteSlideHost',process.argv.includes('--noteslide-audience')?
  {audience:call('audience'),onEvent}:{
  screen:call('screen'),png:call('png'),sheetCSS:call('sheet-css'),
  original:call('original'),importPages:call('import-pages'),copy:call('copy'),paste:call('paste'),
  start:call('start'),open:call('open'),register:call('register'),discard:call('discard'),
  save:call('save'),snapshot:call('snapshot'),confirm:call('confirm'),dirty:call('dirty'),
  drop:file=>call('drop')(webUtils.getPathForFile(file)),copyCard:call('copy-card'),saveImage:call('save-image'),
  clipboard:call('clipboard'),style:call('style'),image:call('image'),print:call('print'),window:call('window'),
  detach:call('tabs:detach'),attach:call('tabs:attach'),
  onEvent
});
