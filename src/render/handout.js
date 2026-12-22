'use strict';
// Keep the printed slide as a vector subtree. Long notes flow to continuation
// sheets rather than clipping under the next slide.
async function buildHandout(undo,project,cleanSheet){
  const root=element(document.body,'div','handout');
  const printStyle=element(document.head,'style','', '@page {size: A4 portrait; margin:0}');
  undo.push(()=>{root.remove();printStyle.remove();document.body.classList.remove('printingNotes')});
  document.body.classList.add('printingNotes');
  let section;
  for(const [index,s] of project.slides.entries()){
    if(!section||section.childElementCount>=2||section.classList.contains('flowNotes'))section=element(root,'section','paperA4');
    const card=element(section,'article');
    const label=s.isBackup?'备用 B'+project.slides.slice(0,index+1).filter(p=>p.isBackup).length:'第 '+project.slides.slice(0,index+1).filter(p=>!p.isBackup).length+' 页';
    element(card,'div','caption',label+'  ·  演讲者备注');
    const frame=element(card,'div','handoutFrame');
    frame.append(cleanSheet(index));
    const notes=element(card,'div','handoutText'+(s.notes?.trim()?'':' noNotes'),s.notes?.trim()||'（无备注）');
    await document.fonts.ready;
    if(notes.scrollHeight>notes.clientHeight+1){
      notes.classList.add('longNotes');
      card.classList.add('longHandout');
      if(section.childElementCount>1){
        section=element(root,'section','paperA4');
        section.append(card);
      }
      section.classList.add('flowNotes');

    }
  }
  await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode()));
  await document.fonts.ready;
}
