'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {openFiles}=require('../electron/open-files');
const {records,bindAssociations}=require('../electron/associations');

test('shell dispatch accepts quoted Unicode paths, URL escaping, dev offsets and multiple arguments',()=>{
  const cwd=path.resolve('output','空 白'),a=path.join(cwd,'稿 #1.noteslide'),b=path.join(cwd,'模板 B.NSTPL');
  const url=pathToFileURL(a).href;
  assert.deepEqual(openFiles(['NoteSlide.exe',url]),[a]);
  assert.deepEqual(openFiles(['electron.exe','.', '--headless-test','"'+a+'"',path.basename(b),url],cwd),[a,b]);
  assert.deepEqual(openFiles(['--','"'+url+'"','deck.pptx'],cwd),[a,path.join(cwd,'deck.pptx')]);
  assert.deepEqual(openFiles([1,null,'--profile=foo.noteslide','file://host/x.noteslide','file:///%FF.nstpl',
    'https://invalid.invalid/secret.noteslide','invalid.noteslide.exe']),[]);
});
test('HKCU association command quotes the entire executable and %1 separately for both document types',()=>{
  const exe=path.resolve('空 格','NoteSlide.exe'),portable=path.resolve('便携 包','NoteSlide-Portable-5.0.0-x64.exe');
  const keys=records(exe);
  assert.deepEqual(keys.map(k=>k.ext),['.noteslide','.nstpl']);
  for(const k of keys)assert.equal(k.command,'"'+exe+'" "%1"');
  for(const k of records(exe,portable))assert.equal(k.command,'"'+portable+'" "%1"');
  const nsi=fs.readFileSync('resources/packaging/installer.nsi','utf8');
  for(const k of keys)assert(nsi.includes('Classes\\'+k.id)&&nsi.includes('Classes\\'+k.ext));
  assert(nsi.includes('"$INSTDIR\\NoteSlide.exe" "%1"')&&nsi.includes('SHChangeNotify'));
  const launcher=fs.readFileSync('resources/packaging/portable.nsi','utf8');
  assert(launcher.includes('${GetParameters} $Args')&&launcher.includes('Exec \'"$INSTDIR\\NoteSlide.exe" $Args\''));
});
test('isolated profile never touches registry; repair requires confirmation and preserves Windows choice',async()=>{
  let invoke,isolated=true,answer=0,choice=false,called=0,writes=0,settings='';
  const app={isPackaged:true,commandLine:{hasSwitch:()=>isolated},getPath:()=>path.resolve('test','NoteSlide.exe')};
  bindAssociations({app,handle:(_,fn)=>invoke=fn,dialog:{showMessageBox:async()=>({response:answer})},
    shell:{openExternal:async url=>{settings=url}}},async q=>{
    called++;if(q.repair)writes++;return {ready:writes>0,override:choice};
  });
  assert.deepEqual(await invoke({},true),{isolated:true});assert.equal(called,0);
  isolated=false;await invoke({},false);await invoke({},true);assert.equal(writes,0);
  answer=1;assert((await invoke({},true)).ready);assert.equal(writes,1);
  choice=true;await invoke({},true);
  assert.equal(settings,'ms-settings:defaultapps');assert.equal(writes,1);
});
