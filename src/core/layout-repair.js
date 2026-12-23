'use strict';
// Work only on geometry. A synchronized group is one constraint, including
// its locks. Never use lossy text/Markdown rebuilds to fix an existing deck.
async function repairLayout(doc,scan){
  const changes=[];
  for(const s of doc.slides){
    if(s.aiLock?.locked||s.locked)continue;
    const cards=s.elements.filter(c=>c.type==='card');
    const blocked=c=>c.locked||c.aiLock?.locked||c.aiLock?.lockLayout;
    const frozen=new Set(cards.filter(blocked).map(c=>c.syncGroupId).filter(Boolean));
    for(const c of [...cards,...s.freeElements||[]]){
      if(blocked(c)||frozen.has(c.syncGroupId)||s.aiLock?.lockLayout)continue;
      const log=field=>changes.push({slideId:s.id,cardId:c.id,field});
      function reset(n){
        if(n?.type!=='split')return;
        const skew=Math.max(...n.weights)>4*Math.min(...n.weights);
        if(n.direction==='col'&&!n.autoLayout&&(skew||c.syncGroupId)){
          n.autoLayout=true;log('autoLayout');
        }
        n.children.forEach(reset);
      }
      reset(c.contentTree);
      for(const b of c.blocks||[c]){
        if(b.locked)continue;
        if(['text','table'].includes(b.type)&&b.verticalAlign==='top'&&!['title','step'].includes(b.kind)){
          b.verticalAlign='auto';log('verticalAlign');
        }
        const asset=doc.assets[b.imageAssetId];
        if(!asset||asset.mimeType==='image/svg+xml'||b.imageCrop||c.aiLock?.lockImage||s.aiLock?.lockImage)continue;
        const crop=await scan(asset);
        if(crop){b.imageCrop=crop;log('imageCrop')}
      }
    }
  }
  return changes;
}
