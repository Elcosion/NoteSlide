'use strict';
const PageTools=(()=>{
  // Keep geometry and per-slot formatting. Only the scientific payload travels.
  const media=['imageAssetId','imageCrop','imageTransform','annotations','magnifiers',
    'plotBox','axisCalibration','imageSource','compareAssetId','compareSplit','imageAlt'];
  function exchange(a,b,left=null,right=null){
    function swap(x,y,k){
      const before=x[k];
      if(y[k]===undefined)delete x[k];else x[k]=y[k];
      if(before===undefined)delete y[k];else y[k]=before;
    }
    for(const key of media)swap(a,b,key);
    if(left&&right&&left!==right){
      const title=c=>c.blocks.find(n=>n.kind==='title');
      const l=title(left),r=title(right);
      if(l&&r)swap(l,r,'doc');
      else if(l||r){
        const source=l||r,target=l?right:left;
        const copy={...structuredClone(source),id:uid()};
        source.doc=rich();
        Bento.addBlock(target,copy,null,'col');
      }
    }
  }
  function blankCopy(original){
    const s=structuredClone(original);
    Bento.rekey(s);
    for(const key of ['slideKey','aiLock','pptxMode','pptxSource','pptxIndex','citation','stash'])delete s[key];
    s.notes='';
    const empty=doc=>({...doc,blocks:rich().blocks});
    for(const b of allCards(s)){
      delete b.aiLock;delete b.hiddenParts;
      if(b.doc)b.doc=empty(b.doc);
      if(b.type==='table')b.rows=b.rows.map(row=>row.map(empty));
      if(b.type==='image'||b.type==='free-image')for(const key of media)delete b[key];
      if(b.type==='card'&&b.headerRow){
        b.headerRow.stepLabel=b.step?.doc;
        b.headerRow.title=b.title?.doc;
      }
    }
    return s;
  }
  function locate(doc,input){
    const m=/^(b)?0*([1-9]\d*)$/i.exec(input.trim());
    if(!m)return -1;
    const order=VariantOrder.indices(doc).filter(i=>!!doc.slides[i].isBackup===!!m[1]);
    return order[Number(m[2])-1]??-1;
  }
  return {exchange,blankCopy,locate};
})();
