'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const cp=require('node:child_process'),http=require('node:http');
// Use identical inputs for disk CLI and live MCP, with separate observations.
const units=[false,true].flatMap(locked=>[
  ['5 mM','5 µM'],['4 kWh','4 MWh'],['7 zorbunit','7 quuxunit']
].map(([from,to])=>({from,to,locked,label:from+' → '+to+(locked?' (lockData)':' (default)')})));
const styled=mixed=>[
  {type:'text',text:'手工标题',color:'#C81111',bold:true},
  ...(mixed?[{type:'text',text:'附注',color:'#1964CC'}]:[])
];
const styleOf=runs=>runs.map(({text,...style})=>style);
const replacement='改写后的新标题';
module.exports=async function live(dir,exe,compare=(_metric,scope,before,after)=>assert.deepEqual(before,after,scope)){
  const { _electron }=require('playwright');
  const profile=fs.mkdtempSync(path.join(dir,'live-'));
  const env={...process.env,HOME:profile,USERPROFILE:profile,TEMP:profile,TMP:profile,APPDATA:profile,LOCALAPPDATA:profile};
  const descriptor=path.join(profile,'NoteSlide/runtime/session.json');
  const c=await _electron.launch({executablePath:exe,env,args:['--user-data-dir='+profile,'--headless-test']});
  const out='artifacts/v5.0/',errors=[];
  const unitChecks=[],styleChecks=[];
  let mcp;
  try{
    const p=await c.firstWindow();
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
    await p.waitForFunction(()=>document.body.dataset.ready&&!document.querySelector('main').inert);
    const d=JSON.parse(fs.readFileSync(descriptor));
    assert.equal(d.host,'127.0.0.1');assert.equal(d.sessionToken.length,64);
    const rejected=headers=>new Promise((resolve,reject)=>{
      const req=http.request({host:d.host,port:d.port,path:'/v1/session',method:'POST',headers:{...headers,'Content-Type':'application/json'}},res=>{res.resume();resolve(res.statusCode)});
      req.on('error',reject);req.end('{"method":"get_editor_state","params":{}}');
    });
    assert.equal(await rejected({}),403);
    assert.equal(await rejected({Origin:'null',Authorization:'Bearer '+d.sessionToken}),403);
    mcp=cp.spawn(exe,['--mcp'],{env,windowsHide:true,stdio:['pipe','pipe','inherit']});
    const lines=require('node:readline').createInterface({input:mcp.stdout})[Symbol.asyncIterator]();
    let id=0;
    async function tool(name,args={},fail=false){
      mcp.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method:'tools/call',params:{name:'noteslide_'+name,arguments:args}})+'\n');
      let timer;
      let line=await Promise.race([lines.next(),new Promise((_,no)=>{timer=setTimeout(()=>no(Error('timeout '+name)),15000)})]).finally(()=>clearTimeout(timer));
      while(!line.done&&!line.value.trim())line=await lines.next();
      assert(!line.done,'MCP closed');const msg=JSON.parse(line.value);
      assert.equal(msg.id,id);
      if(!!msg.result?.isError!==fail)throw Error(name+' '+JSON.stringify(msg).slice(0,400));
      return msg.result.structuredContent;
    }
    const init=await tool('get_editor_state');
    assert.equal(init.connected,true);
    await p.click('#quickAI');
    await p.fill('#aiRequest','请检查本页留白');
    await p.click('#sendAITask');
    const request=await tool('get_task');
    assert(request.task?.prompt.includes('请检查本页留白'));
    assert.equal(request.task.context.deckRevision,init.deckRevision);
    assert.equal((await tool('get_task')).task,null);
    await p.click('#closeAIWorkspace');
    await p.evaluate(()=>go(1));
    const target=await p.evaluate(()=>{
      const n=slide().elements.find(n=>n.role==='page-title');
      const el=nodeEl(n);el.setAttribute('data-test-title','1');return n.id;
    });
    const title=p.locator('[data-test-title="1"]');
    await title.click();await p.keyboard.press('Control+a');await p.keyboard.insertText('本地未保存的标题');
    const state=await tool('get_editor_state');
    assert(state.dirty&&state.slideIndex===2);
    assert.notEqual(init.deckRevision,state.deckRevision);
    assert(state.selectedElements.some(n=>n.elementId===target),JSON.stringify(state.selectedElements));
    const page=await tool('get_slide',{slideId:state.slideId});
    assert.equal(page.title,'本地未保存的标题');
    const delta=await tool('get_changes_since',{sinceRevision:init.deckRevision});
    assert(delta.changedSlideIds.includes(state.slideId));
    const op={expectedRevision:state.deckRevision,operations:[
      {slideId:state.slideId,action:'update_text',elementId:target,text:'协作审阅后的标题'},
      {slideId:state.slideId,action:'set_notes',notes:'合成演讲备注'}]};
    const conflict=await tool('apply_operations',{...op,expectedRevision:init.deckRevision},true);
    assert.equal(conflict.code,'CONFLICT_REVISION');
    assert((await tool('apply_operations',{...op,dryRun:true})).dryRun);
    assert((await tool('apply_operations',op)).preview);
    await p.click('#liveReject');
    assert.equal((await tool('get_slide')).title,page.title);
    assert((await tool('apply_operations',op)).preview);
    await p.click('#liveCompare');
    await p.waitForSelector('#liveReview .pair .sheet');
    const fits=await p.evaluate(()=>{
      const dialog=document.getElementById('liveReview');
      const sheets=[...dialog.querySelectorAll('.pair .sheet')].map(n=>n.getBoundingClientRect());
      return sheets.length===2&&sheets[0].right<sheets[1].left&&sheets[1].right<=dialog.getBoundingClientRect().right&&dialog.scrollWidth<=dialog.clientWidth+1;
    });
    assert(fits,'Review panels must fit side by side');
    await p.screenshot({path:out+'live_review.png'});
    await p.locator('#liveReview input').last().uncheck();
    await p.click('#liveMerge');
    await p.waitForFunction(()=>!document.querySelector('.liveNotice'));
    const partial=await tool('get_slide');
    assert.equal(partial.title,'协作审阅后的标题');assert.equal(partial.notes,page.notes);
    await p.keyboard.press('Control+z');
    assert.equal((await tool('get_slide')).title,page.title);
    const full=await tool('apply_operations',{...op,expectedRevision:(await tool('get_editor_state')).deckRevision});
    assert(full.preview);
    await p.click('#liveAccept');
    await p.waitForFunction(()=>!document.querySelector('.liveNotice'));
    assert.equal((await tool('get_slide')).notes,'合成演讲备注');
    await p.keyboard.press('Control+z');
    const restored=await tool('get_slide');
    assert.equal(restored.title,page.title);assert.equal(restored.notes,page.notes);
    // Fixture setup only. All tested edits travel through the real MCP bridge.
    async function seed(runs,locked=false,manual=false){
      await p.evaluate(async ({target,runs,locked,manual})=>{
        await host.hydrate();
        mutate(()=>{
          const n=slide().elements.find(n=>n.id===target);
          n.doc.blocks=[{runs}];
          if(locked){
            project.aiGuard={protectNumbersAndUnits:true};
            n.aiPermissions={lockData:true};
          }else{delete project.aiGuard;delete n.aiPermissions}
          if(manual)n.manualOverrides={style:true};else delete n.manualOverrides;
        },'合成保护用例');
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
      },{target,runs,locked,manual});
      return (await tool('get_editor_state')).deckRevision;
    }
    const snapshot=()=>p.evaluate(()=>JSON.stringify(project));
    const update=text=>({slideId:state.slideId,action:'update_text',elementId:target,text});
    const titleRuns=()=>p.evaluate(id=>slide().elements.find(n=>n.id===id).doc.blocks.flatMap(b=>b.runs),target);
    async function noPublication(rev){
      assert.equal(await p.locator('.liveNotice').count(),0);
      assert.equal((await tool('get_editor_state')).deckRevision,rev);
    }
    for(const {from,to,locked,label} of units){
      const rev=await seed([{type:'text',text:from}],locked);
      const before=await snapshot();
      const operations=[{action:'set_notes',slideId:state.slideId,notes:'本批待撤回的备注'},update(to)];
      let rejection;
      try{rejection=await tool('apply_operations',{expectedRevision:rev,operations},true)}
      finally{compare('unauthorizedDataChanges','MCP project including notes: '+label,before,await snapshot())}
      assert.equal(rejection.code,'DATA_INTEGRITY_VIOLATION');
      assert.equal(rejection.operationIndex,2);
      await noPublication(rev);
      unitChecks.push({label,code:rejection.code,operationIndex:rejection.operationIndex});
    }
    async function acceptText(rev,extra={}){
      const r=await tool('apply_operations',{expectedRevision:rev,operations:[update(replacement)],...extra});
      assert(r.preview);assert.deepEqual(r.skipped,[]);
      await p.click('#liveAccept');
      await p.waitForFunction(()=>!document.querySelector('.liveNotice'));
      const runs=await titleRuns();
      assert.equal(runs.map(r=>r.text).join(''),replacement);
      return runs;
    }
    const uniformRev=await seed(styled(false),false,true),uniform=await titleRuns();
    const edited=await acceptText(uniformRev);
    compare('manualChanges','MCP uniform inline style after acceptance',styleOf(uniform),styleOf(edited));
    styleChecks.push({preserved:styleOf(edited)});
    const mixedRev=await seed(styled(true),false,true),mixed=await snapshot();
    const skip=await tool('apply_operations',{expectedRevision:mixedRev,operations:[update(replacement)]});
    compare('manualChanges','MCP project after mixed style skip',mixed,await snapshot());
    assert.deepEqual(skip.changes,[]);assert.equal(skip.preview,false);
    assert.equal(skip.skipped[0].reason,'manual_style_unmappable');
    await noPublication(mixedRev);
    const override=await acceptText(mixedRev,{respectManualOverrides:false});
    assert(override.every(r=>!r.bold&&!r.color));
    styleChecks.push({skipped:skip.skipped[0].reason,explicitOverride:styleOf(override)});
    assert.deepEqual(errors,[]);
    await p.evaluate(()=>LiveEditor.toggle(false));assert(!fs.existsSync(descriptor));
    await p.evaluate(()=>LiveEditor.toggle(true));assert.notEqual(JSON.parse(fs.readFileSync(descriptor)).sessionToken,d.sessionToken);
  }finally{
    mcp?.stdin.end();
    await c.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows())win.destroy()}).catch(()=>{});
    await c.close().catch(()=>{});
  }
  assert(!fs.existsSync(descriptor),'Session descriptor not removed on exit');
  const result={passed:true,loopback:true,unauthenticated:403,foreignOrigin:403,rotated:true,exitCleanup:true,external:0,errors,unsaved:true,selection:true,taskDelivery:true,incremental:true,conflict:true,rejected:true,partial:true,full:true,undo:true};
  Object.assign(result,{unitChecks,styleChecks});
  fs.writeFileSync(out+'live_session.json',JSON.stringify(result,null,2));
  return result;
};
module.exports.fixtures={units,styled,styleOf,replacement};
if(require.main===module)module.exports(path.resolve('output/v5.0'),path.resolve('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe')).then(console.log).catch(e=>{console.error(e);process.exitCode=1});
