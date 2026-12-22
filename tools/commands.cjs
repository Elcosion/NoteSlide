'use strict';
const {desktop,ready,watch,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const results={};
async function exercise(p,name){
  const key=k=>p.keyboard.press(k),ev=fn=>p.evaluate(fn);
  await ready(p);
  const run=async q=>{
    await key('Control+k');await p.fill('#commands input',q);
    const first=await p.locator('#commands [aria-selected=true] span').innerText();
    await key('Enter');await p.waitForSelector('#commands',{state:'hidden'});
    return first;
  };
  console.log(name);
  await ev(()=>go(1));
  await key('Control+k');
  const groups=await ev(()=>[...$('commands').querySelectorAll('small')].reduce((out,e)=>({...out,[e.textContent]:(out[e.textContent]||0)+1}),{}));
  assert.deepEqual([groups.新建页面,groups.添加便签,groups.切换配色,groups.插入符号,groups.跳转到页面],[13,11,6,88,9]);
  await key('ArrowDown');assert.equal(await ev(()=>$('command-1').getAttribute('aria-selected')),'true');
  await key('ArrowUp');await key('Escape');
  await run('6');assert.equal(await ev(()=>current),5);
  const cards=p.locator('#deck .active .card');
  for(let i=0;i<2;i++)await cards.nth(i).click({position:{x:22,y:5},modifiers:['Control']});
  await run('设为同步');assert.equal(await p.locator('#deck .active .syncLink').count(),2);
  await p.click('#swatches button:nth-child(4)');assert.equal(await ev(()=>new Set(targets().map(colorOf)).size),1);
  await run('取消同步');assert.equal(await p.locator('#deck .active .syncLink').count(),0);
  await run('左置页眉');assert.equal(await ev(()=>Bento.header(slide()).placement),'left');
  await run('隐藏副标题');assert(!await ev(()=>Bento.header(slide()).subtitle));
  await run('主顶点');assert.equal(await ev(()=>current),4);
  const field=p.locator('#deck .active .field').first();
  await field.click();await key('End');await run('sigma');
  assert((await field.innerText()).endsWith('σ'));
  await p.click('#search');await p.fill('#commands input','正负');await key('Enter');
  assert((await field.innerText()).endsWith('σ±'));
  await run('sunset');assert.equal(await ev(()=>project.theme.presetId),'sunset');
  await run('zjgd');assert.equal(await ev(()=>slide().sourceTemplate),'section-divider');
  await run('blank');assert.equal(await ev(()=>slide().sourceTemplate),'blank');
  await run('table');assert.equal(await p.locator('#deck .active .dataTable').count(),1);
  await p.click('#search');await p.fill('#commands input','png');assert.equal(await p.locator('#commands button').count(),2);
  await key('Escape');
  const icon=await ev(()=>document.querySelector('link[rel=icon]').href.startsWith('data:image/svg+xml'));
  assert(icon);
  console.log(name,groups,icon);results[name]={groups,icon};
}
(async()=>{
  await desktop(null,p=>exercise(p,'desktop'));
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({viewport:{width:1600,height:980},offline:true});
      watch(p);await p.goto(require('node:url').pathToFileURL('dist/index.html').href);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  assert.deepEqual([...errors,...external],[]);
  fs.writeFileSync('output/m7/commands.json',JSON.stringify({results,errors,external},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
