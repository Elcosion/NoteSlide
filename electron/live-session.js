'use strict';
const http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const host='127.0.0.1';
const methods=new Set('get_editor_state get_task get_design_preferences get_outline get_slide get_element get_changes_since measure_element render_debug_overlay render_region apply_operations snapshot'.split(' '));
function sessionPath(){
  const base=process.env.LOCALAPPDATA||path.join(require('node:os').homedir(),'AppData','Local');
  return path.join(base,'NoteSlide','runtime','session.json');
}
function descriptor(file){
  try{
    const d=JSON.parse(fs.readFileSync(file,'utf8'));
    if(d.host===host&&Number.isInteger(d.port)&&d.port>0&&d.port<65536&&/^[0-9a-f]{64}$/.test(d.sessionToken))return d;
  }catch{}
  return null;
}
function bridge(dispatch,file=sessionPath()){
  let active;
  async function enable(){
    if(active)return;
    const token=randomBytes(32).toString('hex');
    const server=http.createServer({maxHeaderSize:4096,requestTimeout:15000},async(req,res)=>{
      const reply=(status,data)=>{
        if(res.destroyed||res.writableEnded)return;
        res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'});
        res.end(JSON.stringify(data));
      };
      const credential=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+token);
      if(!active||active.token!==token||req.socket.remoteAddress!==host||req.headers.host!==host+':'+active.port||
        req.headers.origin!=null||req.headers['sec-fetch-site']!=null||req.method!=='POST'||req.url!=='/v1/session'||
        req.headers['content-type']!=='application/json'||credential.length!==expected.length||!timingSafeEqual(credential,expected))
        return reply(403,{error:'UNAUTHORIZED'});
      let raw='';
      req.setEncoding('utf8');
      try{
        for await(const part of req){
          raw+=part;
          if(raw.length>48*1024*1024)return reply(413,{error:'REQUEST_TOO_LARGE'});
        }
        const msg=JSON.parse(raw);
        if(!methods.has(msg?.method)||!msg.params||typeof msg.params!=='object'||Array.isArray(msg.params))return reply(400,{error:'INVALID_METHOD'});
        if(active?.token!==token)return reply(403,{error:'DISABLED'});
        const result=await dispatch(msg);
        return reply(200,result);
      }catch(e){return reply(400,{error:String(e.message||'INVALID_REQUEST').slice(0,400)})}
    });
    server.maxConnections=16;
    await new Promise((yes,no)=>{server.once('error',no);server.listen(0,host,()=>yes(true))});
    const port=/** @type {import('node:net').AddressInfo} */(server.address()).port;
    try{
      const dir=path.dirname(file);
      // Per-user LocalAppData inherits the user's private Windows profile ACL.
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      if(fs.lstatSync(dir).isSymbolicLink())throw Error('会话目录不可为符号链接');
      const tmp=file+'.'+randomBytes(8).toString('hex');
      fs.writeFileSync(tmp,JSON.stringify({host,port,pid:process.pid,sessionToken:token}),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
      active={token,port,server};
    }catch(e){server.close();throw e}
  }
  function close(){
    if(!active)return;
    const {token,server}=active;active=null;
    server.close();server.closeAllConnections();
    try{if(descriptor(file)?.sessionToken===token)fs.unlinkSync(file)}catch{}
  }
  return {enable,close,enabled:()=>!!active};
}
function bindLive({app,windows,handle,sessions,canonical,notify}){
  const pref=path.join(app.getPath('userData'),'local-ai.json');
  let recent,chain=Promise.resolve();
  app.on('browser-window-focus',(_,win)=>{if(windows.has(win.webContents.id))recent=win.webContents.id});
  const api=bridge(async msg=>{
    const current=windows.get(recent)||[...windows.values()].at(-1);
    if(!current?.ready||current.win.isDestroyed())throw Error('EDITOR_NOT_READY');
    if(msg.file){
      if(typeof msg.file!=='string'||!path.isAbsolute(msg.file)||/^[\\/]{2}/.test(msg.file))throw Error('INVALID_FILE');
      const key=canonical(msg.file);
      const target=[...sessions.values()].find(t=>t.file&&canonical(t.file)===key);
      if(target){
        if(current!==target.client)throw Error('INACTIVE_DOCUMENT: 请激活所需文稿');
        msg.file=target.file;
      }
    }
    const expression='LiveEditor.dispatch(JSON.parse('+JSON.stringify(JSON.stringify(msg))+'))';
    const response=await current.win.webContents.executeJavaScript(expression);
    if(response?.mismatch&&msg.file){
      for(const client of windows.values()){
        if(client===current||!client.ready)continue;
        if(await client.win.webContents.executeJavaScript('LiveEditor.owns('+JSON.stringify(msg.file)+')'))throw Error('INACTIVE_DOCUMENT: 请激活所需文稿');
      }
    }
    return response;
  });
  let allowed=true;
  try{allowed=JSON.parse(fs.readFileSync(pref,'utf8')).enabled===true}catch(e){if(e.code!=='ENOENT')allowed=false}
  const set=next=>{
    chain=chain.catch(()=>{}).then(async()=>{if(next)await api.enable();else api.close()});
    return chain;
  };
  if(allowed)set(true).catch(()=>console.warn('本地协作服务未启动'));
  const feedback=require('./feedback').store();
  handle('feedback',(_,action,file,value,changes,guard)=>{
    if(action==='confirm')return feedback.confirm(value);
    if(action==='clear')return feedback.confirm(null);
    if(action==='baseline')return feedback.baseline(file);
    if(action==='report')return feedback.report(file,changes);
    if(action==='deliver')return feedback.report(file,changes,value,guard);
    throw Error('未知反馈操作');
  });
  handle('live-session',async(_,next)=>{
    if(typeof next==='boolean'){
      await set(next);
      for(const {win,ready} of windows.values())if(ready&&!win.isDestroyed())notify(win,'liveChanged',api.enabled());
      fs.writeFileSync(pref,JSON.stringify({enabled:next}));
    }else await chain.catch(()=>{});
    return api.enabled();
  });
  app.on('before-quit',()=>{if(windows.size===0)api.close()});
  app.on('will-quit',api.close);process.once('exit',api.close);
}
async function requestLive(method,params={},file='',session=sessionPath()){
  const state=descriptor(session);
  if(!state)return null;
  const data=Buffer.from(JSON.stringify({method,params,file}));
  return new Promise((resolve,reject)=>{
    const req=http.request({host,port:state.port,method:'POST',path:'/v1/session',agent:false,
      headers:{Authorization:'Bearer '+state.sessionToken,'Content-Type':'application/json','Content-Length':data.length}},res=>{
      const pieces=/** @type {Buffer[]} */([]);
      res.on('data',part=>pieces.push(part));
      res.on('error',reject);
      res.on('end',()=>{
        try{
          const result=JSON.parse(Buffer.concat(pieces).toString());
          if(res.statusCode!==200||result?.error)throw Object.assign(Error(result.error||'SESSION_ERROR'),{details:result});
          resolve(result?.mismatch?null:result);
        }catch(e){reject(e)}
      });
    });
    req.setTimeout(90000,()=>req.destroy(Error('SESSION_TIMEOUT')));
    req.once('error',err=>/** @type {any} */(err).code==='ECONNREFUSED'?resolve(null):reject(err));
    req.end(data);
  });
}
module.exports={methods,bindLive,requestLive,bridge,sessionPath};
