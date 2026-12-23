'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const context=vm.createContext({});
for(const id of ['schema','pptx-style'])vm.runInContext(fs.readFileSync('src/core/'+id+'.js','utf8'),context);
const {pptxStyle,pptxLogoBox}=context;
test('PPTX theme slots, primary ink, warm background and East Asian mappings',()=>{
  const scheme={dk1:'#101112',lt1:'#FAF9F6',accent3:'#F34355'};
  const {theme,typography}=pptxStyle({scheme,eastAsian:'仿宋',latin:'Georgia'});
  assert.equal(theme.palette.length,6);assert.equal(theme.palette[2],scheme.accent3);
  assert.equal(theme.surface.presetId,'swiss-paper');assert.equal(theme.surface.inkPrimary,scheme.dk1);
  assert.equal(typography.cjkFont,'fangsong');assert.equal(typography.latinFont,'georgia');
});
test('master override has priority and low contrast theme ink is discarded',()=>{
  const {theme,typography}=pptxStyle({scheme:{lt1:'#101010'},background:'#111129',eastAsian:'Noto Serif SC',latin:'Consolas'});
  assert.equal(theme.surface.canvasBg,'#111129');assert.equal(theme.surface.presetId,'dark-keynote');
  assert.notEqual(theme.surface.inkPrimary,'#101010');
  assert.equal(typography.cjkFont,'serif');assert.equal(typography.latinFont,'mono');
  assert.equal(pptxStyle({scheme:{}}).theme.surface.presetId,'apple-light');
});
test('corner or header logo is normalised to 960 x 540, rejecting oversized or central art',()=>{
  const box=pptxLogoBox(1700,20,160,80,1920,1080);
  assert.deepEqual({...box},{x:850,y:10,w:80,h:40});
  assert.equal(pptxLogoBox(0,0,400,200,1000,1000),undefined);
  assert.equal(pptxLogoBox(460,330,70,50,960,540),undefined);
  assert.equal(pptxLogoBox(0,0,10,10,0,0),undefined);
});
