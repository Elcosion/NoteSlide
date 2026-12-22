'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {checkpoint,stamp,writeJob}=require('../electron/background.js');
const {entries,folder}=require('../electron/versions.js');
const fflate=require('../src/vendor/fflate.js');
function fixture(){
  const context=vm.createContext({crypto,structuredClone,fflate,TextDecoder,TextEncoder,Uint8Array});
  for(const file of ['core/schema','core/sync','core/bento','core/layouts','core/migrate','host/archive']){
    vm.runInContext(fs.readFileSync('src/'+file+'.js','utf8'),context);
  }
  const doc={schemaVersion:4,meta:{title:'Template',meetingAndDate:'Group'},
    theme:{presetId:'custom',palette:Array(6).fill('#0A2482')},
    typography:{cjkFont:'serif',latinFont:'mono'},
    progressBar:{slot:3,position:'top',enabled:true},
    footer:{text:'Research',showFooterText:true,showPageNumber:true,pageNumberFormat:'number-total',hideOnCover:true},
    assets:{},slides:[]};
  doc.slides.push(vm.runInContext('Bento',context).createSlide('blank',true,doc));
  return {doc,archive:context.createArchive(()=>doc,()=>{})};
}
test('template/deck share the same immutable archive payload, manifest kind controls opening',async()=>{
  const {archive,doc}=fixture(),original=structuredClone(doc);
  const zipped=archive.pack(doc,'template');
  const deck=archive.pack(doc);
  const data=fflate.unzipSync(zipped),regular=fflate.unzipSync(deck);
  assert.deepEqual(regular['project.json'],data['project.json']);
  assert.equal((await archive.open(zipped)).kind,'template');
  assert.equal((await archive.open(deck)).kind,'deck');
  assert.throws(()=>archive.pack(doc,'unsupported'));
  const meta=JSON.parse(Buffer.from(data['manifest.json']).toString());
  delete meta.kind;
  const fake=()=>fflate.zipSync({...data,'manifest.json':fflate.strToU8(JSON.stringify(meta))});
  assert.equal((await archive.open(fake())).kind,'deck');
  meta.kind='invalid';await assert.rejects(()=>archive.open(fake()));
  assert.equal(JSON.stringify(doc),JSON.stringify(original));
});
test('manual, first-session and 10-minute checkpoints only',()=>{
  assert.equal(checkpoint(null,false,500),true);
  assert.equal(checkpoint(500,false,600499),false);
  assert.equal(checkpoint(500,false,600500),true);
  assert.equal(checkpoint(500,true,501),true);
});
test('background STORE jobs preserve the five preimages and reject external changes',()=>{
  const parent=path.resolve('output/m8/units');fs.mkdirSync(parent,{recursive:true});
  const root=fs.mkdtempSync(path.join(parent,'versions-')),file=path.join(root,'one.noteslide');
  fs.writeFileSync(file,'original');
  const store=folder(root,file);
  const input=Buffer.alloc(10000,85);
  const chunks=new Map([['assets/a.png',[input]],['assets/b.jpg',[input]],['assets/c.webp',[input]]]);
  function save(rotate,expected=stamp(file)){return writeJob({chunks,file,expected,root,rotate},fflate.zipSync)}
  save(true);
  for(let i=0;i<8;i++)save(false);
  assert.equal(entries(store).length,1);
  assert.equal(fs.readFileSync(path.join(store,entries(store)[0]),'utf8'),'original');
  const compression=[];
  fflate.unzipSync(fs.readFileSync(file),{filter:entry=>{compression.push(entry.compression);return false}});
  assert.deepEqual(compression,[0,0,0]);
  for(let i=0;i<6;i++)save(true);
  assert.equal(entries(store).length,5);
  const before=stamp(file);
  fs.writeFileSync(file,'updated externally');
  assert.throws(()=>save(true,before),/外部/);
  assert.equal(fs.readFileSync(file,'utf8'),'updated externally');
});
