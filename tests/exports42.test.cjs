'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {automaticDestination,createUnique,bindExports}=require('../electron/exports');
function fixture(){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'ns-export-')),events=[],ipc={};
  const file=path.join(home,'demo.noteslide');
  const output=bindExports({
    app:{getPath:()=>home},handle:(key,fn)=>ipc[key]=fn,lookup:()=>({file}),
    destination:async()=>path.join(home,'manual.pdf'),dialog:{showOpenDialog:async()=>({filePaths:[path.join(home,'my-folder')]})},
    atomic:fs.writeFileSync,notify:(_,type,data)=>events.push({type,...data})
  });
  return {home,events,file,ipc,output};
}
test('automatic export names are sibling-safe and always create-only',()=>{
  const {home,file}=fixture();
  assert.deepEqual(automaticDestination(file,'',home),{folder:path.join(home,'demo_导出'),name:'demo'});
  assert.equal(automaticDestination('','',home).folder,home);
  assert.equal(automaticDestination(file,home,'',true).folder,path.join(home,'PNG'));
  const first=createUnique(home,'demo.pdf','a'),second=createUnique(home,'demo.pdf','b');
  assert.equal(path.basename(second),'demo (2).pdf');
  assert.equal(fs.readFileSync(first,'utf8'),'a');
  assert.throws(()=>createUnique(home,'../demo.pdf','c'));
});
test('automatic, custom and Shift export routes notify only after a successful write',async()=>{
  const {home,events,ipc,output}=fixture(),client={};
  await output.save(client,{id:1},'pdf','PDF','',()=>Buffer.from('one'));
  assert.equal(fs.readFileSync(path.join(home,'demo_导出','demo.pdf'),'utf8'),'one');
  await ipc['export-folder'](client,'choose');
  await output.save(client,{id:1},'pdf','PDF','_讲义',Buffer.from('two'));
  assert.equal(fs.readFileSync(path.join(home,'my-folder','demo_讲义.pdf'),'utf8'),'two');
  await output.save(client,{id:1,ask:true},'pdf','PDF','',Buffer.from('three'));
  assert.equal(fs.readFileSync(path.join(home,'manual.pdf'),'utf8'),'three');
  assert.equal(await ipc['export-folder'](client,'reset'),'');
  await assert.rejects(ipc['export-action'](client,events[0].token,'open'));
  await assert.rejects(output.save(client,{id:1},'pdf','PDF','',async()=>{throw Error('print failed')}));
  assert.deepEqual(events.map(e=>e.name),['demo.pdf','demo_讲义.pdf','manual.pdf']);
});
