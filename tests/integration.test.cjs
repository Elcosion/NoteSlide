'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const {planPath}=require('../electron/command-path');
const {localSkill,installSkill,bindIntegration}=require('../electron/integration');

const bin='D:\\本地 软件\\NoteSlide\\bin';
const prior={kind:'ExpandString',owned:'',raw:'%SystemRoot%\\foo;;'+'C:\\tools;'.repeat(1000)};
test('用户级命令保留长 PATH、空项、变量与值类型，重复安装不重写',()=>{
  for(const initial of [prior,{...prior,kind:'String'},{...prior,raw:''},{...prior,raw:'',kind:'missing'}]){
    const result=planPath(initial,bin,'register');
    assert.equal(result.registered,true);
    assert.equal(result.after.raw,initial.raw?bin+';'+initial.raw:bin);
    assert.equal(planPath(result.after,bin,'register').after,null);
    assert.deepEqual(planPath(result.after,bin,'unregister').after,initial);
    assert.equal(planPath(initial,bin,'unregister').after,null);
  }
});
test('不接管已有路径；卸载保留用户新增项，拒绝截断和路径分隔符',()=>{
  const before={...prior,raw:'"%MYROOT%/noteslide/BIN/"'};
  const env={MYROOT:'d:\\本地 软件'};
  assert.deepEqual(planPath(before,bin,'register',env),{registered:true,after:null});
  assert.equal(planPath(before,bin,'unregister',env).after,null);
  assert.equal(planPath({...before,kind:'String'},bin,'status',env).registered,false);
  const added=planPath(prior,bin,'register').after;
  const edited={...added,raw:'X:\\a;'+added.raw+'D:\\b'};
  assert.deepEqual(planPath(edited,bin,'unregister').after,{...prior,raw:'X:\\a;'+prior.raw+'D:\\b'});
  assert.throws(()=>planPath({...prior,raw:'X'.repeat(32760)},bin,'register'),/长度/);
  assert.throws(()=>planPath(prior,bin+';more','register'),/特殊字符/);
  assert.throws(()=>planPath({...prior,kind:'MultiString'},bin,'register'),/类型/);
});
test('技能调用稳定命令，保留 YAML、引号和用户输出位置',()=>{
  const root=path.resolve("Mock's Apps","演示 项目");
  const exe=path.join(root,'NoteSlide.exe');
  const source='---\nname: noteslide\n---\n[示例](../examples/demo.md)\nnoteslide build ai/examples/demo.md --template ai/templates/dark.nstpl -o output/a.noteslide\nnoteslide check output/a.noteslide';
  const text=localSkill(source,exe,root);
  assert.ok(text.startsWith('---\nname: noteslide\n---\n[示例](file:///'));
  assert.ok(text.includes("noteslide build '"));
  assert.ok(text.includes("demo.md' --template '"));
  assert.ok(text.includes("dark.nstpl' -o output/a.noteslide"));
  assert.ok(text.endsWith('noteslide check output/a.noteslide'));
});
test('设置 IPC 只允许固定操作，使用模拟注册表、临时主目录和模拟剪贴板',async()=>{
  const base=path.resolve(__dirname,'../output/v35/path');
  fs.mkdirSync(base,{recursive:true});
  const home=fs.mkdtempSync(path.join(base,'sandbox-'));
  const exe=path.join(home,'NoteSlide.exe');
  let handler,copied,opened,registered=false;
  bindIntegration({
    handle:(name,fn)=>{assert.equal(name,'integration');handler=fn},
    app:{getPath:name=>({home,exe,userData:home})[name]},
    clipboard:{writeText:text=>{copied=text}},
    shell:{openPath:dir=>{opened=dir;return ''}}
  },async(file,action)=>{assert.equal(file,exe);if(action==='register')registered=true;return registered});
  const call=action=>handler({win:{webContents:{session:{getCacheSize:async()=>12345}}}},action);
  assert.equal((await call('status')).installed,false);
  assert.equal((await call('register')).registered,true);
  assert.equal((await call('data')).cacheBytes,12345);
  await call('copyMcp');
  assert.deepEqual(JSON.parse(copied),{mcpServers:{noteslide:{command:exe,args:['--mcp']}}});
  await call('copyPrompt');
  assert.ok(copied.includes(exe));
  installSkill(home,'original');
  const {installed,skillDir}=await call('install');
  assert.equal(installed,true);
  await call('install');
  const copies=fs.readdirSync(skillDir).filter(name=>name.endsWith('.bak'));
  assert.equal(copies.length,1);
  assert.equal(fs.readFileSync(path.join(skillDir,copies[0]),'utf8'),'original');
  await call('openSkill');
  assert.equal(opened,skillDir);
  await assert.rejects(()=>call('../../other'),/未知/);
});
