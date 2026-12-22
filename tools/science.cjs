'use strict';
const {desktop,active,ready,watch,errors,external}=require('./verify.cjs');
const {chromium}=require('playwright'),{resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),fs=require('node:fs');
const evidence={};
async function drag(p,r,x,y,dx,dy){
  await p.mouse.move(r.x+r.width*x,r.y+r.height*y);
  await p.mouse.down();await p.mouse.move(r.x+r.width*x+dx,r.y+r.height*y+dy,{steps:7});await p.mouse.up();
}
async function projection(p,mode){
  const result=await p.evaluate(()=>{
    const area=pages[current].querySelector('.slot');
    const model=byCard(area),a=project.assets[model.imageAssetId];
    const img=area.querySelector('img').getBoundingClientRect();
    // Independently recover the rendered original from native image bounds.
    const scale=Math.min(img.width/a.width,img.height/a.height);
    const w=a.width*scale,h=a.height*scale,x=img.left+(img.width-w)/2,y=img.top+(img.height-h)/2;
    const errors=[];
    for(const item of model.annotations){
      const el=area.querySelector('g[data-id="'+item.id+'"]');
      const point=(node,px,py,u,v)=>{
        const p=new DOMPoint(px,py).matrixTransform(node.getScreenCTM());
        errors.push(Math.hypot(p.x-(x+u*w),p.y-(y+v*h)));
      };
      if(item.type==='rect'){
        const r=el.querySelector('rect');
        point(r,r.x.baseVal.value,r.y.baseVal.value,item.x,item.y);
        point(r,r.x.baseVal.value+r.width.baseVal.value,r.y.baseVal.value+r.height.baseVal.value,item.x+item.w,item.y+item.h);
      }
      if(item.type==='arrow'){
        const r=el.querySelector('line'),tip=el.querySelector('polygon').points[0];
        point(r,r.x1.baseVal.value,r.y1.baseVal.value,item.x1,item.y1);
        point(r,tip.x,tip.y,item.x2,item.y2);
      }
      if(item.type==='label'){
        const r=el.querySelector('text');
        point(r,r.x.baseVal[0].value,r.y.baseVal[0].value-item.fontSizePt*.34,item.x,item.y);
      }
    }
    return errors;
  });
  assert.equal(result.length,5);
  assert(Math.max(...result)<.08,mode+' '+result);
  return Math.max(...result);
}
async function paste(p,text){
  await p.evaluate(text=>{
    const data=new DataTransfer();data.setData('text/plain',text);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  },text);
}
async function exercise(p,name){
  const measured=evidence[name]={};
  await p.bringToFront();await p.evaluate(()=>go(6));
  const slot=p.locator(active+'.slot').first();
  await slot.click();await p.click('#annotate');
  const overlay=active+'.annotating .annotationLayer';
  const area=await p.locator(overlay).boundingBox();
  await p.click('#annoFill');await drag(p,area,.15,.18,.2*area.width,.2*area.height);
  await p.click('[data-tool=arrow]');
  await drag(p,area,.46,.27,.15*area.width,.28*area.height);
  const end=await p.locator(overlay+' [data-end="2"]').boundingBox();
  await drag(p,end,.5,.5,15,-6);
  await p.click('[data-tool=label]');await p.fill('#annoLabel','73.6 ps');
  await p.mouse.click(area.x+area.width*.5,area.y+area.height*.72);
  assert.equal(await p.locator(overlay+' g').count(),3);
  await p.locator(overlay+' text').click();
  await p.keyboard.press('Delete');assert.equal(await p.locator(overlay+' g').count(),2);
  await p.keyboard.press('Control+z');
  measured.original=await projection(p,'original');
  const item=()=>p.evaluate(()=>byCard(pages[current].querySelector('.slot')).annotations);
  const before=await item();
  assert.equal(before[2].text,'73.6 ps');
  assert(before[1].x2>.61);
  const grip=p.locator(active+'.pill.row:not(.inner)').first();
  const pin=await grip.boundingBox(),x=pin.x+pin.width/2,y=pin.y+pin.height/2;
  const firstWidth=(await slot.boundingBox()).width;
  const probe=await grip.evaluate((el,[x,y])=>[document.elementFromPoint(x,y)?.closest('.pill')===el,document.elementFromPoint(x,y)?.className,document.hasFocus()],[x,y]);
  console.log('Hit test',name,probe,pin);
  assert(probe[0],JSON.stringify(probe));
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+28,y,{steps:6});
  await p.waitForFunction(()=>dragging);
  assert(Math.abs((await slot.boundingBox()).width-firstWidth)>15);
  measured.drag=await projection(p,'drag');await p.mouse.up();
  measured.resized=await projection(p,'resized');
  await slot.click();await p.click('#startCrop');
  await drag(p,await p.locator('.cutting [data-dir=nw]').boundingBox(),.5,.5,26,17);
  await p.click('#applyCrop');
  assert(await p.evaluate(()=>byCard(pages[current].querySelector('.slot')).imageCrop?.left>0));
  measured.crop=await projection(p,'crop');
  await slot.click();
  await p.evaluate(()=>setZoom(byCard(pages[current].querySelector('.slot')),1.4));
  await p.keyboard.down('Space');
  assert(await p.evaluate(()=>spaceDown&&selected===byCard(pages[current].querySelector('.slot'))),'Space pan not armed');
  await drag(p,await slot.boundingBox(),.5,.5,15,-12);await p.keyboard.up('Space');
  assert(await p.evaluate(()=>Math.abs(byCard(pages[current].querySelector('.slot')).imageTransform.offsetX)>0));
  measured.zoomPan=await projection(p,'zoomPan');
  assert.deepEqual(await item(),before);
  await p.click('#newPage');await p.click('[data-layout=blank]');
  await p.click('#addCard');await p.click('[data-preset="10"]');
  await p.click(active+'.cell');
  await paste(p,'Device,Time,Value\r\n"A, fast","new\nline","4""2"\r\n');
  assert.deepEqual(await p.evaluate(()=>selected.rows.map(r=>r.map(plain))),[['Device','Time','Value'],['A, fast','new\nline','4"2']]);
  assert(await p.evaluate(()=>!parseTableText('A,B\nC')&&!parseTableText('A,B')));
  await p.keyboard.press('Control+z');
  await p.click(active+'.cell');
  await paste(p,'Energy\tTime\tCount\nA\t73.6 ps\t100\nB\t99\t200\n');
  const text=()=>p.evaluate(()=>selected.rows.map(r=>r.map(plain)));
  assert.deepEqual(await text(),[['Energy','Time','Count'],['A','73.6 ps','100'],['B','99','200']]);
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(()=>editing.dataset.col),'1');
  await p.keyboard.press('Shift+Tab');
  assert.equal(await p.evaluate(()=>editing.dataset.col),'0');
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(()=>editing.dataset.row),'1');
  await p.keyboard.press('Alt+=');
  await p.fill('#latex','\\alpha');await p.click('#saveMath');assert.equal(await p.locator(active+'.cell .katex').count(),1);
  await p.click(active+'.cell[data-row="1"][data-col="1"]');
  await p.keyboard.press('Control+a');await p.click('#textColor');await p.click('#textPalette [data-color="#C62828"]');
  assert.equal(await p.locator(active+'.cell [data-color="#C62828"]').count(),1);
  await p.click(active+'[data-action=addRow]');assert.equal((await text()).length,4);
  await p.click(active+'[data-action=delRow]');assert.equal((await text()).length,3);
  await p.click(active+'[data-action=addCol]');assert.equal((await text())[0].length,4);
  await p.click(active+'[data-action=delCol]');assert.equal((await text())[0].length,3);
  await drag(p,await p.locator(active+'.tableGrip').first().boundingBox(),.5,.5,40,0);
  assert(await p.evaluate(()=>selected.colWeights[0]>selected.colWeights[1]));
  await p.click('#addCard');await p.click('[data-preset="9"]');
  await paste(p,'| Name | Value |\n|:---|---:|\n| Peak | 7.3 |');
  await p.waitForFunction(()=>selected?.type==='card'&&selected.blocks.some(n=>n.type==='table'));
  await p.evaluate(()=>select(selected.blocks.find(n=>n.type==='table')));
  assert.deepEqual(await text(),[['Name','Value'],['Peak','7.3']]);
  assert.deepEqual(await p.evaluate(()=>selected.colAligns),['left','right']);
  assert(await p.evaluate(async()=>{
    const {doc}=await archive.open(archive.pack());
    const tables=allCards(doc.slides[current]).filter(b=>b.type==='table');
    const image=allCards(doc.slides[6]).find(b=>b.annotations);
    return image.annotations.length===3&&tables.length===2&&tables[0].rows[1][0].blocks[0].runs[0].latex==='\\alpha';
  }));
  console.log(name,measured,'3 shapes, endpoint, delete/undo, table TSV + CSV + Markdown, keyboard, rich text, widths, archive passed');
}
async function main(){
  for(const channel of ['chrome','msedge']){
    const b=await chromium.launch({channel});
    try{
      const p=await b.newPage({offline:true,viewport:{width:1600,height:980}});
      watch(p);await p.goto(pathToFileURL(resolve('dist/index.html')).href);await ready(p);
      await exercise(p,channel);
    }finally{await b.close()}
  }
  await desktop(null,p=>exercise(p,'electron'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  fs.writeFileSync('output/m7/science.json',JSON.stringify({evidence,errors,external},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
