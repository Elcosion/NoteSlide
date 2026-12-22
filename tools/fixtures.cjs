'use strict';
// Build ZIP inputs on demand from the regression models and shared images.
// No Chromium profiles, historical runtime bundles or golden PDFs required.
const fs=require('node:fs'),path=require('node:path');
const {zipSync,strToU8}=require('../src/vendor/fflate.js');
const dest='output/m7/inputs';
fs.mkdirSync(dest,{recursive:true});
for(const file of fs.readdirSync('tools/fixtures')){
  if(!file.endsWith('.json')||['reference.json','decoded.json'].includes(file))continue;
  const doc=require('./fixtures/'+file);
  const meta={formatVersion:1,schemaVersion:doc.schemaVersion,slideCount:doc.slides.length};
  const files={'manifest.json':strToU8(JSON.stringify(meta)),'project.json':strToU8(JSON.stringify(doc))};
  for(const a of Object.values(doc.assets))files[a.src]=fs.readFileSync(path.join('src/assets',a.filename));
  fs.writeFileSync(path.join(dest,file.replace('.json','.noteslide')),zipSync(files,{level:0,mtime:new Date(2020,0,1)}));
}
