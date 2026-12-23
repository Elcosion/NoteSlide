const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const repair=vm.runInNewContext(fs.readFileSync('src/core/layout-repair.js','utf8')+'\nrepairLayout');
function doc(){
  const card={id:'c',type:'card',syncGroupId:'g',
    contentTree:{type:'split',direction:'col',weights:[1,20],autoLayout:false,children:[]},
    blocks:[{type:'text',doc:{blocks:[{runs:[{type:'math',latex:'10^{-9}'},{text:'α = 1.000'}]}]},verticalAlign:'top'},
      {type:'table',rows:[['12.34 ± 0.8']]},{type:'image',imageAssetId:'img'}]};
  return {assets:{img:{mimeType:'image/png'}},slides:[{id:'s',elements:[card]}]};
}
test('layout repair only changes geometry, never science content, and is idempotent',async()=>{
  const d=doc(),card=d.slides[0].elements[0];
  const copy=structuredClone(card);
  assert.equal((await repair(d,()=>({left:.12}))).length,3);
  copy.contentTree.autoLayout=true;
  copy.blocks[0].verticalAlign='auto';
  copy.blocks[2].imageCrop={left:.12};
  assert.deepEqual(card,copy);
  assert.equal((await repair(d,()=>assert.fail())).length,0);
});
test('locked sync peers and existing crops are preserved',async()=>{
  const d=doc(),page=d.slides[0],card=page.elements[0];
  card.blocks[2].imageCrop={left:.01};
  page.elements.push({...structuredClone(card),id:'d',aiLock:{locked:true}});
  const copy=structuredClone(d);
  assert.equal((await repair(d,()=>assert.fail())).length,0);
  assert.deepEqual(copy,d);
  page.elements.pop();
  await repair(d,()=>assert.fail());
  assert.deepEqual(card.blocks[2].imageCrop,{left:.01});
});
