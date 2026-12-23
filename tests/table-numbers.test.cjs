'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),zip=require('../src/vendor/fflate.js');
const {parseMarkdown}=require('../src/core/md-deck-parser.js');
const read=file=>fs.readFileSync('src/'+file+'.js','utf8');
const numbers=vm.runInNewContext(read('core/table-numbers')+'\nTableNumbers');

test('decimal marker accepts signed, grouped, exponential values and uses ± for uncertainty',()=>{
  for(const [value,index] of [['10',2],['-0.4',2],['.9',0],['−3.10e-4',2],['1,205.93',5],['8.2 %',1],['0.025 ± 0.003',6],['12±1',2],['1.2 μm',1]]){
    assert.equal(numbers.split(value),index,value);
  }
  for(const value of ['','3.1.5','± 42','A10','1±','abc.def','0.1 ± 0.1 ± 0.2'])assert.equal(numbers.split(value),null,value);
});

test('numerical column uses the widest two halves and falls back when they cannot fit',()=>{
  const values=[{left:20,right:5,width:80},{left:10,right:40,width:80},{left:0,right:10,width:80}];
  const result=numbers.offsets(values);
  assert.deepEqual([...result],[10,20,30]);
  assert(values.every((v,i)=>v.left+result[i]===30));
  values[0].width=59;
  assert.equal(numbers.offsets(values),null);
});

test('decimal columns and optional striping round-trip in a valid table',()=>{
  const valid=vm.runInNewContext(read('render/table')+'\nvalidTable');
  const model={rows:[[{}],[{}]],colWeights:[1],colAligns:['decimal'],hasHeaderRow:true,striped:true};
  assert(valid(JSON.parse(JSON.stringify(model)),()=>{}));
  assert(!valid({...model,striped:'yes'},()=>{}));
  assert(!valid({...model,colAligns:['ten']},()=>{}));
  const schema=require('../ai/schema/ai-deck.schema.json');
  const defs=Object.values(schema.$defs).map(d=>d.properties).filter(p=>p?.colAligns);
  assert.equal(defs.length,2);
  for(const p of defs){
    assert(p.colAligns.items.enum.includes('decimal'));
    assert.equal(p.striped.type,'boolean');
  }
});

test('Pure White is available in Markdown, AI schema and the borderless v4 template',()=>{
  const {theme}=parseMarkdown('---\nsurface: pure-white\n---\n# Report');
  assert.equal(theme.surfacePreset,'pure-white');
  const schema=require('../ai/schema/ai-deck.schema.json');
  assert(schema.properties.theme.properties.surfacePreset.enum.includes('pure-white'));
  const files=zip.unzipSync(fs.readFileSync('ai/templates/pure-white.nstpl'));
  assert.equal(JSON.parse(zip.strFromU8(files['manifest.json'])).kind,'template');
  const project=JSON.parse(zip.strFromU8(files['project.json']));
  const preset=vm.runInNewContext(read('core/schema')+"\nsurfacePreset('pure-white')");
  assert.deepEqual(project.theme.surface,JSON.parse(JSON.stringify(preset)));
  assert.equal(preset.canvasBg,'#FFFFFF');
  assert.equal(preset.cardBg,'transparent');assert.equal(preset.cardBorderColor,'transparent');
  assert.equal(preset.cardBorderWidthPt,0);assert.equal(preset.cardRadiusPt,0);
  assert.equal(preset.cardShadow,false);assert.equal(project.schemaVersion,4);
});
