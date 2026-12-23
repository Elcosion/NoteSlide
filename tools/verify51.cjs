'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {unzipSync}=require('../src/vendor/fflate.js');
const out=path.resolve('output/v5.1'),portable=process.argv.includes('--portable');
const temp=fs.mkdtempSync(path.join(out,portable?'portable-':'desktop-')),join=name=>path.join(temp,name);
const env={...process.env};
for(const key of ['LOCALAPPDATA','APPDATA','TEMP','TMP','HOME','USERPROFILE'])env[key]=temp;
const app=path.resolve('release/NoteSlide-win32-x64-5.1.0/NoteSlide.exe'),empty=join('空目录');
const name='NoteSlide-Portable-5.1.0-x64.exe';
const report={temp,errors:[],external:[]};
const delay=ms=>new Promise(done=>setTimeout(done,ms));
async function until(test){for(let i=0;i<450;i++){if(test())return;await delay(100)}throw Error(String(test))}
async function run(){
  console.log(temp);
  fs.mkdirSync(empty);
  assert.deepEqual(fs.readdirSync(empty),[]);
  const exe=portable?path.join(empty,name):app;
  if(portable)fs.copyFileSync(path.resolve('release',name),exe);
  const profile=join('profile'),flag=path.join(profile,'DevToolsActivePort');
  const start=Date.now();
  const child=cp.spawn(exe,['--user-data-dir='+profile,'--remote-debugging-port=0','--headless-test'],{cwd:empty,env,windowsHide:true,stdio:'ignore'});
  const closed=new Promise(done=>child.once('exit',done));
  await until(()=>fs.existsSync(flag)&&fs.statSync(flag).size>10);
  const browser=await chromium.connectOverCDP('http://127.0.0.1:'+fs.readFileSync(flag,'utf8').split('\n')[0].trim());
  const proc=await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo');
  const pid=proc.processInfo.find(x=>x.type==='browser').id;
  const ctx=browser.contexts()[0],p=ctx.pages()[0]||await ctx.waitForEvent('page');
  try{
    p.on('pageerror',e=>report.errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))report.external.push(r.url())});
    p.setDefaultTimeout(9000);
    await p.waitForFunction(()=>document.body.dataset.ready&&!document.querySelector('main').inert);
    report.launchMs=Date.now()-start;
    assert.equal(await p.evaluate(()=>pages.length),5);
    let runtime=app;
    if(portable){
      const manifest=JSON.parse(fs.readFileSync(path.join(out,'package/portable.json')));
      const cache=join('NoteSlide-Portable/5.1.0/'+manifest.stamp);
      assert.equal(require('node:url').fileURLToPath(p.url()),path.join(cache,'resources/app/index.html'));
      const files=Object.entries(manifest.manifest);
      for(const [file,sha] of files)assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(cache,file))).digest('hex'),sha,file);
      runtime=path.join(cache,'NoteSlide.exe');
      report.payload=files.length;
    }
    const formats=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=320;c.height=200;
      const ctx=c.getContext('2d');ctx.fillStyle='#175c89';ctx.fillRect(8,8,304,184);
      return ['jpeg','webp'].map(mime=>c.toDataURL('image/'+mime).split(',')[1]);
    });
    const images=join('formats');fs.mkdirSync(images);
    for(const [i,ext] of ['jpg','webp','jpeg'].entries())fs.writeFileSync(path.join(images,'run0'+i+'.'+ext),Buffer.from(formats[i%2],'base64'));
    const scan=JSON.parse(cp.execFileSync(runtime,['--cli','scan-assets',images],{env,windowsHide:true,encoding:'utf8'}));
    assert(scan.ok&&scan.files.length===3&&scan.files.every(f=>f.width===320&&f.height===200));
    report.formats=scan.files.map(f=>f.format);
    const golden=n=>JSON.parse(fs.readFileSync('ai/examples/golden/'+n+'.json')).slides[0];
    const method=golden('method');method.cards[0].body='- 固定增益 1.00\n- 对照信号 A01';
    const slides=[method,golden('table'),{layout:'blank',title:'混排测试 A01',freeElements:[{type:'free-text',text:'短标签 Test 01',rect:{x:60,y:120,w:106,h:42},paddingPt:1},
      {type:'free-text',text:'逐行保留段落，换行后保持文本可编辑。',rect:{x:60,y:200,w:160,h:150}}]}];
    const input=join('wrap.json'),pptx=join('wrap.pptx');
    fs.writeFileSync(input,JSON.stringify({slides}));
    const result=JSON.parse(cp.execFileSync(runtime,['--cli','build',input,'-o',join('wrap.noteslide'),'--pptx',pptx],{encoding:'utf8',windowsHide:true,env:{...env,LOCALAPPDATA:join('detached')}}));
    assert(result.ok,JSON.stringify(result));
    const files=unzipSync(fs.readFileSync(pptx));
    const xml=slides.map((s,i)=>Buffer.from(files['ppt/slides/slide'+(i+1)+'.xml']).toString());
    for(const token of ['01','02','固定增益 1.00','频率 (Hz)','短标签 Test 01','混排测试 A01'])assert(xml.join('').includes('<a:t>'+token+'</a:t>'),token);
    report.geometry=await p.evaluate(xml=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),result={boxes:0,cells:0,maxWidthRatio:0,errors:[]};
      const attr=(el,k)=>Number(el?.getAttribute(k)||0)/12700;
      const nodes=(n,k)=>[...n.getElementsByTagName(k)];
      const first=(n,k)=>nodes(n,k)[0];
      function check(n,w,h){
        const body=first(n,'a:bodyPr');
        if(body.getAttribute('wrap')!=='none'||attr(body,'lIns')||attr(body,'rIns'))result.errors.push('wrap');
        let height=0;
        for(const para of nodes(n,'a:p')){
          const pp=first(para,'a:pPr');
          let ink=attr(pp,'marL'),max=0;
          for(const run of nodes(para,'a:r')){
            const props=first(run,'a:rPr'),pt=+props.getAttribute('sz')/100;
            const face=first(run,'a:latin').getAttribute('typeface');
            ctx.font=(props.getAttribute('b')==='1'?'bold ':'')+pt+'pt "'+face+'"';
            ink+=ctx.measureText(first(run,'a:t').textContent).width*.75;max=Math.max(max,pt);
          }
          height+=Number(first(para,'a:spcPts')?.getAttribute('val'))/100||max*1.2;
          result.maxWidthRatio=Math.max(result.maxWidthRatio,ink/w);
          if(ink>w+.1)result.errors.push([para.textContent,ink,w]);
        }
        if(height>h+.2)result.errors.push([n.textContent,height,h]);
      }
      for(const page of xml){
        const doc=new DOMParser().parseFromString(page,'application/xml');
        if(first(doc,'parsererror'))throw Error('invalid slide XML');
        for(const s of nodes(doc,'p:sp')){
          if(!first(s,'a:t'))continue;
          const origin=first(s,'a:off'),size=first(s,'a:ext'),w=attr(size,'cx'),h=attr(size,'cy');
          if(attr(origin,'x')<-.1||attr(origin,'y')<-.1||attr(origin,'x')+w>960.1||attr(origin,'y')+h>540.1)result.errors.push('outside');
          check(s,w,h);result.boxes++;
        }
        for(const table of nodes(doc,'a:tbl')){
          const widths=nodes(table,'a:gridCol').map(c=>attr(c,'w'));
          for(const row of nodes(table,'a:tr'))nodes(row,'a:tc').forEach((cell,j)=>{
            const props=first(cell,'a:tcPr');
            check(cell,widths[j]-attr(props,'marL')-attr(props,'marR'),attr(row,'h'));result.cells++;
          });
        }
      }
      return result;
    },xml);
    console.log(report.geometry);assert.deepEqual(report.geometry.errors,[]);assert.equal(report.geometry.cells,16);
    const proposal=await p.evaluate(async()=>LiveEditor.dispatch({method:'apply_operations',params:{operations:[{action:'set_notes',slideId:slide().id,notes:(slide().notes||'')+'\n合成演示备注'}]}}));
    assert(proposal.preview,JSON.stringify(proposal));
    await p.click('#liveAccept');
    await p.waitForFunction(async()=>!!(await storage.api.feedback('baseline',host.sessionInfo().tabId)));
    await p.evaluate(()=>{for(const s of project.slides.slice(0,3))s.density='compact'});
    await p.click('#settings');await p.click('#aiTab');
    await p.locator('.aiPrefs > details > summary').filter({hasText:'人工修改与偏好'}).click();
    await p.getByText('查看变化明细',{exact:true}).click();
    assert((await p.locator('.aiPrefs details details').innerText()).includes('密度'));
    await p.getByRole('button',{name:/确认 density = compact/}).click();
    await p.waitForFunction(()=>AIWorkspace.preferences().stylePreference.density==='compact');
    const md=join('NoteSlide/feedback/DESIGN_PREFERENCES.md');assert.match(fs.readFileSync(md,'utf8'),/density = compact/);
    await p.click('#clearFeedback');await p.waitForFunction(()=>!AIWorkspace.preferences().stylePreference.density);
    assert(!fs.readFileSync(md,'utf8').includes('density'));report.confirmedAndCleared=true;
    await p.keyboard.press('Escape');await p.keyboard.press('Control+z');
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
    if(portable)assert.deepEqual(fs.readdirSync(empty),[name]);
    fs.writeFileSync(path.join(out,portable?'portable.json':'desktop.json'),JSON.stringify(report,null,2));console.log(report);
  }finally{
    // Dedicated disposable test application. No native file dialog or shell integration.
    await browser.close();
    try{process.kill(pid)}catch(e){if(e.code!=='ESRCH')throw e}
    await closed;
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
