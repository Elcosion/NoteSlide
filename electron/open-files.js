'use strict';
const path=require('node:path');
const {fileURLToPath}=require('node:url');

// Windows shell, Electron dev / packaged launches, and the portable launcher
// can have different argument offsets. Only accept document paths, never flags.
function openFiles(argv,cwd=process.cwd()){
  const found=new Map();
  if(!Array.isArray(argv))return [];
  for(const raw of argv){
    if(typeof raw!=='string')continue;
    let file=raw.trim().replace(/^"([^"]+)"$/,'$1');
    if(!file||file.startsWith('-')||/[\0\r\n"]/.test(file))continue;
    try{
      if(/^file:/i.test(file)){
        const url=new URL(file);
        if(url.hostname)continue;
        file=fileURLToPath(url);
      }else if(/^[a-z][\w+.-]*:\/\//i.test(file))continue;
      if(!/\.(noteslide|nstpl|pptx?)$/i.test(file))continue;
      const full=path.resolve(cwd||process.cwd(),file);
      found.set(process.platform==='win32'?full.toLowerCase():full,full);
    }catch{/* Ignore malformed file URLs without losing other arguments. */}
  }
  return [...found.values()];
}
module.exports={openFiles};
