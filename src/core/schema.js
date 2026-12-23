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
const allCards=s=>s.elements?[...allElements(s).flatMap(n=>n.type==='card'?[n,...n.blocks]:[n]),...(s.freeElements||[]).map(n=>n.type==='free-table'?n.table:n)]:[...s.cards,s.footerNote].filter(Boolean);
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

const masters={
  'apple-light':{title:'浅色 Bento',canvasBg:'#FFFFFF',cardBg:'#FFFFFF',cardBorderColor:'#EBEBED',
    cardBorderWidthPt:.5,cardRadiusPt:17,cardShadow:true,inkPrimary:'#1D1D1F',inkSecondary:'#48484A',
    inkMuted:'#717175',dividerColor:'#E5E5EA',tableHeaderBg:'#F5F5F7'},
  'dark-keynote':{title:'暗夜 Keynote',canvasBg:'#111113',cardBg:'#1C1C1E',cardBorderColor:'#2C2C2E',
    cardBorderWidthPt:.75,cardRadiusPt:16,cardShadow:false,inkPrimary:'#F5F5F7',inkSecondary:'#D1D1D6',
    inkMuted:'#8E8E93',dividerColor:'#38383A',tableHeaderBg:'#252528'},
  'swiss-paper':{title:'学术纸感',canvasBg:'#FAF9F6',cardBg:'#FFFFFF',cardBorderColor:'#D8D6D0',
    cardBorderWidthPt:.75,cardRadiusPt:6,cardShadow:false,inkPrimary:'#161618',inkSecondary:'#3A3A3C',
    inkMuted:'#6E6E73',dividerColor:'#D8D6D0',tableHeaderBg:'#F2F0EA'},
  'pure-white':{title:'Pure White',canvasBg:'#FFFFFF',cardBg:'transparent',cardBorderColor:'transparent',
    cardBorderWidthPt:0,cardRadiusPt:0,cardShadow:false,inkPrimary:'#161618',inkSecondary:'#37373A',
    inkMuted:'#66666D',dividerColor:'#E3E4E7',tableHeaderBg:'#F6F6F7'}
};
function surfacePreset(presetId='apple-light'){
  if(!Object.hasOwn(masters,presetId))throw Error('未知风格母版');
  const {title,...tokens}=masters[presetId];
  return {presetId,...tokens};
}
function masterFonts(presetId){
  const key=presetId==='swiss-paper'?'serif':'sans';
  return {cjkFont:key,latinFont:key};
}
function blendHex(base,accent,alpha){
  const value=(hex,i)=>parseInt(hex.slice(i,i+2),16);
  return '#'+[1,3,5].map(i=>Math.round((1-alpha)*value(base,i)+alpha*value(accent,i)).toString(16).padStart(2,'0')).join('');
}
// Preserve stored colors. Only adapt the displayed color on a dark surface.
function nightInk(hex){
  if(!/^#[0-9a-f]{6}$/i.test(hex))return hex;
  const brightness=.2126*parseInt(hex.slice(1,3),16)+.7152*parseInt(hex.slice(3,5),16)+.0722*parseInt(hex.slice(5),16);
  return brightness<72?blendHex(hex,'#FFFFFF',.72):brightness<145?blendHex(hex,'#FFFFFF',.42):hex;
}
