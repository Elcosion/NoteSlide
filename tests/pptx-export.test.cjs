'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {join}=require('node:path');
const fflate=require('../src/vendor/fflate.js');
const sandbox={console,fflate,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,setTimeout,clearTimeout,Promise};
sandbox.window=sandbox.self=sandbox;
const src=['vendor/pptxgen.bundle.js','render/media.js','render/typography.js','render/powerpoint.js']
  .map(file=>fs.readFileSync(join(__dirname,'../src',file),'utf8')).join('\n;\n');
const {PptxGenJS,PowerPointExport}=vm.runInNewContext(src+'\n;({PptxGenJS,PowerPointExport})',sandbox);
test('PPTX crop and zoom intersect the slot without distorting the source',()=>{
  const box={x:1,y:1,w:6,h:6},asset={width:800,height:400};
  const a=PowerPointExport.place(box,asset,{});
  assert.deepEqual({...a.visible},{x:1,y:2.5,w:6,h:3});
  const b=PowerPointExport.place(box,asset,{imageCrop:{left:.25,right:.25,top:0,bottom:0},
    imageTransform:{zoom:2,offsetX:25,offsetY:-25}});
  assert.deepEqual({...b.crop},{left:200,top:0,width:400,height:400});
  assert.deepEqual({...b.visible},box);
  assert.equal(b.dx,-1.5);
  assert.equal(b.dy,-4.5);
});
test('offline PowerPoint package preserves notes, theme fonts, six accents and merged native cells',async()=>{
  const pptx=new PptxGenJS(),slide=pptx.addSlide();
  slide.addNotes('Synthetic speaker notes');
  slide.addTable([[{text:'Merged',options:{rowspan:2,colspan:2,fill:{color:'113355'}}},'A'],['B']],
    {autoPage:false,colW:[1,1,1],rowH:.5,x:0,y:0,w:3,h:1});
  const palette=['#112233','#BB3322','#FFEEDD','#223344','#883355','#5522FF'];
  const project={theme:{palette},typography:{cjkFont:'serif',latinFont:'mono'}};
  const bytes=await PowerPointExport.packageDeck(pptx,project,'111113');
  const files=fflate.unzipSync(bytes);
  const read=path=>new TextDecoder().decode(files['ppt/'+path+'.xml']);
  const theme=read('theme/theme1');
  palette.forEach((color,i)=>assert.ok(theme.includes('<a:accent'+(i+1)+'><a:srgbClr val="'+color.slice(1)+'"')));
  assert.match(theme,/<a:ea typeface="SimSun"/);
  assert.match(theme,/<a:latin typeface="Consolas"/);
  assert.match(read('slideMasters/slideMaster1'),/<p:bg><p:bgPr><a:solidFill><a:srgbClr val="111113"/);
  assert.match(read('notesSlides/notesSlide1'),/Synthetic speaker notes/);
  const table=read('slides/slide1');
  assert.match(table,/<a:tbl>/);
  assert.match(table,/rowSpan="2"/);
  assert.match(table,/gridSpan="2"/);
  assert.match(table,/hMerge="1"/);
  assert.match(table,/vMerge="1"/);
  assert.equal((table.match(/<a:tc[ >]/g)||[]).length,6);
  assert.match(table,/113355/);
});
