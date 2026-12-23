'use strict';
// Only build-time code can enter this table. Documents never supply script URLs.
const loadLocalModule=(()=>{
  const modules=/** @type {Record<string,string>} */({/* bundled-modules */});
  const loading=new Map();
  return name=>{
    if(!['pptx-read','pptx-write','pdf-read'].includes(name))throw Error('未知组件');
    if(loading.has(name))return loading.get(name);
    const job=new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      const blob=modules[name]&&URL.createObjectURL(new Blob([modules[name]],{type:'text/javascript'}));
      function finish(){
        if(blob)URL.revokeObjectURL(blob);
        el.remove();
        const entry=globalThis['ns:'+name];
        if(entry)resolve(entry);
        else{loading.delete(name);reject(Error('无法载入本地组件 '+name))}
      }
      el.onload=el.onerror=finish;
      el.src=blob||name+'.js';
      document.head.append(el);
    });
    loading.set(name,job);
    return job;
  };
})();
async function loadPptxImporter(){return (await loadLocalModule('pptx-read')).PptxImporter}
