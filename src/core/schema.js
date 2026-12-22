'use strict';
const layouts={
  'cover-minimal':'极简封面','three-column-cards':'多栏图文','two-figure-compare':'双图对照',
  'single-figure-conclusion':'单图与结论','four-metrics':'四格指标','four-grid':'四图对照',
  'six-grid':'六图对照','wide-figure-two-notes':'通栏图与双结论','side-figure-notes':'主图与侧栏','summary-split':'总结与展望',blank:'空白满铺页','thank-you-minimal':'极简致谢页','section-divider':'章节过渡页'
};
const defaults={
  'cover-minimal':[], 'three-column-cards':[0,1,2], 'two-figure-compare':[0,2],
  'single-figure-conclusion':[0], 'four-metrics':[0,1,2,3], 'four-grid':[0,1,2,3],
  'six-grid':[0,1,2,3,4,5], 'wide-figure-two-notes':[3,0,2], 'side-figure-notes':[0,1,2,3],
  'summary-split':[1,2],blank:[],'thank-you-minimal':[],'section-divider':[]
};
const classic=s=>['two-figure-compare','three-column-cards'].includes(s.layout);
const hasFooter=s=>classic(s)||['single-figure-conclusion','side-figure-notes'].includes(s.layout);
const limits=s=>({'single-figure-conclusion':1,'six-grid':6,'side-figure-notes':5,'summary-split':3})[s.layout]||4;
const uid = () => crypto.randomUUID();
const rich = (text='') => ({blocks:[{runs:text ? [{type:'text',text}] : []}]});
const plain = doc => doc?.blocks.map(b=>b.runs.map(r=>r.type==='math'?r.latex:r.text).join('')).join('\n') || '';
const coverPage = s => (s.sourceTemplate??s.layout)==='cover-minimal';

// History, archive and import traverse the same nodes, including material
// temporarily unused by the current template.
const allElements=s=>[...s.elements,...(s.stash||[]),...(s.hiddenHeader||[]),s.stashedFooterCard].filter(Boolean);
const allCards=s=>s.elements?allElements(s).flatMap(n=>n.type==='card'?[n,...n.blocks]:[n]):[...s.cards,s.footerNote].filter(Boolean);
const visibleCards=s=>coverPage(s)?[]:s.cards.slice(0,s.layoutConfig?.visibleCount??s.layoutConfig?.columnWeights?.length??s.cards.length);
function equalize(s,n){
  const cfg=s.layoutConfig??={};
  cfg.visibleCount=n;
  if(classic(s)) cfg.columnWeights=Array(n).fill(1);
  else delete cfg.columnWeights;
}
function newCard(slot,layout){
  const c={id:uid(),slot,stepLabel:rich(),title:rich(),body:rich()};
  if(layout==='summary-split') c.body.listType='bullet';
  return c;
}
const ink='#1D1D1F', bodyInk='#48484A', weak='#717175', labelInk='#616165';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
