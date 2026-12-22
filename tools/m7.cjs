'use strict';
const fs=require('node:fs'),{join,resolve}=require('node:path'),{execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {desktop,write,ready,destination,watch,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const out=resolve('output/m7'),art=resolve('artifacts/m7'),demo=join(art,'m7_v3_showcase.noteslide');
const evidence={};
const idle=p=>p.waitForFunction(()=>host.idle(),null,{timeout:15000});
async function menu(p,id){
  await p.click('#fileMenu');await p.click('#'+id);await idle(p);
}
async function pdf(p,ea,path,handout=false){
  await ready(p);await destination(ea,path);
  const warnings=await p.evaluate(()=>{AutoFit.flush();textFits();return [...document.querySelectorAll('#deck .overflow,#deck .outside')].map(e=>[e.innerText,e.style.fontSize,e.clientHeight,e.scrollHeight])});
  assert.deepEqual(warnings,[]);
  await p.evaluate(()=>message(''));
  if(handout)await menu(p,'handout');else await p.click('#export');
  await idle(p);
  assert.equal(await p.textContent('#status'),'PDF 已保存。');
  assert.equal(fs.readFileSync(path).subarray(0,4).toString(),'%PDF');
  console.log('printed',path);
}
async function native(ea,values){
  await ea.evaluate(async({clipboard,ClipboardItem},obj)=>{
    const payload={};
    for(const [key,value] of Object.entries(obj)){
      payload[key]=new Blob([key==='image/png'?Buffer.from(value,'base64'):value],{type:key});
    }
    await clipboard.write([new ClipboardItem(payload)]);
  },values);
}
const dataPNG=file=>fs.readFileSync('src/assets/'+file).toString('base64');
const images=['image2.png','image3.png','image4.png'];
async function paste(p,ea,values,multi=false){
  if(ea){
    if(multi){
      const cmd='Add-Type -AssemblyName System.Windows.Forms;$files=New-Object System.Collections.Specialized.StringCollection;'+
       images.map(f=>"$null=$files.Add((Resolve-Path -LiteralPath 'src/assets/"+f+"').Path);").join('')+
       '[System.Windows.Forms.Clipboard]::SetFileDropList($files)';
      execFileSync('powershell.exe',['-STA','-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true});
    }else await native(ea,values);
    await p.keyboard.press('Control+v');
  }else await p.evaluate(({values,files})=>{
    const dt=new DataTransfer();
    for(const [k,v] of Object.entries(values))if(k!=='image/png')dt.setData(k,v);
    for(const data of files)dt.items.add(new File([Uint8Array.fromBase64(data)],'plot.png',{type:'image/png'}));
    document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
  },{values,files:multi?images.map(dataPNG):values['image/png']?[values['image/png']]:[]});
  await idle(p);
}
const count=p=>p.evaluate(()=>Object.keys(slide().cards).length);
const focus=p=>p.evaluate(()=>{clearEditing();select(null);$('stage').focus()});
const title=p=>p.evaluate(()=>slideTitle(slide()));
const text=s=>({'text/plain':s});
async function exercise(p,ea,name){
  const report=evidence[name]={};
  await p.bringToFront();
  await p.evaluate(async data=>{
    const id=uid();
    project.assets[id]={id,filename:'tracks.svg',mimeType:'image/svg+xml',src:'data:image/svg+xml;base64,'+data,width:220,height:76};
    project.logo={...logoDefaults(),assetId:id,enabled:true,rect:{x:836,y:29,w:78,h:27}};
    project.typography={cjkFont:'sans',latinFont:'sans'};
    project.theme={presetId:'custom',palette:['#1266C2','#007F76','#7A53BE','#E98125','#E34E63','#137DA1']};
    project.footer={...project.footer,text:'CEE  /  径迹重建与性能研究',pageNumberFormat:'number-total',hideOnCover:false};
    project.progressBar={...progressDefaults(),enabled:true,slot:0};
  },dataPNG('tracks.svg'));
  await menu(p,'styleSave');
  const newTab=async()=>{await p.keyboard.press('Control+t');await idle(p);await p.waitForFunction(()=>pages.length===1)};
  await newTab();
  const defaults=()=>p.evaluate(()=>[project.theme.palette[0],project.typography?.latinFont,project.footer.text,project.progressBar?.enabled,project.assets[project.logo?.assetId]?.filename]);
  const style=await defaults();
  assert.deepEqual(style,['#1266C2','sans','CEE  /  径迹重建与性能研究',true,'tracks.svg']);
  if(!ea){await p.waitForTimeout(700);await p.reload();await ready(p);await newTab();assert.deepEqual(await defaults(),style)}
  report.template=true;
  const undo=async()=>{await p.keyboard.press('Control+z');await idle(p)};
  await focus(p);
  const stack=await p.evaluate(()=>past.length);
  await paste(p,ea,{},true);
  console.log(name,'file drop',await count(p),await p.textContent('#status'));
  assert.equal(await count(p),3);
  assert.equal(await p.evaluate(()=>past.length),stack+1);
  await undo();assert.equal(await count(p),0);report.multi=true;
  for(const values of [text('方式,计数\n拟合,12'),text('| 方法 | 精度 |\n|---|---:|\n| 时间 | 25 |'),
    {'text/html':'<table><tr><th>项目</th><th>数值</th></tr><tr><td>效率</td><td>95%</td></tr></table>','text/plain':'HTML fallback'},
    text('- 几何对齐\n- 时间校准'),text('样本说明\n核对三维分布')]){
    await focus(p);await paste(p,ea,values);
    assert.equal(await count(p),1);
    const kind=await p.evaluate(()=>selected.blocks.some(b=>b.type==='table')?'table':selected.blocks.some(b=>b.doc?.listType)?'list':'text');
    assert.equal(kind,values['text/html']||values['text/plain'].includes(',')||values['text/plain'].includes('|')?'table':values['text/plain'][0]==='-'?'list':'text');
    await undo();assert.equal(await count(p),0);
  }
  report.formats=5;
  await p.evaluate(()=>{
    project.meta.title='CEE  /  径迹重建与性能研究';
    slide().elements[0].doc=rich('如何从击中点重建粒子径迹？');
    slide().notes='先说明局部击中点如何形成径迹种子，再解释残差与拟合优度的关系。表格列出设计目标。';
    paint(current);
  });
  await focus(p);await paste(p,ea,{'image/png':dataPNG('image2.png')});
  assert.equal(await count(p),1);
  const old=await p.evaluate(()=>{const img=selected.blocks.find(b=>b.type==='image');select(img);return img.imageAssetId});
  await paste(p,ea,{'image/png':dataPNG('image3.png')});
  assert.equal(await count(p),1);assert.notEqual(await p.evaluate(()=>selected.imageAssetId),old);
  await undo();report.replace=true;
  await focus(p);await paste(p,ea,text('性能目标\t阈值\n动量分辨率\t5%\n重建效率\t> 90%\n双径迹分辨能力\t< 3 cm\n联合重建残差\t< 300 μm'));
  await paste(p,ea,text('$$\\chi^2=\\sum_{i=1}^{N}\\frac{r_i^2}{\\sigma_i^2}$$'));
  assert.equal(await count(p),3);assert.equal(await p.locator('#deck .active .katex').count(),1);
  await p.evaluate(()=>{
    const [a,b,c]=Object.values(slide().cards);
    for(const [card,t] of [[a,'配对相邻探测层'],[b,'重建性能目标'],[c,'最小化拟合残差']])card.title.doc=rich(t);
    a.blocks.at(-1).doc=rich('用相邻探测层的击中点构建元胞。');
    c.blocks.at(-1).doc.blocks[1]=rich('按测量误差对各击中点的残差加权。').blocks[0];
    paint(current);select(null);
  });
  await ready(p);await p.waitForTimeout(320);
  if(ea)await p.screenshot({path:join(art,'smart_paste.png'),scale:'css'});
  await p.evaluate(()=>{
    const s=createSlide('four-metrics');
    s.notes='这里使用 CEE 示例中的重建目标。重建效率描述可重建径迹中成功重建的比例，双径迹分辨能力描述可分开的最小间距。';
    s.elements[0].doc=rich('径迹重建的四项性能目标');
    s.elements[1].doc=rich('比较动量测量、重建效率、相邻径迹分离与联合拟合。');
    const labels=Object.values(migrate(sample).slides[2].cards);
    Object.values(s.cards).forEach((c,i)=>c.blocks.forEach((b,j)=>{
      b.doc=rich(plain(labels[i].blocks[j].doc));
      if(b.kind==='body')b.doc={blocks:[
        ['动量测量精度','统计重建径迹','分辨相邻径迹','联合拟合残差'][i],
        ['随粒子动量而变','匹配真实径迹','区分近邻信号','连接不同探测区'][i],
        ['比较重建值与真值','计算匹配比例','检查径迹间距','比较外推与测量'][i]
      ].slice(0,i===1?3:2).map(t=>rich(t).blocks[0])};
    }));
    Bento.enableFonts(s);project.slides.push(s);current=1;redraw();
  });
  await ready(p);
  const pts=await p.evaluate(()=>{AutoFit.flush();return Object.values(slide().cards).map(c=>parseFloat(nodeEl(c.blocks.at(-1)).style.fontSize))});
  console.log('group',pts);assert.equal(new Set(pts).size,1);assert(pts[0]<15.5&&pts[0]>=11);report.group=pts;
  await p.evaluate(()=>{
    const s=createSlide('three-column-cards');
    s.elements[0].doc=rich('从元胞连接到候选径迹');
    s.elements[1].doc=rich('逐层检查候选点的几何关系，最后用拟合残差筛选。');
    s.notes='观察三幅图中候选连线的变化。依次说明配对、连接与拟合，最后回到第一张的筛选条件。';
    Bento.setHeader(s,'footer',false);
    project.slides.push(s);current=2;redraw();
  });
  const figure=await p.evaluate(async()=>{
    const src=migrate(sample);await host.hydrate(src);
    for(const [i,c] of Object.values(slide().cards).entries()){
      const a=src.assets['cee-4-'+(i+1)];project.assets[a.id]={...a,src:host.source(a)};
      c.blocks.find(b=>b.type==='image').imageAssetId=a.id;
      for(const b of c.blocks){
        if(b.kind==='title')b.doc=rich(['配对相邻层','连接元胞','筛选候选径迹'][i]);
        if(b.kind==='step')b.doc=rich('0'+(i+1));
        if(b.kind==='body')b.doc=rich(['用角度约束去除明显不相容的组合。','沿探测层寻找共用击中点的元胞。','通过卡尔曼滤波更新径迹参数。'][i]);
      }
    }
    paint(current);return Object.values(slide().cards).length;
  });assert.equal(figure,3);
  await ready(p);await p.waitForTimeout(300);
  const grip=await p.locator('#deck .active .pill.inner').first().boundingBox();
  const x=grip.x+grip.width/2,y=grip.y+grip.height/2;
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y+9,{steps:6});await p.mouse.up();
  assert(await p.evaluate(()=>Object.values(slide().cards)[0].contentTree.autoLayout===false));
  await p.evaluate(()=>go(0));await ready(p);
  if(ea){
    await write(p,ea,demo,true);
    await p.evaluate(async()=>{const undo=[];slide().notes='很长的一段备注。'.repeat(150);project.slides[2].notes=slide().notes;
      try{await prepareHandout(undo);if([...document.querySelectorAll('.paperA4')].some(k=>!k.childElementCount)||document.querySelector('.handoutFrame .sheet').offsetHeight!==720)throw Error('long notes')}finally{undo.forEach(f=>f())}});
  }else{
    await p.evaluate(()=>{window.print=()=>{window.countPrinted=document.querySelectorAll('.handoutFrame .sheet').length}});
    await menu(p,'handout');assert.equal(await p.evaluate(()=>window.countPrinted),3);
    await menu(p,'styleReset');await newTab();assert.notDeepEqual(await defaults(),style);
  }
  console.log(name,report);
}

(async()=>{
  if(process.argv.includes('--system-clipboard')){
    if(!process.argv.includes('--resume')){
      await desktop(resolve('artifacts/cee_demo.noteslide'),(p,ea)=>pdf(p,ea,join(art,'cee_v4_compat.pdf')));
      await desktop(join(out,'inputs/m5_showcase.noteslide'),async(p,ea)=>{await p.click('#pdfBackup');await pdf(p,ea,join(out,'legacy.pdf'))});
      await desktop(null,(p,ea)=>exercise(p,ea,'desktop'));
    }
    await desktop(demo,async(p,ea)=>{
      assert.equal(await p.evaluate(()=>pages.length),3);
      await pdf(p,ea,join(art,'m7_v3_showcase.pdf'));
      await pdf(p,ea,join(art,'m7_v3_handout.pdf'),true);
      await p.keyboard.press('Control+t');await idle(p);
      assert.equal(await p.evaluate(()=>project.theme.palette[0]),'#1266C2');
      await menu(p,'styleReset');
      await p.keyboard.press('Control+t');await idle(p);assert.notEqual(await p.evaluate(()=>project.theme.palette[0]),'#1266C2');
      evidence.reopened=true;
    });
  }
  if(!process.argv.includes('--desktop'))for(const name of ['chrome','msedge']){
    const browser=await chromium.launch({channel:name});
    try{
      const p=await browser.newPage({offline:true,viewport:{width:1600,height:980}});
      watch(p);await p.goto(pathToFileURL(resolve('dist/index.html')).href);await ready(p);
      await exercise(p,null,name);
    }finally{await browser.close()}
  }
  assert.deepEqual([...errors,...external],[]);
  fs.writeFileSync(join(out,'m7.json'),JSON.stringify({evidence,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
