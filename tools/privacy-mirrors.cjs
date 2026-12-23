'use strict';
// Real GUI edits and downloads. Independently inspect all entries via Python.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const cp=require('node:child_process'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const root=path.resolve('output/v4.0');
fs.mkdirSync(root,{recursive:true});
const dir=fs.mkdtempSync(root+'/mirrors-'),file=n=>path.join(dir,n);
const source=pathToFileURL(path.resolve('dist/index.html')).href;
const exe=path.resolve('release/NoteSlide-win32-x64-4.0.0/NoteSlide.exe');
const env={...process.env,USERPROFILE:dir,TEMP:dir,TMP:dir,LOCALAPPDATA:dir,APPDATA:dir,PYTHONUTF8:'1'};
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const results=[];
function inspect(filename){
  const script=`
import sys,json,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
 entries=z.infolist()
 assert len(entries)==len({i.filename for i in entries})
 raw=[(i.filename,z.read(i)) for i in entries]
 doc=json.loads(z.read("project.json"))
 print(json.dumps(dict(entries=len(raw),hits=[n for n,b in raw if "P0_PRIVATE_" in n or b"P0_PRIVATE_" in b],
    title=doc["meta"]["title"],meeting=doc["meta"]["meetingAndDate"],updatedAt=doc["meta"].get("updatedAt"),extra=sorted(set(doc["meta"])-{"title","meetingAndDate"}),
    body="拖住便签顶边，移到另一张卡的边缘分栏，移到中央互换位置。" in json.dumps(doc["slides"],ensure_ascii=False),pages=len(doc["slides"]))))
`;
  return JSON.parse(cp.execFileSync(process.env.PYTHON||'python',['-c',script,filename],{encoding:'utf8',windowsHide:true}));
}
async function edit(p,role,value){
  const fields=p.locator('#deck .active .field');
  const index=await fields.evaluateAll((els,role)=>els.findIndex(e=>e.binding?.model.role===role),role);
  assert(index>=0,role);
  const field=fields.nth(index);
  await field.click();await p.keyboard.press('Control+a');await p.keyboard.insertText(value);
  await p.keyboard.press('Escape');
  assert.equal(await field.textContent(),value);
}
async function run(channel,scene){
  const key=channel+'-'+scene;
  const ctx=await chromium.launchPersistentContext(file(key),{offline:true,acceptDownloads:true,channel,headless:true,viewport:{width:1480,height:920}});
  try{
    const p=await ctx.newPage(),errors=[];
    p.setDefaultTimeout(10000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))});
    p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url().slice(0,100))});
    await p.goto(source);await p.waitForSelector('body[data-ready]');
    await p.evaluate(async()=>{completeDeck();await host.hydrate();await document.fonts.ready});
    if(scene==='A'){
      await edit(p,'cover-title','P0_PRIVATE_COVER');
      await edit(p,'cover-eyebrow','P0_PRIVATE_MEETING');
      await p.check('#backup');
    }else{
      await p.evaluate(()=>deletePages());
      await edit(p,'page-title','P0_PRIVATE_HEADER');
      await p.uncheck('#titleVisible');
    }
    await p.waitForFunction(()=>host.idle());
    const original=file(key+'.noteslide');
    const snapshot=async()=>p.evaluate(()=>archive.parts(project)['project.json'].toBase64());
    const json=await snapshot();
    fs.writeFileSync(original,Buffer.from(await p.evaluate(()=>archive.pack(project).toBase64()),'base64'));
    const digest=sha(original),input=inspect(original);
    const raw=JSON.parse(Buffer.from(json,'base64'));
    assert.equal(input.title,scene==='A'?'P0_PRIVATE_COVER':'P0_PRIVATE_HEADER');
    if(scene==='A'){assert.equal(input.meeting,'P0_PRIVATE_MEETING');assert(raw.slides[0].isBackup)}
    else assert(raw.slides[0].hiddenHeader.some(n=>n.role==='page-title'));
    const verify=async(output,route,author,audit)=>{
      const check=inspect(output);
      assert.deepEqual(check.hits,[],output);assert(check.body);assert.equal(check.pages,4);
      assert.equal(check.title,scene==='A'?'用便签分栏，用自由层标重点':'公开演示文稿');
      assert.equal(check.meeting,'');
      assert.equal(sha(original),digest);assert.equal(await snapshot(),json);
      assert.equal(Object.keys(audit.after).length,8);
      // A GUI edit stamps updatedAt. Respect the user's opt-out; it is
      // correct for the audit to keep reporting this retained timestamp.
      const {author:retained,...mandatory}=audit.after;
      assert(Object.values(mandatory).every(n=>n===0),JSON.stringify(audit.after));
      assert.equal(retained,author?0:1);
      if(!author){
        assert(raw.meta.updatedAt);assert.equal(check.updatedAt,raw.meta.updatedAt);
        assert.deepEqual(check.extra,['updatedAt']);
      }
      assert(audit.before.hidden>=2);
      console.log(route,scene,author,check.entries,'entries clean');
      results.push({route,scene,author,sourceUnchanged:true,sourceSHA256:digest,...check,before:audit.before,after:audit.after});
    };
    if(channel==='chrome'){
      const dest=file(key+'-cli.noteslide');
      const log=cp.execFileSync(exe,['--cli','sanitize',original,'-o',dest],{env,windowsHide:true,encoding:'utf8',timeout:40000});
      await verify(dest,'CLI',true,JSON.parse(log).audit);
    }
    for(const author of [true,false]){
      await p.click('#fileMenu');await p.click('#sanitize');await p.waitForSelector('#publicAudit');
      const before=await p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#publicAudit label')].map(l=>[l.querySelector('input').name,Number(l.querySelector('strong').textContent)])));
      if(!author)await p.uncheck('#publicAudit input[name=author]');
      assert.equal(await p.isChecked('#publicAudit input[name=author]'),author);
      const download=p.waitForEvent('download');
      await p.click('#makePublic');
      const dest=file(key+'-'+author+'.noteslide');
      await (await download).saveAs(dest);
      const after=await p.evaluate(async b64=>{
        const {doc}=await archive.open(Uint8Array.fromBase64(b64));
        return Privacy.audit(doc,a=>Uint8Array.fromBase64(storage.source(a).split(',')[1]));
      },fs.readFileSync(dest).toString('base64'));
      await verify(dest,channel,author,{before,after});
    }
    assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
}
(async()=>{
  console.log(dir);
  for(const c of ['chrome','msedge'])for(const s of ['A','B'])await run(c,s);
  assert.equal(results.length,10);
  fs.writeFileSync('artifacts/v4.0/privacy_mirrors.json',JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
