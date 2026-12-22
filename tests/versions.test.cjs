'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {zipSync,strToU8}=require('../src/vendor/fflate.js');
const {overwrite,folder,entries,pageCount,bindFiles}=require('../electron/versions');

function sample(){
  const dest=path.resolve('output/v301/units');
  fs.mkdirSync(dest,{recursive:true});
  const root=fs.mkdtempSync(path.join(dest,'history-'));
  const file=path.join(root,'实验.noteslide'),dir=folder(root,file);
  return {root,file,dir};
}

test('legacy manifest after images, compressed manifest and bounded inflation',()=>{
  const {file}=sample();
  const assets=Buffer.alloc(130000,73);
  for(const level of [0,6]){
    fs.writeFileSync(file,zipSync({'assets/figure.png':assets,'manifest.json':strToU8('{"slideCount":37}')},{level}));
    assert.equal(pageCount(file),37);
  }
  fs.writeFileSync(file,zipSync({'manifest.json':strToU8(' '.repeat(66000)+'{"slideCount":37}')}));
  assert.equal(pageCount(file),null);
});
test('success retains 5 distinct preimages, failure cannot evict a version or touch a sibling',()=>{
  const {root,file,dir}=sample(),sibling=path.join(dir,'我的手工备份.noteslide');
  fs.writeFileSync(sibling,'manual');
  for(let i=0;i<=7;i++)overwrite(root,file,()=>fs.writeFileSync(file,String(i)));
  const retained=entries(dir);
  assert.deepEqual(retained.map(n=>fs.readFileSync(path.join(dir,n),'utf8')),['6','5','4','3','2']);
  assert.throws(()=>overwrite(root,file,()=>{throw Error('failure')}),/failure/);
  assert.deepEqual(entries(dir),retained);
  assert.equal(fs.readFileSync(sibling,'utf8'),'manual');
  assert.equal(fs.readFileSync(file,'utf8'),'7');
});
test('current file history keys and PNG paths cannot select an arbitrary sibling',async()=>{
  const {root,file}=sample();
  const routes={};
  const client={pngDir:root};
  bindFiles({app:{getPath:()=>root},handle:(id,fn)=>routes[id]=fn,lookup:()=>({file}),read:()=>assert.fail('unexpected read')});
  assert.throws(()=>routes.versions(client,0,'../实验.noteslide'));
  const png=Buffer.from('89504e470d0a1a0a','hex');
  for(const key of ['01_../bad.png','01_..\\bad.png','01_file:ads.png','file.png'])
    await assert.rejects(routes.batch(client,'file',key,png));
  await routes.batch(client,'end');
  await assert.rejects(routes.batch(client,'file','01_good.png',png));
});
