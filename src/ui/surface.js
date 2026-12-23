'use strict';
function masterOptions(grid,choosePreset){
  for(const [id,t] of Object.entries(masters)){
    const b=button(grid,'',t.title,'',()=>choosePreset(id));
    b.dataset.preset=id;
    const sample=element(b,'span','surfaceDemo');
    sample.style.backgroundColor=t.canvasBg;
    sample.style.setProperty('--card',t.cardBg);
    sample.style.setProperty('--radius',Math.min(5,t.cardRadiusPt/3)+'px');
    sample.style.color=t.inkPrimary;
    element(sample,'i');element(sample,'i');
    element(b,'span','',t.title);
  }
}
function officialProject(id){
  const doc=compileAI({
    theme:{surfacePreset:id},meta:{title:'未命名 · '+masters[id].title,meetingAndDate:''},
    slides:[
      {layout:'cover-minimal',eyebrow:'RESEARCH   /   SEMINAR',title:'研究报告',authors:'报告人',affiliation:'研究单位'},
      {layout:'summary-split',title:'研究概览',cards:[{title:'研究问题',body:'在这里说明研究目标。'},{title:'研究方法',body:'介绍数据与分析方法。'}]},
      {layout:'thank-you-minimal',title:'谢谢大家！',subtitle:'欢迎各位老师和同学批评指正'}
    ]
  },{template:null,media:new Map(),presets,makeBlock,makeTable,makePaper});
  doc.meta.updatedAt=new Date().toISOString();
  return doc;
}
function syncTint(){
  const cards=cardTargets();
  $('tintOption').hidden=!cards.length||project.theme.surface?.presetId==='pure-white';
  $('tinted').checked=!!cards.length&&cards.every(c=>c.tinted);
}
function setTint(on,cards=cardTargets()){
  if(!cards.length)return;
  if(project.theme.surface?.presetId==='pure-white')return message('Pure White 母版不显示便签底色。');
  record('','微底色强调');
  for(const card of cards){HumanEdits.mark(card,'style');card.tinted=on}
  repaintColors(false);syncTint();
}
function syncSurfaces(){
  const bar=$('surfaces'),id=project.theme.surface?.presetId??'apple-light';
  if(bar.dataset.active!==id){
    bar.dataset.active=id;
    for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.preset===id));
  }
  const text=plain(slide().citation);
  if($('citation').value!==text)$('citation').value=text;
  const motion=project.transition||'none';
  if($('transition').value!==motion)$('transition').value=motion;
}
function bindSurfaces(){
  masterOptions($('surfaces'),id=>{
    if(project.theme.surface?.presetId===id)return;
    record('','切换风格母版');
    project.theme.surface=surfacePreset(id);
    project.typography=masterFonts(id);
    redraw(selected?.id);
  });
  $('tinted').onchange=e=>setTint(eventChecked(e));
  $('transition').onchange=e=>{record('','翻页动效');project.transition=eventInput(e).value};
  $('citation').oninput=e=>{
    const s=slide(),text=eventInput(e).value;
    record('citation-'+s.id,'本页文献来源');
    const original=plain(s.citation);
    if(!text)delete s.citation;
    else if(!original||s.citation.blocks.some(b=>b.runs.some(r=>r.type==='math')))s.citation=rich(text);
    else{
      // A plain input edit preserves formatting on both unchanged ends.
      let left=0,right=0;
      const limit=Math.min(text.length,original.length);
      while(left<limit&&text[left]===original[left])left++;
      while(right<limit-left&&text.at(-1-right)===original.at(-1-right))right++;
      const old=units(s.citation);
      const inserted=text.slice(left,text.length-right).split('').map(text=>({type:'text',text}));
      s.citation.blocks=compactRuns([...old.slice(0,left),...inserted,...old.slice(original.length-right)],s.citation,0);
    }
    paint(current);
  };
  $('citation').onblur=()=>{group=''};
}
