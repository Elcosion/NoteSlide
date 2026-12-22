'use strict';
function getCardStructureSignature(c){
  const shape=n=>!n?null:n.type==='split'?[n.direction,n.children.length,n.children.map(shape)]:
    [n.block.type,n.block.role??n.block.kind??null];
  const h=c.headerRow;
  return JSON.stringify([c.variant,c.variant==='standard'?[!!h?.showStepLabel,h?.titlePlacement??null,!!h?.title]:null,shape(c.contentTree)]);
}
const canSyncCards=cards=>cards.length>1&&cards.every(c=>c?.type==='card')&&
    new Set(cards.map(getCardStructureSignature)).size===1;
