'use strict';
// Additional focus cases run on an isolated copy in memory. No system clipboard writes.
const {desktop,ready,destination,watch,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const demo=path.resolve('artifacts/m7/m7_v3_showcase.noteslide');
async function exercise(p,ea,name){
  await p.evaluate(()=>go(0));
  const output=path.resolve('output/m7/long-'+name+'.pdf');
  await p.evaluate(()=>{
    project.slides[0].notes=Array.from({length:125},(_,i)=>'段落'+(i+1)+'  验证中文长备注连续分页。').join('\n');
    project.slides[1].notes='';
    project.slides[2].isBackup=true;
  });
  if(ea){
    await destination(ea,output);await p.evaluate(()=>printSlides(true,true));
  }else{
    await p.evaluate(async()=>{window.rollback=[];await prepareHandout(window.rollback)});
    await p.pdf({path:output,printBackground:true,preferCSSPageSize:true});
    await p.evaluate(()=>window.rollback.forEach(f=>f()));
  }
  assert(fs.statSync(output).size>50000);
  const test=await p.evaluate(async data=>{
    const [a,b,c]=Object.values(slide().cards);
    const image=a.blocks.find(n=>n.type==='image');
    const body=card=>card.blocks.find(n=>n.kind==='body'||n.kind==='caption');
    const original=image.imageAssetId;
    const paste=async content=>{
      const dt=new DataTransfer();
      if(content)dt.setData('text/plain',content);
      else dt.items.add(new File([Uint8Array.fromBase64(data)],'plot.png',{type:'image/png'}));
      document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
      while(pending.size)await new Promise(resolve=>setTimeout(resolve,20));
    };
    const focus=b=>{const el=nodeEl(b);el.focus();if(editing!==el)throw Error('focus '+b.kind)};
    focus(body(a));await paste('plain $x$');
    const plainText=plain(body(a).doc).includes('plain $x$');
    await paste();
    const replaced=image.imageAssetId!==original;
    focus(body(c));await paste();
    const inserted=c.blocks.some(n=>n.type==='image'&&n.imageAssetId);
    const cell=nodeEl(b.blocks.find(n=>n.type==='table')).querySelector('.cell');
    cell.focus();await paste('甲\t乙\n一\t二');
    const table=b.blocks.find(n=>n.type==='table'),filled=plain(table.rows[1][1])==='二';
    return {plainText,replaced,inserted,filled,total:Object.keys(slide().cards).length};
  },fs.readFileSync('src/assets/image4.png').toString('base64'));
  console.log(name,test);
  assert.deepEqual(test,{plainText:true,replaced:true,inserted:true,filled:true,total:3});
}
(async()=>{
  await desktop(demo,(p,ea)=>exercise(p,ea,'desktop'));
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true});watch(p);
      await p.goto(pathToFileURL(path.resolve('dist/index.html')).href);await ready(p);
      await p.evaluate(async data=>{
        ({doc:project}=await archive.open(Uint8Array.fromBase64(data)));
        current=0;redraw();
      },fs.readFileSync(demo).toString('base64'));
      await ready(p);
      await exercise(p,null,channel);
    }finally{await b.close()}
  }
  assert.deepEqual([...errors,...external],[]);
})().catch(e=>{console.error(e);process.exitCode=1});
