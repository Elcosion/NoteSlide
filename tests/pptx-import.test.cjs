'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const zip=require('../src/vendor/fflate.js');
const ctx=vm.createContext({TextDecoder,crypto,structuredClone});
for(const name of ['core/pptx-importer','core/table-merge','core/schema','core/table-layout','core/sync','core/bento','core/layouts','core/migrate','core/ai-compiler','render/table','ui/presets','ui/colors'])
  vm.runInContext(fs.readFileSync('src/'+name+'.js','utf8'),ctx,{filename:name});
const {PptxImporter,makeTable,makeBlock,makePaper,presets,plain,Bento}=vm.runInContext('({PptxImporter,makeTable,makeBlock,makePaper,presets,plain,Bento})',ctx);
const rich='<a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="1650" b="1" i="1"><a:solidFill><a:srgbClr val="0B65CA"/></a:solidFill></a:rPr><a:t>Text &amp; $A$ &#x3B1;</a:t></a:r></a:p>';
const frame='<a:xfrm><a:off x="100" y="150"/><a:ext cx="300" cy="210"/></a:xfrm>';
const pic='<p:pic><p:blipFill><a:blip r:embed="p"/><a:srcRect l="10000"/></p:blipFill><p:spPr>'+frame+'</p:spPr></p:pic>';
const text='<p:sp><p:spPr>'+frame+'</p:spPr><p:txBody>'+rich+'</p:txBody></p:sp>';
const title='<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Results</a:t></a:r></a:p></p:txBody></p:sp>';
const table='<p:graphicFrame><a:tbl><a:tblPr firstRow="1"/><a:tblGrid><a:gridCol w="120"/><a:gridCol w="80"/></a:tblGrid><a:tr><a:tc gridSpan="2"><a:txBody>'+rich+'</a:txBody></a:tc><a:tc hMerge="1"/></a:tr></a:tbl></p:graphicFrame>';
function read(shapes,mode='bento',rel='../media/test.png',show='1'){
  const parts={
    'presentation.xml':'<p:presentation><p:sldIdLst><p:sldId id="17" r:id="r"/></p:sldIdLst><p:sldSz cx="960" cy="540"/></p:presentation>',
    '_rels/presentation.xml.rels':'<Relationships><Relationship Id="r" Target="slides/slide7.xml"/></Relationships>',
    'slides/slide1.xml':'<p:sld/>',
    'slides/slide7.xml':'<p:sld show="'+show+'"><p:cSld><p:spTree>'+shapes+'</p:spTree></p:cSld></p:sld>',
    'slides/_rels/slide7.xml.rels':'<Relationships><Relationship Id="p" Target="'+rel+'"/><Relationship Id="n" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    'notesSlides/notesSlide1.xml':'<p:notes><p:spTree>'+text+'</p:spTree></p:notes>',
    'media/test.png':'test'
  };
  const bytes=zip.zipSync(Object.fromEntries(Object.entries(parts).map(([p,v])=>['ppt/'+p,zip.strToU8(v)])));
  const {input,stats}=PptxImporter.parse(bytes,zip,b=>Buffer.from(b).toString('base64'),mode);
  const s=input.slides[0];
  const media=new Map([...(s.cards||[]),...(s.freeElements||[])].filter(c=>c.image).map(c=>[c,{id:crypto.randomUUID(),src:c.url}]));
  const doc=PptxImporter.style(ctx.compileAI(input,{presets,makeTable,makeBlock,makePaper,media}),input);
  const slide=doc.slides[0];
  Bento.revive(Bento.compact(slide));
  return {stats,slide};
}
test('native ignores unlisted parts, maps groups, rich text, table spans, image crops and notes',()=>{
  const group='<p:grpSp><p:grpSpPr><a:xfrm><a:off x="40" y="50"/><a:ext cx="300" cy="200"/><a:chOff x="100" y="150"/><a:chExt cx="600" cy="400"/></a:xfrm></p:grpSpPr>'+text+'</p:grpSp>';
  const {stats,slide}=read(group+pic+table,'native');
  const [field,image,tbl]=slide.freeElements;
  assert.equal(stats.slides,1);assert.equal(stats.images,1);assert.equal(stats.tables,1);
  assert.deepEqual({...field.rect},{x:40,y:50,w:150,h:105});
  assert.equal(field.doc.blocks[0].listType,'bullet');
  assert.deepEqual({...field.doc.blocks[0].runs[0]},{type:'text',text:'Text & $A$ α',color:'#0B65CA',bold:true,italic:true});
  assert.equal(slide.notes,'Text & $A$ α');
  assert.equal(image.imageCrop.left,.1);assert.equal(image.zIndex,1);
  assert.equal(tbl.table.merges[0].colSpan,2);
  assert.equal(plain(tbl.table.rows[0][0]),slide.notes);
});
for(const [count,layout] of [[1,'single-figure-conclusion'],[2,'two-figure-compare'],[4,'four-grid'],[6,'six-grid']])
  test('Bento compiles '+count+' images as '+layout,()=>{
    const {slide}=read(title+pic.repeat(count)+text);
    assert.equal(slide.sourceTemplate,layout);
    assert.equal(plain(slide.elements.find(n=>n.role==='page-title').doc),'Results');
    const blocks=Object.values(slide.cards).flatMap(c=>c.blocks);
    assert.equal(blocks.filter(b=>b.imageAssetId).length,count);
    assert(blocks.some(b=>b.doc&&plain(b.doc)===slide.notes));
  });
test('Bento converts data cells and a three-item list to editable blocks',()=>{
  const {slide}=read(title+table);
  assert.equal(plain(Object.values(slide.cards)[0].blocks.find(b=>b.type==='table').rows[0][0]),slide.notes);
  const items=read(title+text.repeat(3)).slide;
  assert.equal(items.sourceTemplate,'three-column-cards');
  assert.equal(Object.keys(items.cards).length,3);
});
test('unsupported embedded graphics warn, declarations fail, no external loads',()=>{
  const {stats}=read(pic+'<p:graphicFrame><c:chart/></p:graphicFrame>','native','https://invalid.invalid/no.png');
  assert.equal(stats.images,0);assert(stats.warnings.length>=2);
  assert.throws(()=>read('<!ENTITY unsafe "false">'),/实体/);
  assert.throws(()=>read('<p:sp>'),/闭合/);
});
test('one graph chooses a wide or sidebar layout according to aspect ratio and note positions',()=>{
  const below=text.replace('y="150"','y="400"').replace('cy="210"','cy="60"');
  const wide=read(title+pic.replace('cx="300"','cx="740"')+below.repeat(2)).slide;
  assert.equal(wide.sourceTemplate,'wide-figure-two-notes');
  const right=text.replace('x="100"','x="460"');
  const side=read(title+pic+right.repeat(2)).slide;
  assert.equal(side.sourceTemplate,'side-figure-notes');
  for(const page of [wide,side]){
    const all=Object.values(page.cards).flatMap(c=>c.blocks);
    assert.equal(all.filter(b=>b.doc&&plain(b.doc)===page.notes).length,2);
  }
});
test('hidden pages are backups and hidden objects stay out of public content',()=>{
  const hidden=pic.replace('<p:pic>','<p:pic><p:nvPicPr><p:cNvPr hidden="true"/></p:nvPicPr>');
  for(const flag of ['0','false','off']){
    const {slide,stats}=read(text+hidden,'native',undefined,flag);
    assert.equal(slide.isBackup,true);assert.equal(stats.images,0);
  }
});
