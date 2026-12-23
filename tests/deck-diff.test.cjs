'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const api=vm.runInNewContext(fs.readFileSync('src/core/deck-diff.js','utf8')+'\nDeckDiff',{structuredClone});
const compare=(a,b)=>JSON.parse(JSON.stringify(api.compare(a,b)));
function fixture(){
  function slide(id){
    const t={id:'txt-'+id,type:'text',doc:{blocks:[{runs:[{text:'synthetic'}]}]}};
    const b={id:'img-'+id,type:'image',imageAssetId:'img'};
    const c={id:'card-'+id,type:'card',blocks:[t,b],rect:{x:11},contentTree:{autoLayout:true,weights:[1,1],children:[{block:t},{block:b}]}};
    return {id,notes:'',elements:[c],cards:{[c.id]:c}};
  }
  return {theme:{surface:'white'},meta:{title:'Demo'},assets:{img:{id:'img',src:'original'}},slides:[slide('a'),slide('b')]};
}
test('DeckDiff ignores incidental dates, calculated rectangles and automatic weights',()=>{
  const base=fixture(),updated=structuredClone(base);
  updated.meta.updatedAt='new';
  updated.slides[0].elements[0].rect.x=500;
  updated.slides[1].elements[0].contentTree.weights=[50,50];
  assert.deepEqual(compare(base,updated),[]);
});
test('DeckDiff reports stable card and page keys and merges selected scopes only',()=>{
  const base=fixture(),local=structuredClone(base),disk=structuredClone(base);
  local.slides[0].notes='local';
  disk.slides[0].elements[0].blocks[0].doc.blocks[0].runs[0].text='new';
  disk.slides[0].notes='disk';disk.theme.surface='black';
  const diff=compare(base,disk);
  assert.deepEqual(diff.map(x=>x.kind),['global','page','card']);
  assert.equal(diff[2].slideId,'a');assert.equal(diff[2].cardId,'card-a');
  const merged=api.merge(local,disk,[diff[2]]);
  assert.equal(merged.slides[0].notes,'local');assert.equal(merged.theme.surface,'white');
  assert.equal(merged.slides[0].cards['card-a'],merged.slides[0].elements[0]);
  assert.equal(merged.slides[0].elements[0].blocks[0].doc.blocks[0].runs[0].text,'new');
  assert.equal(local.slides[0].elements[0].blocks[0].doc.blocks[0].runs[0].text,'synthetic');
});
test('DeckDiff does not leak changed image bytes into unselected cards',()=>{
  const base=fixture(),disk=structuredClone(base);
  disk.assets.img.src='changed';
  const diff=compare(base,disk);assert.equal(diff.length,2);
  const merged=api.merge(base,disk,[diff[0]]);
  const image=i=>merged.assets[merged.slides[i].elements[0].blocks[1].imageAssetId].src;
  assert.equal(image(0),'changed');assert.equal(image(1),'original');
});
test('DeckDiff groups page ordering, insertion, removal and layout replacement',()=>{
  const base=fixture(),disk=structuredClone(base);
  disk.slides.reverse();
  disk.slides[0].sourceTemplate='blank';
  disk.slides.push({id:'new',cards:{},elements:[],isBackup:true});
  const diff=compare(base,disk);
  assert.deepEqual(diff.map(x=>x.kind),['order','replace','insert']);
  assert.deepEqual(compare(api.merge(base,disk,diff),disk),[]);
  const empty={...disk,slides:[]};
  assert.throws(()=>api.merge(base,empty,compare(base,empty)),/保留一页/);
});
