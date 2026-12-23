'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const env=vm.createContext({crypto,structuredClone});
for(const file of ['core/schema','core/sync','core/bento','core/layouts','core/migrate','layout/seams']){
  const path='src/'+file+'.js';
  vm.runInContext(fs.readFileSync(path,'utf8'),env,{filename:path});
}
const {Bento:B,Seams}=vm.runInContext('({Bento,Seams})',env);
const fixture=()=>env.migrate(require('./synthetic-deck.cjs')(env));
test('the three switches compose without overwriting authored accents',()=>{
  const a={visible:true,slot:4,customColor:'#BF1111'};
  for(const hideAllAccents of [true,false])for(const hideAccents of [true,false]){
    const theme={hideAllAccents},s={hideAccents};
    for(const visible of [true,false]){
      a.visible=visible;
      assert.equal(B.accentShown(s,a,theme),visible&&!hideAllAccents&&!hideAccents);
      assert.deepEqual(a,{visible,slot:4,customColor:'#BF1111'});
    }
  }
  assert.equal(B.accentShown({},{visible:true},{}),true);
  assert.equal(B.accentShown({},undefined,{}),false);
});
test('Synthetic inline titles and step labels reclaim their own stripe width, all nine slides restore',()=>{
  const project=fixture();
  let titles=0,steps=0;
  for(const s of project.slides){
    const cards=Object.values(s.cards);
    const geometry=()=>JSON.stringify(cards.map(c=>[c.padding,c.accent,c.blocks.map(b=>b.rect)]));
    const initial=geometry();
    for(const c of cards)if(c.step||c.title){
      const header=c.step||c.title;
      if(c.step)steps++;else titles++;
      const {x,w}=header.rect;
      c.accent.visible=false;
      B.layout(s);
      assert.equal(header.rect.x,20);
      assert(Math.abs(20+header.rect.w-x-w)<1e-6);
      c.accent.visible=true;
      B.layout(s);
      assert.equal(geometry(),initial);
    }
    s.hideAccents=true;B.layout(s);
    const suppressed=geometry();
    s.hideAccents=false;B.layout(s,{hideAllAccents:true});
    assert.equal(geometry(),suppressed);
    B.layout(s);
    assert.equal(geometry(),initial);
  }
  assert(titles&&steps);
});
test('a hidden top row yields to the body across reflow and dragging, overlaid synthetic figure remains unchanged',()=>{
  const s=fixture().slides[2],c=Object.values(s.cards)[0];
  B.removeBlock(c,c.title);
  B.layout(s);
  const top=c.padding[1],start=c.blocks[0].rect.y;
  assert(start===top&&start>20);
  const theme={hideAllAccents:true};
  const i=B.layout(s,theme).findIndex(n=>n.cardId===c.id);
  assert(i>=0);
  assert.equal(c.blocks[0].rect.y,20);
  const grip=Seams.capture(s,i,theme);
  Seams.adjust(s,grip,8);
  assert.equal(c.blocks[0].rect.y,20);
  B.layout(s);
  assert.equal(c.blocks[0].rect.y,start);
  const wide=fixture().slides[7],pic=Object.values(wide.cards)[0].blocks[0];
  const previous=pic.rect;
  B.layout(wide,theme);
  assert.deepEqual(pic.rect,previous);
});
test('hidden banner keeps the visible center, dragging, reset, and breathing gap through revive',()=>{
  const s=fixture().slides[5],c=Object.values(s.cards).find(c=>c.variant==='banner');
  const gaps=B.layout(s),i=gaps.findIndex(n=>n.banner);
  const width=c.bannerLeft.rect.w;
  c.accent.customColor='#E071A3';
  s.hideAccents=true;
  const hidden=B.layout(s)[i];
  assert.equal(hidden.x,gaps[i].x);
  const space=()=>c.bannerRight.rect.x-(c.bannerLeft.rect.x+c.bannerLeft.rect.w);
  const oldSpace=space();assert(oldSpace>0);
  const {active}=Seams.adjust(s,Seams.capture(s,i),20);
  assert(Math.abs(active.x-hidden.x-20)<1e-6);
  assert(Math.abs(c.bannerLeft.rect.w-width-20)<1e-6);
  assert(Math.abs(space()-oldSpace)<1e-6);
  Seams.adjust(s,Seams.capture(s,i),null);
  assert(Math.abs(c.bannerSplitRatio-.175)<1e-6);
  const restored=B.revive(JSON.parse(JSON.stringify(B.compact(structuredClone(s)))));
  assert(restored.hideAccents);
  assert.equal(restored.cards[c.id].accent.customColor,'#E071A3');
  assert.equal(restored.cards[c.id].accent.visible,true);
});
