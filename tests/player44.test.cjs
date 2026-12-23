'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),fs=require('node:fs');
const {withOutline}=require('../electron/bookmarks');
const path=require('node:path');
const {bindExports}=require('../electron/exports');
const context=vm.createContext({TextEncoder,Uint8Array:{fromBase64:s=>Buffer.from(s,'base64')}});
vm.runInContext(fs.readFileSync('src/core/player.js','utf8'),context);
test('public web player download never borrows a private title or source filename',async()=>{
  const script=fs.readFileSync('src/ui/player-export.js','utf8');
  for(const title of ['PRIVATEX-COVER','PRIVATEX-HIDDEN'])for(const file of ['', 'PRIVATEX-SOURCE.noteslide']){
    const actions={exportPlayer:{},extractAssets:{}},noop=()=>{};
    let job,download;
    const app=vm.createContext({
      Blob,Uint8Array:{fromBase64:noop},$:id=>actions[id],project:{meta:{title},slides:[{}]},
      activeElement:()=>({blur:noop}),clearEditing:noop,closeEfficiency:noop,message:noop,
      host:{hydrate:noop,run:fn=>{job=fn()},exportOptions:noop,sourcePath:()=>file},
      VariantOrder:{indices:()=>[0]},Privacy:{subset:()=>({})},archive:{pack:()=>({toBase64:noop}),open:()=>({doc:{}})},
      PublicCopy:{clean:()=>({})},downloadBlob:(body,name)=>{download={body,name}}
    });
    vm.runInContext(script+'\nstandaloneSlides=()=>"<article>Visible</article>";PlayerExport.bind(null,()=>{});',app);
    actions.exportPlayer.onclick({shiftKey:false});
    await job;
    assert.equal(download.name,'NoteSlide_present.html');
    assert.equal(await download.body.text(),'<article>Visible</article>');
  }
});
test('desktop player uses a neutral default in the dialog and automatic exports, including collisions',async()=>{
  const root=path.resolve('output/v5.0');
  fs.mkdirSync(root,{recursive:true});
  const dir=fs.mkdtempSync(path.join(root,'player-unit-'));
  const handlers={},suggestions=[],client={};
  bindExports({app:{getPath:()=>dir},lookup:(_,file)=>({file}),handle:(key,fn)=>{handlers[key]=fn},
    destination:async(_win,_ext,_label,name)=>{suggestions.push(name)},notify:()=>{}});
  for(const id of ['',path.join(dir,'PRIVATEX-SOURCE.noteslide')]){
    assert.equal(await handlers.player(client,Buffer.from('ignored'),{id,ask:true}),false);
    assert.equal(suggestions.pop(),'NoteSlide_present.html');
    await handlers.player(client,Buffer.from('First'),{id});
    const first=client.lastExport.file;
    assert.equal(path.basename(first),'NoteSlide_present.html');
    await handlers.player(client,Buffer.from('Second'),{id});
    assert.equal(path.basename(client.lastExport.file),'NoteSlide_present (2).html');
    assert.equal(fs.readFileSync(first,'utf8'),'First');
    assert.equal(fs.readFileSync(client.lastExport.file,'utf8'),'Second');
  }
});
test('offline document contains sheets in order and escapes script and style termination',()=>{
  assert.throws(()=>context.playerDocument([],'',''));
  const html=context.playerDocument(['<article>first</article>','<article>second</article>'],'/* </style> */','const s="</script>"');
  assert.ok(html.indexOf('first')<html.indexOf('second'));
  assert.equal(html.match(/<\/script>/gi).length,1);
  assert.equal(html.match(/<\/style>/gi).length,1);
  assert.match(html,/default-src 'none'/);
  assert.doesNotMatch(html,/src="https?:|contenteditable/);
});
test('extract one referenced original, not aliases or unused undo assets, preserve LaTeX, escape CSV',()=>{
  const cell={blocks:[{runs:[{type:'text',text:'=a,"b"'},{type:'math',latex:'x^2'}]}]};
  const table={type:'table',rows:[[cell]]};
  const media={mimeType:'image/png',src:'data:image/png;base64,YWJj'};
  const doc={slides:[{elements:[table],cards:{a:table},freeElements:[{imageAssetId:'i'}]}],assets:{i:media,other:media}};
  const parts=context.collectMaterials(doc,a=>a.src,()=> 'Slide');
  assert.equal(Object.keys(parts).length,4);
  assert.equal(parts['image-001.png'].toString(),'abc');
  assert.equal(new TextDecoder().decode(parts['table-1-1.csv']),'"\'=a,""b""x^2"');
  assert.equal(new TextDecoder().decode(parts['formulas.tex']).match(/x\^2/g).length,1);
});
test('Chromium outline incremental update uses page tree order and nested chapter destinations',()=>{
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [4 0 R 3 0 R] /Count 2 >>','<< /Type /Page >>','<< /Type /Page >>'];
  let input='%PDF-1.7\n',xref='xref\n0 5\n0000000000 65535 f \n';
  objects.forEach((value,i)=>{
    xref+=String(input.length).padStart(10,'0')+' 00000 n \n';
    input+=(i+1)+' 0 obj\n'+value+'\nendobj\n';
  });
  const pdf=Buffer.from(input+xref+'trailer\n<< /Root 1 0 R /Size 5 >>\nstartxref\n'+input.length+'\n%%EOF');
  const out=withOutline(pdf,[{title:'章',section:true},{title:'页'}]);
  assert.deepEqual(out.subarray(0,pdf.length),pdf);
  const appended=out.subarray(pdf.length).toString();
  assert.match(appended,/feff7ae0> \/Parent 5 0 R \/Dest \[4 0 R \/Fit\] \/First 7 0 R/);
  assert.match(appended,/feff9875> \/Parent 6 0 R \/Dest \[3 0 R \/Fit\]/);
  assert.throws(()=>withOutline(pdf,[{title:'mismatch'}]));
});
