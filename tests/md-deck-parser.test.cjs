'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {parseMarkdown:parse}=require('../src/core/md-deck-parser.js');

test('Markdown frontmatter maps every deck setting and preserves quoted paths',()=>{
  const source=String.raw`---
# example
title: "Lab #2: 波形" # experiment
meetingAndDate: 'Student''s seminar'
template: "D:\notes\demo.nstpl"
theme: coast
surface: dark-keynote
transition: fade
cjkFont: serif
latinFont: mono
hideAllAccents: false
---
layout: cover-minimal
title: 波形
eyebrow: 第一次实验
authors: 团队 A
affiliation: Lab
---`;
  const parsed=parse('\uFEFF'+source.replace(/\n/g,'\r\n'));
  assert.deepEqual(parsed,{meta:{title:'Lab #2: 波形',meetingAndDate:"Student's seminar"},
    template:'D:\\notes\\demo.nstpl',typography:{cjkFont:'serif',latinFont:'mono'},
    theme:{presetId:'coast',surfacePreset:'dark-keynote',hideAllAccents:false},transition:'fade',
    slides:[{layout:'cover-minimal',title:'波形',eyebrow:'第一次实验',authors:'团队 A',affiliation:'Lab'}]});
  assert.deepEqual(parse(source),parsed);
});

test('Markdown slide properties, indented notes, media, card attributes and banner',()=>{
  const {slides}=parse(String.raw`layout: two-figure-compare
title: 观测
subtitle: 09:30
reveal: true
backup: false
citation: "Eq. $x_\mu$"
notes: |-
  先比较
  ---
  再量化
### 左图 {tinted} {step=2} {align=middle}
![上升沿](plots/fig (1).png){trim}
### {tinted=false step=0 align=top}
![](<plots/right plot.png>)
> 结论 | $|x| < 5$
---
layout: section-divider
number: 02
# 附录
lead: 更多资料
backup: true
notes: >
  提问
  回答
---
layout: thank-you-minimal
thanks: 谢谢大家！
contact: Lab`);
  assert.deepEqual(slides,[
    {layout:'two-figure-compare',title:'观测',subtitle:'09:30',revealEnabled:true,isBackup:false,
      citation:'Eq. $x_\\mu$',notes:'先比较\n---\n再量化',
      cards:[{title:'左图',step:2,tinted:true,verticalAlign:'middle',image:'plots/fig (1).png',autoTrim:true,caption:'上升沿'},
        {tinted:false,step:0,verticalAlign:'top',image:'plots/right plot.png'}],
      footerNote:{label:'结论',body:'$|x| < 5$'}},
    {layout:'section-divider',number:'02',title:'附录',lead:'更多资料',isBackup:true,notes:'提问 回答'},
    {layout:'thank-you-minimal',thanks:'谢谢大家！',contact:'Lab'}]);
});

test('Markdown defaults allow a heading, implicit body, empty cards and single-slide patches',()=>{
  const slide=parse('# Round A\n## Demo\nFirst\n\nSecond\n\n###\n### Next\nx: body').slides[0];
  assert.deepEqual(slide,{layout:'blank',title:'Round A',subtitle:'Demo',
    cards:[{body:'First\n\nSecond'},{},{title:'Next',body:'x: body'}]});
  assert.deepEqual(parse('###\nA\n---\n---\n'),{slides:[{layout:'blank',cards:[{body:'A'}]}]});
  assert.deepEqual(parse('### {align=bottom}\n> | Answer').slides[0].footerNote,{label:'结论',body:'Answer'});
  assert.deepEqual(parse('notes: "|"\n###\n$$x^2$$ = 4').slides[0],{layout:'blank',notes:'|',cards:[{body:'$$x^2$$ = 4'}]});
});

test('Markdown treats inline SVG as opaque content including CSS and slide separators',()=>{
  const svg='<svg viewBox="0 0 2 2">\n<style>@keyframes pulse{to{opacity:0}}</style>\n<desc>\n---\n###\n</desc>\n</svg>';
  const {slides}=parse('### Pulse\n```svg\n'+svg+'\n```\n---\n### Next');
  assert.equal(slides.length,2);
  assert.deepEqual(slides[0].cards,[{title:'Pulse',svg}]);
});

test('Markdown pipe tables preserve TeX bars, escaped delimiters and zero-based highlights',()=>{
  const {cards}=parse(String.raw`### 表
| 名称 | 信号 | 值 |
| :--- | :---: | ---: |
| A\|B | $|x|$ | 2 | {highlight}
| C | $\|v\|$ | 3 |
| D | $x^2$ | 4 |{highlight}
> 结果 | 验证通过`).slides[0];
  assert.deepEqual(cards,[{title:'表',table:[['名称','信号','值'],['A|B','$|x|$','2'],['C','$\\|v\\|$','3'],['D','$x^2$','4']],
    colAligns:['left','center','right'],highlightRows:[1,3]}]);
  assert.deepEqual(parse('###\nA | B\n--- | ---\n1 | 2').slides[0].cards,[{table:[['A','B'],['1','2']]}]);
  assert.deepEqual(parse('| A | B |\n| 1 | 2 |').slides[0].cards,[{table:[['A','B'],['1','2']]}]);
});

test('Markdown real compiler places titles above body, emits formulas, collapses empty headers and keeps banner',()=>{
  const ctx=vm.createContext({crypto,structuredClone});
  for(const id of ['core/table-merge','core/schema','core/sync','core/bento','core/layouts','core/migrate','core/ai-compiler','render/table','ui/presets','ui/colors']){
    vm.runInContext(fs.readFileSync('src/'+id+'.js','utf8'),ctx,{filename:id});
  }
  const deps=vm.runInContext('({makeTable,makeBlock,makePaper,presets,plain})',ctx);
  const deck=parse(String.raw`# 对比
### 测试
- **测量** $x_\mu$
$$
\begin{aligned}
x &= \alpha \\
y &= \beta
\end{aligned}
$$
$$E=mc^2$$
### {align=middle}
| x | y |
|---|---|
| 1 | 2 | {highlight}
> 结论 | 稳定`);
  const slide=ctx.compileAI(deck,{...deps,media:new Map()}).slides[0];
  const [text,data]=ctx.aiCards(slide);
  const [title,body]=text.blocks;
  assert.equal(deps.plain(title.doc),'测试');
  assert.ok(title.rect.y+title.rect.h<=body.rect.y);
  const [item,display,last]=body.doc.blocks;
  assert.equal(item.listType,'bullet');
  assert.equal(item.runs[0].bold,true);
  assert.equal(item.runs.at(-1).latex,'x_\\mu');
  assert.equal(item.runs.at(-1).displayMode,false);
  assert.equal(display.runs[0].latex,String.raw`\begin{aligned} x &= \alpha \\ y &= \beta \end{aligned}`);
  assert.equal(last.runs[0].displayMode,true);
  assert.equal(data.blocks.length,1);
  assert.equal(data.blocks[0].type,'table');
  assert.equal(data.blocks[0].verticalAlign,'middle');
  assert.deepEqual([...data.blocks[0].highlightRows],[1]);
  assert.equal(deps.plain(slide.elements.find(n=>n.variant==='banner').bannerRight.doc),'稳定');
});

test('Markdown supported layouts stay in sync with the AI schema',()=>{
  const schema=require('../ai/schema/ai-deck.schema.json');
  for(const layout of schema.$defs.slide.properties.layout.enum){
    assert.deepEqual(parse('layout: '+layout),{slides:[{layout}]});
  }
});

test('Markdown rejects malformed input with a stable source line and diagnosis',()=>{
  assert.throws(()=>parse(null),TypeError);
  for(const [source,line,message] of [
    ['',1,'至少'],['---\ntitle: test',1,'结束'],['---\ninvalid\n---',2,'key: value'],
    ['---\ntheme: bad\n---\n###',2,'theme'],['---\ntemplate: a.exe\n---\n###',2,'nstpl'],
    ['layout: unknown',1,'layout'],['title: "test',1,'引号'],['title: X\ntitle: Y',2,'重复'],
    ['title: X\n# Y',2,'重复'],['title: X\n__proto__: test',2,'未知属性'],['### X\n# Y',2,'分隔行'],
    ['reveal: 2',1,'true'],['### {step=-1}',1,'step'],['### {step=2 step=3}',1,'重复'],
    ['### {bad}',1,'未知卡片'],['### {align=left}',1,'align'],['###\n![](https://example.invalid/img)',2,'本地'],
    ['###\n![]()',2,'图片'],['![](a.jpg)\n![](b.jpg)',2,'一张图'],['```js',1,'svg'],['```svg\n<svg/>',1,'未闭合'],
    ['```svg\n```',1,'不能为空'],['$$\nx\n---\n###',1,'行间公式'],
    ['|a|b|\n|--|--|\n|a|',3,'列数'],['|a|b|\n\n|c|d|',3,'一个表格'],
    ['> no banner',1,'结论条'],['> A | B\n> C | D',2,'结论条']]){
    assert.throws(()=>parse(source),new RegExp('第 '+line+' 行.*'+message),source);
  }
});
