'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const call=name=>(...args)=>ipcRenderer.invoke('noteslide:'+name,...args);
const onEvent=fn=>ipcRenderer.on('tabs:event',(_,type,data)=>fn(type,data));
contextBridge.exposeInMainWorld('noteSlideHost',process.argv.includes('--noteslide-audience')?
  {audience:call('audience'),onEvent}:{
  selectedData:file=>{const f=webUtils.getPathForFile(file);return f?call('data-file')('selected',f):null},
  dataFile:(mode,file,hash)=>call('data-file')(mode==='read'?'read':'check',file,hash),
  figureSource:file=>{const f=webUtils.getPathForFile(file);return f?call('figure-file')('selected',f):null},
  figureFile:(mode,file,hash)=>call('figure-file')(mode==='read'?'read':'check',file,hash),
  feedback:call('feedback'),liveSession:call('live-session'),integration:call('integration'),batch:call('batch'),versions:call('versions'),maintenance:call('maintenance'),
  exportAction:call('export-action'),exportFolder:call('export-folder'),
  screen:call('screen'),player:call('player'),extractAssets:call('extract-assets'),pptx:call('pptx'),png:call('png'),sheetCSS:call('sheet-css'),
  original:call('original'),importPages:call('import-pages'),copy:call('copy'),paste:call('paste'),
  associations:call('associations'),getPendingOpenFiles:call('pending-open-files'),
  start:call('start'),open:call('open'),register:call('register'),discard:call('discard'),
  uiTheme:call('ui-theme'),library:call('library'),publicCopy:call('public-copy'),
  external:call('external'),markdown:call('markdown'),
  save:call('save'),background:call('background'),automatic:call('automatic'),template:call('template'),confirm:call('confirm'),dirty:call('dirty'),
  drop:file=>call('drop')(webUtils.getPathForFile(file)),copyCard:call('copy-card'),saveImage:call('save-image'),
  clipboard:call('clipboard'),style:call('style'),image:call('image'),print:call('print'),window:call('window'),
  detach:call('tabs:detach'),attach:call('tabs:attach'),
  onEvent
});
