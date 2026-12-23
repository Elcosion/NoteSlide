'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage({offline:true});
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  await page.waitForSelector('body[data-ready]',{timeout:9000});
  fs.mkdirSync('ai/templates',{recursive:true});
  for(const id of ['apple-light','dark-keynote','swiss-paper','pure-white']){
   const bytes=await page.evaluate(async id=>{
    const doc=officialProject(id);
    archive.validate(doc);
    const bytes=archive.pack(doc,'template'), reopened=await archive.open(bytes);
    return [bytes.toBase64(),reopened.kind,reopened.doc.theme.surface.presetId];
   },id);
   assert.equal(bytes[1],'template');assert.equal(bytes[2],id);
   fs.writeFileSync('ai/templates/'+id+'.nstpl',Buffer.from(bytes[0],'base64'));
   console.log('verified',id);
  }
 }finally{await browser.close()}
})();
