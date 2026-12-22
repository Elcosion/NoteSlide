'use strict';
const {desktop,errors,external,destination,write,active}=require('./verify.cjs');
const {join,resolve}=require('node:path');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const out=resolve('output/m7/logo');
fs.mkdirSync(out,{recursive:true});
const pdf=join(out,'logo.pdf'),file=join(out,'logo.noteslide');

async function drag(p,selector,dx,dy){
  const r=await p.locator(active+selector).boundingBox();
  assert(r,selector);
  const x=r.x+r.width/2,y=r.y+r.height/2;
  await p.mouse.move(x,y);await p.mouse.down();
  await p.mouse.move(x+dx,y+dy,{steps:6});await p.mouse.up();
}
async function tint(p){
  await p.evaluate(()=>go(5));
  await p.locator(active+'.card .field').first().click();
  await p.keyboard.press('Control+a');
  await p.keyboard.insertText('ABCD');
  const runs=()=>p.evaluate(()=>docOf(editing).blocks[0].runs.map(r=>[r.text,r.color||'']));
  await p.keyboard.press('Shift+ArrowLeft');
  await p.keyboard.press('Shift+ArrowLeft');
  await p.click('#textColor');
  assert.equal(await p.locator('#textPalette .textSwatches button').count(),17);
  await p.click('#textPalette [data-color="#C62828"]');
  assert.deepEqual(await runs(),[['AB',''],['CD','#C62828']]);
  await p.click('#textColor');await p.fill('#textHex','#FFFFFE');
  assert((await p.textContent('#textWarning')).includes('偏浅'));
  await p.fill('#textHex','047c9a');
  await p.press('#textHex','Enter');
  assert.deepEqual(await runs(),[['AB',''],['CD','#047C9A']]);
  await p.click('#textColor');await p.click('#textFollow');
  assert.deepEqual(await runs(),[['AB',''],['CD','accent']]);
  await p.evaluate(()=>applyColor('#773311'));
  assert.equal(await p.evaluate(()=>getComputedStyle(editing.querySelector('.accent')).color),'rgb(119, 51, 17)');
  await p.click('#textColor');await p.click('#textReset');
  assert.deepEqual(await runs(),[['ABCD','']]);
  await p.keyboard.press('Control+z');
  assert.deepEqual(await runs(),[['AB',''],['CD','accent']]);
  await p.keyboard.press('ArrowRight');
  await p.click('#textColor');await p.click('#textPalette [data-color="#6D28D9"]');
  assert.deepEqual(await runs(),[['ABCD','#6D28D9']]);
  await p.keyboard.insertText('E');
  assert.deepEqual(await runs(),[['ABCDE','#6D28D9']]);
  console.log('Text palette, selection, dynamic accent, HEX warning, reset, undo and typing passed');
}
async function logo(p,ea){
  await p.evaluate(()=>go(8));
  await p.click('#newPage');await p.click('[data-layout="thank-you-minimal"]');
  await p.click('#logoPanel summary');
  const png=Buffer.from(await p.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=324;canvas.height=102;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#2852bd';ctx.fillRect(0,0,98,102);
    ctx.fillStyle='#16a373';ctx.fillRect(116,0,208,102);
    return canvas.toDataURL().split(',')[1];
  }),'base64');
  fs.writeFileSync(join(out,'mark.png'),png);
  await p.setInputFiles('#logoFile',{name:'mark.png',mimeType:'image/png',buffer:png});
  const amount=()=>p.locator('#deck .pageLogo').count();
  await p.waitForFunction(()=>project.logo?.assetId);
  await p.evaluate(()=>completeDeck());
  assert.equal(await amount(),10);
  for(const [selector,n] of [['#showOnCover',9],['#showOnContent',2],['#showOnThankYou',9],['#hideLogo',9]]){
    await p.click(selector); assert.equal(await amount(),n);
    await p.click(selector); assert.equal(await amount(),10);
  }
  const pos=()=>p.evaluate(()=>project.logo.rect);
  await drag(p,'.pageLogo',-180,55);
  const start=await pos();
  assert(start.x<812&&start.y>18);
  assert.equal(await p.locator(active+'.logoCorner:visible').count(),4);
  for(const corner of ['nw','ne','sw','se']){
    await drag(p,'.logoCorner[data-corner='+corner+']',corner.endsWith('w')?-14:14,0);
    const r=await pos();
    assert(r.w>start.w&&Math.abs(r.w/r.h-324/102)<1e-6);
    await p.keyboard.press('Control+z');assert.deepEqual(await pos(),start);
    await p.click(active+'.pageLogo');
  }
  await p.click('#resetLogo');assert.deepEqual(await pos(),{x:812,y:18,w:108,h:34});
  await p.click('#removeLogo');assert.equal(await amount(),0);
  await p.keyboard.press('Control+z');await p.evaluate(()=>completeDeck());assert.equal(await amount(),10);
  await p.locator('#logoOpacity').press('ArrowLeft');
  assert(await p.evaluate(()=>project.logo.opacity===.99&&[...$('deck').querySelectorAll('.pageLogo img')].every(n=>n.style.opacity==='0.99')));
  await p.locator('#logoOpacity').press('End');
  await p.evaluate(()=>go(2));await p.click('#hideLogo');assert.equal(await amount(),9);
  await write(p,ea,file,true);
  console.log('Logo flags, position, 4 corners, opacity, reset and undo passed');
}
async function main(){
  await desktop(null,async(p,ea)=>{await tint(p);await logo(p,ea)});
  await desktop(file,async(p,ea)=>{
    const stats=await p.evaluate(()=>({
      n:$('deck').querySelectorAll('.pageLogo').length,hidden:project.slides[2].hideLogo,
      color:pages[5].querySelector('.card .field .run').dataset.color,
      clear:![...$('deck').querySelectorAll('.outside,.overflow')].length,
      original:project.assets[project.logo.assetId].src.split(',')[1]
    }));
    assert.deepEqual(stats,{n:9,hidden:true,color:'#6D28D9',clear:true,original:fs.readFileSync(join(out,'mark.png')).toString('base64')});
    await destination(ea,pdf);
    await p.click('#export');
    await p.waitForFunction(()=>$('status').textContent==='PDF 已保存。',null,{timeout:25000});
    assert(fs.existsSync(pdf));
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const py=process.env.PYTHON||join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe');
  execFileSync(py,['-c',String.raw`
import sys,pypdf
from PIL import Image
doc=pypdf.PdfReader(sys.argv[1])
original=Image.open(sys.argv[2]).convert('RGBA')
matches=0
for index,page in enumerate(doc.pages):
    objs=page['/Resources'].get('/XObject',{})
    logos=[]
    for ref in objs.values():
        obj=ref.get_object()
        if obj.get('/Width')==324 and obj.get('/Height')==102:
            logos.append(obj)
    assert len(logos)==int(index!=2), (index,len(logos))
    if not logos:
        continue
    obj=logos[0]
    assert obj['/Filter']=='/FlateDecode'
    rgb=Image.frombytes('RGB',original.size,obj.get_data())
    alpha=obj['/SMask'].get_data()
    assert alpha==original.getchannel('A').tobytes()
    # Skia extends neighboring colors into the fully transparent edge pixels.
    # Verify every alpha byte above and every premultiplied RGB value here.
    rgb.putalpha(Image.frombytes('L',original.size,alpha))
    assert rgb.convert('RGBa').tobytes()==original.convert('RGBa').tobytes()
    matches+=1
assert len(doc.pages)==10 and matches==9
print('Reopened 10 pages, PNG premultiplied RGB and alpha 9/9 exact, hidden page clear, zero errors or external requests')
`,pdf,join(out,'mark.png')],{stdio:'inherit'});
}
main().catch(e=>{console.error(e);process.exitCode=1});
