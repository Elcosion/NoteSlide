'use strict';
// Blob URLs belong to a download, never to the document or its history.
function downloadBlob(blob,filename){
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;
  link.download=filename;
  try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),0)}
}
const storage=(()=>{
  const api=window.noteSlideHost;
  let db;
  const originals=new Map();
  async function hydrate(doc){
    await Promise.all(Object.values(doc.assets).map(async a=>{
      if(a.src.startsWith('data:')||originals.has(a.src)) return;
      if(!api||a.src!=='assets/'+a.filename) throw Error('无效内置图片');
      const data=await api.original(a.filename);
      originals.set(a.src,'data:'+a.mimeType+';base64,'+data.toBase64());
    }));
  }
  function source(a){
    if(a.src.startsWith('data:')) return a.src;
    if(!originals.has(a.src)) throw Error('内置图片尚未就绪');
    return originals.get(a.src);
  }
  async function database(){
    if(!db) db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('NoteSlide-v2',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('session');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return db;
  }
  async function local(data){
    const connection=await database();
    return new Promise((resolve,reject)=>{
      const txn=connection.transaction('session',data?'readwrite':'readonly'),store=txn.objectStore('session');
      const req=data?store.put(data,'last'):store.get('last');
      txn.oncomplete=()=>resolve(req.result);
      txn.onabort=()=>reject(txn.error);
    });
  }
  /** @param {object|null} [value] */
  async function styleStore(value){
    if(api)return api.style(value);
    const conn=await database();
    return new Promise((resolve,reject)=>{
      const tx=conn.transaction('session',value===undefined?'readonly':'readwrite');
      const store=tx.objectStore('session'),key='default-style';
      const req=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  return {api,local,source,hydrate,styleStore,database};
})();
