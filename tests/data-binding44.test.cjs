'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const zip=require('../src/vendor/fflate.js');
const D=vm.runInNewContext(fs.readFileSync('src/core/data-binding.js','utf8')+'\nDataBinding',{structuredClone,TextDecoder});
const parse=(s,fmt)=>D.parse(Buffer.from(s),fmt);
const json=x=>JSON.parse(JSON.stringify(x));
const cell=text=>({fontSizePt:14,cellFill:'#FFFF00',blocks:[{runs:[{type:'text',text,bold:true}]}]});

test('UTF-8 CSV and TSV values preserve escaped quotes, CRLF, embedded newlines and trailing empty fields',()=>{
  const input='\uFEFFlabel,width,remark\r\n"one, two",2.4,"a""b\nc"\r\nthree,3,\r\n';
  const d=parse(input,'csv');
  assert.deepEqual(json(d.rows),[['label','width','remark'],['one, two','2.4','a"b\nc'],['three','3','']]);
  assert.equal(D.read(d,'B2'),'2.4');
  assert.equal(D.read(parse('a\tb\n1\t3','tsv'),'b2'),'3');
  assert.throws(()=>parse('a,"b','csv'));
  assert.throws(()=>D.read(d,'Z1'));
});

test('JSON table refresh changes content but retains cell style, row heights, decimal alignment, highlights and widths',()=>{
  const old={rows:[[cell('X'),cell('Y')],[cell('A'),cell('1')]],rowHeightsPt:{1:24},colAligns:['left','decimal'],colWeights:[1,3],highlightRows:[1],tableStyle:'contrast'};
  const data=parse('{"results":[{"X":"sample","Y":23}]}','json');
  const result={...old,...D.patchTable(old,D.values(data,'results'))};
  for(const k of ['colWeights','colAligns','rowHeightsPt','highlightRows','tableStyle'])assert.deepEqual(json(result[k]),old[k]);
  assert.deepEqual(json(result.rows[1][1]),cell('23'));
  assert.deepEqual(old.rows[1][1],cell('1'));
  assert.equal(D.read(data,'$.results[0].Y'),23);
  assert.throws(()=>D.read(data,'constructor'));
});

test('XLSX resolves shared strings, selected sheet relationship, inline text, sparse columns and cached formula results',()=>{
  const ooxml={
    'xl/workbook.xml':'<sheets><sheet name="First" r:id="id2"/><sheet name="Results" r:id="id3"/></sheets>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="id3" Target="/xl/worksheets/sheet3.xml"/></Relationships>',
    'xl/sharedStrings.xml':'<sst><si><t>a &amp; b</t></si></sst>',
    'xl/worksheets/sheet3.xml':'<row><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>width</t></is></c><c r="D1"/><c r="AA2"><f>6*7</f><v>42</v></c></row>'
  };
  const bytes=zip.zipSync(Object.fromEntries(Object.entries(ooxml).map(([k,v])=>[k,Buffer.from(v)])));
  const data=D.parse(bytes,'xlsx',zip.unzipSync,'Results');
  assert.equal(D.read(data,'A1'),'a & b');assert.equal(D.read(data,'B1'),'width');assert.equal(D.read(data,'AA2'),'42');
  assert.throws(()=>D.parse(bytes,'xlsx',zip.unzipSync,'Other'));
});

test('dynamic formatted values update without consuming math, unknown references or private paths',()=>{
  const value=D.binding(parse('{"v":34.52}','json'),{jsonPathOrCell:'v',precision:3,unit:'ps',sourcePath:'D:/external.json'});
  assert.equal(value.rawValue,34.52);
  const doc={dataBindings:{width:value},slides:[{text:cell('value {{width}} {{unknown}}'),formula:{type:'math',latex:'{{width}}'},dataSource:{localPath:'D:/table.csv'}}]};
  assert.equal(D.expand('{{width}} {{width}}',doc.dataBindings),'34.5 ps 34.5 ps');
  assert.equal(D.uses(doc.slides[0],'width'),true);
  const copy=D.materialize(structuredClone(doc));
  assert.deepEqual(copy.slides[0].text,cell('value 34.5 ps {{unknown}}'));
  assert.deepEqual(copy.slides[0].formula,doc.slides[0].formula);
  assert.doesNotMatch(JSON.stringify(copy),/external.json|table.csv/);
});

test('milestone freezes every link and retains values, source hashes, tables and embedded image bytes',()=>{
  const source={linked:true,fileHash:'abc'};
  const doc={assets:{a:'synthetic'},dataBindings:{width:{...source,rawValue:24}},slides:[{imageSource:{...source},table:{dataSource:{...source},rows:[[cell('24')]]}}]};
  const snap=D.freeze(doc,'2026-01-01');
  assert.equal(snap.dataSnapshot.frozenAt,'2026-01-01');
  assert.equal(snap.dataBindings.width.linked,false);assert.equal(snap.slides[0].imageSource.linked,false);
  assert.equal(snap.slides[0].table.dataSource.linked,false);
  assert.equal(doc.slides[0].table.dataSource.linked,true);
  doc.assets.a='other';doc.dataBindings.width.rawValue=31;
  assert.equal(snap.assets.a,'synthetic');assert.equal(snap.dataBindings.width.rawValue,24);assert.equal(snap.dataBindings.width.fileHash,'abc');
});
