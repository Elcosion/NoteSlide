
'use strict';
const hashes=new WeakMap();
function digestAsset(a){
  if(!hashes.has(a)){
    const src=host.source(a);
    hashes.set(a,crypto.subtle.digest('SHA-256',Uint8Array.fromBase64(src.slice(src.indexOf(',')+1)))
      .then(bytes=>new Uint8Array(bytes).toHex()));
  }
  return hashes.get(a);
}
async function mergeSlides({doc},indices,keep){
  if(!indices.length) return;
  const active=project;
  await Promise.all([host.hydrate(),host.hydrate(doc)]);
  const ids=new Map(),newAssets={},remap=new Map();
  for(const a of Object.values(project.assets)) ids.set(await digestAsset(a),a.id);
  const slides=indices.map(i=>structuredClone(doc.slides[i]));
  for(const s of slides){
    Bento.rekey(s);
    if(keep&&s.sectionAccent)s.sectionAccent.customColor ||= doc.theme.palette[s.sectionAccent.slot];
    if(keep&&s.thankAccent)s.thankAccent.customColor ||= doc.theme.palette[s.thankAccent.slot];
    for(const c of allCards(s)){
      // All image links point into the destination asset table after remapping.
      if(keep&&c.accent) c.accent.customColor ||= doc.theme.palette[c.accent.slot];
      for(const key of ['imageAssetId','compareAssetId']){
        const ref=c[key];
        if(!ref) continue;
        if(!remap.has(ref)){
          const a=doc.assets[ref];
          let id=uid();
          if(a){
            const key=await digestAsset(a);
            if(ids.has(key)) id=ids.get(key);
            else{newAssets[id]={...a,id};ids.set(key,id)}
          }
          remap.set(ref,id);
        }
        c[key]=remap.get(ref);
      }
    }
  }
  // Check the combined package before committing a single undoable change.
  if(active!==project)throw Error('工程已切换，请重新导入。');
  const combined={...project,assets:{...project.assets,...newAssets},slides:[...project.slides,...slides]};
  archive.pack(combined);
  mutate(()=>{
    Object.assign(project.assets,newAssets);
    project.slides.splice(++current,0,...slides);
  },'导入页面');
  message('已导入 '+slides.length+' 页，可按 Ctrl+Z 撤销。');
}
function showImport(state){
  const {doc}=state,dialog=$('importDialog'),grid=$('imports');
  grid.replaceChildren();
  $('importTheme').value='adapt';
  const all=$('allPages'),submit=$('confirmImport');
  const selected=()=>[...grid.children].flatMap((b,i)=>b.getAttribute('aria-pressed')==='true'?[i]:[]);
  function sync(){
    const n=selected().length;
    submit.disabled=!n;
    submit.textContent='导入选中页面（'+n+' 页）';
    all.checked=n===doc.slides.length;
    all.indeterminate=!!n&&!all.checked;
  }
  for(const [i,s] of doc.slides.entries()){
    const b=button(grid,'',slideTitle(s),'',()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));sync()});
    b.setAttribute('aria-pressed',String('false'));
    caption(b,s,i,doc);
    const mini=element(b,'div','mini');mini.inert=true;
    const p=element(mini,'div','sheet');
    render(p,s,i,doc);
    p.querySelectorAll('.editOnly,.badge').forEach(n=>n.remove());
    p.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));
  }
  all.onchange=()=>{for(const b of grid.children)b.setAttribute('aria-pressed',String(all.checked));sync()};
  submit.onclick=async()=>{
    const indices=selected(),keep=$('importTheme').value==='keep';
    dialog.close();
    await host.run(()=>mergeSlides(state,indices,keep));
  };
  dialog.onclose=()=>{submit.onclick=null;all.onchange=null;grid.replaceChildren()};
  sync();dialog.showModal();
  const scale=requireValue(grid.querySelector('.mini')).clientWidth/1280;
  grid.querySelectorAll('.sheet').forEach(p=>p.style.transform='scale('+scale+')');
}
function bindTransfer(){
  $('importPages').onclick=$('importQuick').onclick=()=>host.importPages();
  $('pageFile').onchange=e=>{
    const f=eventFile(e);eventInput(e).value='';
    if(f) host.importPages(f);
  };
  $('transferPage').hidden=false;
  $('transferPage').onclick=()=>host.copyPage(current);
  $('pages').addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||e.isComposing||preview) return;
    const key=e.key.toLowerCase();
    if(key!=='c'&&key!=='v') return;
    e.preventDefault();e.stopPropagation();
    if(key==='c') host.copyPage(current);
    else host.pastePage();
  });
}
