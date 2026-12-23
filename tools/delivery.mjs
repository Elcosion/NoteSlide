import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out='output/v4.0/',art='artifacts/v4.0/',root='release/NoteSlide-win32-x64-4.0.0/';
const json=f=>JSON.parse(fs.readFileSync(out+f+'.json','utf8').replace(/^\uFEFF/,''));
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const smoke=process.argv.includes('--smoke');
const setup=json('package/release'),isolated=smoke?null:json('package/isolated'),tested=smoke?null:json('package/tested');
const portable=json('package/portable'),pe=json('pe'),launch=json('portable');
const version=JSON.parse(fs.readFileSync('package.json')).version;
assert.equal(version,pe.fields.ProductVersion);
assert.equal(version,JSON.parse(fs.readFileSync(root+'resources/app/package.json')).version);
assert.equal(hash('ai/schema/ai-deck.schema.json'),hash(root+'resources/app/ai-deck.schema.json'));
assert.equal(launch.sha256,portable.hash);
assert.equal(launch.stamp,portable.stamp);
assert.deepEqual(launch.errors,[]);
assert.deepEqual(launch.external,[]);
const cache=path.join(launch.root,'Local Data','NoteSlide-Portable',version,portable.stamp);
for(const pkg of [setup,portable]){
  assert.equal(pkg.hash,hash(pkg.file));
  assert.equal(pkg.hash,pe.wrappers.find(x=>x.file.endsWith(pkg.file.split('\\').at(-1))).sha256);
  assert.deepEqual(pkg.manifest,setup.manifest);
  if(isolated)assert.deepEqual(pkg.manifest,isolated.manifest);
}
if(!smoke){
  assert.equal(tested.setupHash,isolated.hash);
  assert.equal(tested.previousProgId,'restored');
  assert.equal(tested.previousTemplateProgId,'restored');
  assert(tested.optOut&&tested.launchOption&&tested.customPath&&tested.blockedWhenLocked===2);
  assert(!fs.existsSync(tested.folder));
  assert.equal(tested.files,Object.keys(setup.manifest).length);
}
let total=0;
for(const [file,expected] of Object.entries(setup.manifest)){
  assert.equal(hash(root+file),expected,file);
  assert.equal(hash(path.join(cache,file)),expected,'Portable payload: '+file);
  total+=fs.statSync(root+file).size;
}
assert.equal(setup.uncompressedBytes,total);
assert.deepEqual(fs.readdirSync(root+'locales').sort(),['en-US.pak','zh-CN.pak']);
assert.equal(hash(root+'NoteSlide.exe'),pe.sha256);
assert.equal(hash(art+'exe_icon_extracted.png'),hash('dist/NoteSlide.png'));
if(!smoke)for(const image of ['wizard','wizard_finished']){
  const file=out+'package/'+image+'.png';
  assert(fs.statSync(file).size>6000,'Blank installer screenshot');
  fs.copyFileSync(file,art+image+'.png');
}
const downloads=[...pe.wrappers.map(x=>x.file),'dist/index.html'];
const sums=art+'SHA256SUMS.txt';
fs.writeFileSync(sums,downloads.map(f=>hash(f)+'  '+f+'\n').join(''));
const paths=[...downloads,root+'NoteSlide.exe',
  ...fs.readdirSync(art,{withFileTypes:true}).filter(f=>f.isFile()).map(f=>art+f.name)];
const files=Object.fromEntries(paths.map(f=>[f,{size:fs.statSync(f).size,sha256:hash(f)}]));
const lines=fs.readFileSync(sums,'utf8').trimEnd().split('\n');
assert.equal(lines.length,3);
for(const [i,row] of lines.entries()){
  const [digest,name]=row.split('  ');
  assert.equal(name,downloads[i]);
  assert.equal(digest,files[name].sha256);
}
const report={files,installerRoundTrip:!smoke,packageFiles:Object.keys(setup.manifest).length,verifiedCacheFiles:Object.keys(portable.manifest).length,uncompressedBytes:total,stamp:portable.stamp,setupBytes:setup.bytes,portableBytes:portable.bytes};
fs.writeFileSync(out+'delivery.json',JSON.stringify(report,null,2));
console.log('Verified payload files',report.packageFiles,'unpacked',total,'setup',setup.bytes,'portable',portable.bytes,'stamp',portable.stamp);
