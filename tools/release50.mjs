// Local release evidence only. No network or publication.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const base='artifacts/v5.0/',out='output/v5.0/';
const read=file=>fs.readFileSync(file);
const digest=file=>createHash('sha256').update(read(file)).digest('hex');
const info=file=>JSON.parse(read(file).toString());
const files=['Portable','Setup'].map(type=>'release/NoteSlide-'+type+'-5.0.0-x64.exe').concat('dist/index.html');
const records=files.map(path=>({path,bytes:fs.statSync(path).size,sha256:digest(path)}));
const checks=['portable','release'].map(kind=>info(out+'package/'+kind+'.json'));
assert.deepEqual(checks[0].manifest,checks[1].manifest);
for(const [i,pack] of checks.entries()){
  assert.equal(pack.hash,records[i].sha256);
  assert.equal(pack.bytes,records[i].bytes);
}
for(const [file,hash] of Object.entries(checks[0].manifest))assert.equal(digest('release/NoteSlide-win32-x64-5.0.0/'+file),hash);
for(const [file,hash] of Object.entries(info(base+'public_audit_report.json').sha256))assert.equal(digest(base+file),hash);
let i=0;
const site=read('site/index.html').toString().replace(/Windows x64 · v5\.0\.0 · [\d.]+ MiB[\s\S]*?<\/article>/g,card=>{
  const r=records[i++];
  assert(card.includes(r.path.slice('release/'.length)));
  return card.replace(/[\d.]+ MiB/,(r.bytes/1048576).toFixed(1)+' MiB').replace(/[\da-f]{64}/gi,r.sha256);
});
assert.equal(i,2);
fs.writeFileSync('site/index.html',site);
fs.writeFileSync(base+'SHA256SUMS.txt',records.map(r=>r.sha256+'  '+r.path+'\n').join(''));
fs.writeFileSync(base+'payload.json',JSON.stringify({files:records,stamp:checks[0].stamp,matchedFiles:Object.keys(checks[0].manifest).length,manifest:checks[0].manifest},null,2));
console.log(records);
