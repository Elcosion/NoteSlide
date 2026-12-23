'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {options,patch,loadData}=require('../electron/cli-input');
test('overview accepts build and render, rejects invalid or ignored flags',()=>{
  for(const mode of ['build','render']){
    const args=[...mode==='build'?['-o','deck.noteslide']:[],'--contact-sheet','sheet.png','--cols','4'];
    assert.equal(options(mode,args)['--cols'],'4');
    for(const more of [['--thumb-width','99'],['--cols','3'],['--scale','1']])
      assert.throws(()=>options(mode,[...args,...more]));
  }
  assert.throws(()=>options('check',['--contact-sheet','x.png']));
  assert.throws(()=>options('render',['--thumb-width','320']));
  assert.throws(()=>options('render',['--contact-sheet','x.pdf']));
});
test('patch distinguishes empty notes from an absent flag and rejects ambiguous edits',()=>{
  const change=(...args)=>patch(options('patch',args));
  assert.deepEqual(change('--slide','2','--set-notes',''),{action:'notes',index:2,notes:''});
  assert.equal(change('--slide','1','--card','2','--replace-image','x.jpg','--auto-trim').image.autoTrim,true);
  assert.throws(()=>change('--slide','0','--set-notes','notes'));
  assert.throws(()=>change('--slide','2','--replace-image','x.jpg'));
  assert.throws(()=>change('--slide','1','--file','x.md','--set-notes','conflict'));
  assert.throws(()=>change('--append-file','x.md','--slide','2'));
  assert.throws(()=>change('--slide','1','--file','ai/examples/decay.md'),/一页/);
});
test('Markdown uses the JSON compiler asset path and preserves backup, formula, highlight',()=>{
  const {input}=loadData('build','ai/examples/decay.md',{});
  assert.equal(input.slides.length,6);
  assert.equal(input.slides.at(-1).isBackup,true);
  assert.match(input.slides[1].cards[0].svg,/<svg/);
  assert(input.slides[2].cards[0].body.includes('\\frac'));
  assert.deepEqual(input.slides[3].cards[0].highlightRows,[5]);
});
