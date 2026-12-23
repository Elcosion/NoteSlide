import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {NtExecutable,NtExecutableResource,VersionInfo} from '../resources/packaging/resedit.mjs';
import zip from '../src/vendor/fflate.js';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const root='release/NoteSlide-win32-x64-5.0.0/';
const exe=root+'NoteSlide.exe';
const dest='artifacts/v5.0/';
const hash=data=>createHash('sha256').update(data).digest('hex');
const read=path=>fs.readFileSync(path);
const parse=buf=>NtExecutableResource.from(NtExecutable.from(buf,{ignoreCert:true})).entries;
const src=zip.unzipSync(read('resources/runtime/electron.zip'),{filter:f=>f.name==='electron.exe'})['electron.exe'];
const original=parse(src).filter(e=>e.type===3).map(e=>hash(Buffer.from(e.bin)));
const binary=read(exe);
const entries=parse(binary);
const group=entries.filter(e=>e.type===14);
assert.equal(group.length,1);
const headers=Buffer.from(group[0].bin);
const app=read('dist/NoteSlide.ico');
assert.equal(headers.readUInt16LE(4),7);
assert.equal(entries.filter(e=>e.type===3).length,7);
assert.equal(group[0].id,1);
const sizes=[16,24,32,48,64,128,256],iconHashes=[];
let extracted;
for(const [index,size] of sizes.entries()){
  const offset=6+14*index,i=6+16*index;
  const id=headers.readUInt16LE(offset+12);
  const resource=entries.find(e=>e.id===id&&e.type===3&&e.lang===group[0].lang);
  const bytes=Buffer.from(resource.bin);
  assert.equal(headers[offset]||256,size);
  assert.equal(headers.readUInt32LE(offset+8),bytes.length);
  assert.equal(bytes.readUInt32BE(16),size);
  assert.equal(bytes.readUInt32BE(20),size);
  const start=app.readUInt32LE(i+12);
  assert(bytes.equals(app.subarray(start,start+app.readUInt32LE(i+8))));
  assert(!original.includes(hash(bytes)));
  iconHashes.push(hash(bytes));
  extracted=bytes;
}
assert(new Set(iconHashes).size===7);
assert(extracted.equals(read('dist/NoteSlide.png')));
const doc=read('dist/doc.ico'),tpl=read('dist/tpl.ico');
assert(!tpl.equals(doc)&&!tpl.equals(app)&&tpl.readUInt16LE(4)===7);
assert(!doc.equals(app)&&doc.readUInt16LE(4)===7);
for(const [name,data] of [['app',app],['doc',doc],['tpl',tpl]])assert(read(root+'resources/app/assets/'+name+'.ico').equals(data));
fs.mkdirSync(dest,{recursive:true});
// The deterministic rasterizer emits 8-bit RGBA, a single IDAT and unfiltered rows.
assert.equal(extracted.toString('ascii',37,41),'IDAT');
const raw=inflateSync(extracted.subarray(41,41+extracted.readUInt32BE(33)));
let blue=0;
for(let j=0;j<256;j++){
  let off=j*1025;
  assert.equal(raw[off++],0);
  for(let i=0;i<256;i++,off+=4){
    const [r,g,b,a]=raw.subarray(off,off+4);
    if(a>230 && r<84 && g>75 && g<180 && b>215)blue++;
  }
}
const ratio=blue/65536;
assert(ratio>.40,'NoteSlide brand color absent');
const versions=VersionInfo.fromEntries(entries);
assert.equal(versions.length,1);
const expected={ProductName:'NoteSlide',FileDescription:'NoteSlide 科研演示编辑器',FileVersion:'5.0.0.0',
  ProductVersion:'5.0.0',InternalName:'NoteSlide',OriginalFilename:'NoteSlide.exe'};
const fields=versions[0].getStringValues({lang:1033,codepage:1200});
for(const [key,value] of Object.entries(expected))assert.equal(fields[key],value);
assert.equal(versions[0].fixedInfo.fileVersionMS,(5<<16)|0);
assert.equal(versions[0].fixedInfo.productVersionMS,(5<<16)|0);
assert.equal(versions[0].fixedInfo.fileVersionLS,0);
assert.equal(versions[0].fixedInfo.productVersionLS,0);
const native=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  "$ErrorActionPreference='Stop'; Add-Type -Path (Resolve-Path tools/IconResources.cs) -ReferencedAssemblies System.Drawing; "+
  "$exe=(Resolve-Path $env:NOTESLIDE_EXE).Path; (16,24,32,48,64,128,256 | ForEach-Object { [IconResources]::BlueFraction($exe,$_) }) | ConvertTo-Json"],
  {windowsHide:true,encoding:'utf8',env:{...process.env,NOTESLIDE_EXE:exe}}));
assert.equal(native.length,7); assert(native.every(v=>v>.40));
const result={exe,sha256:hash(binary),fields,groups:group.length,sizes,iconHashes,original,blue,ratio,native};
if(process.argv.includes('--all')){
  result.wrappers=[];
  for(const variant of ['Portable','Setup']){
    const file='release/NoteSlide-'+variant+'-5.0.0-x64.exe';
    const data=read(file),all=parse(data);
    const groups=all.filter(x=>x.type===14);
    assert.equal(groups.length,1);
    const ids=Buffer.from(groups[0].bin);
    assert.equal(ids.readUInt16LE(4),7);
    const frames=all.filter(x=>x.type===3);
    assert.equal(frames.length,7);
    const found=new Set();
    for(let i=0;i<7;i++){
      const h=6+i*14,id=ids.readUInt16LE(h+12),size=ids[h]||256;
      const frame=frames.find(item=>item.id===id&&item.lang===groups[0].lang);
      assert.equal(hash(Buffer.from(frame.bin)),iconHashes[sizes.indexOf(size)]);
      found.add(size);
    }
    assert.equal(found.size,7);
    const infos=VersionInfo.fromEntries(all);
    assert.equal(infos.length,1);
    const meta=infos[0].getStringValues({lang:1033,codepage:1200});
    assert.equal(meta.FileVersion,expected.FileVersion);
    assert.equal(meta.ProductName,expected.ProductName);
    assert.equal(meta.ProductVersion,expected.ProductVersion);
    for(const field of ['fileVersionMS','fileVersionLS','productVersionMS','productVersionLS']){
      assert.equal(infos[0].fixedInfo[field],versions[0].fixedInfo[field]);
    }
    result.wrappers.push({file,sha256:hash(data),fields:meta,blue,ratio,sizes});
  }
}
fs.writeFileSync(dest+'exe_icon_extracted.png',extracted);
fs.mkdirSync('output/v5.0',{recursive:true});
fs.writeFileSync('output/v5.0/pe.json',JSON.stringify(result,null,2));
console.log('PE and Windows index 0 OK',sizes,ratio,native,fields);
