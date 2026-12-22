import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zip from '../src/vendor/fflate.js';
const art='artifacts/v3.1/',tmp='output/m8/';
fs.mkdirSync(art,{recursive:true});fs.mkdirSync(tmp,{recursive:true});
function cli(args,input,ok=true){
  const result=spawnSync(process.execPath,['bin/noteslide-cli.mjs',...args],{input:JSON.stringify(input),encoding:'utf8',maxBuffer:16*1024*1024,timeout:120000});
  assert.equal(result.status,ok?0:1,result.stderr+result.stdout.slice(0,300));
  return JSON.parse(result.stdout);
}
const save=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');
const source='ai/examples/demo_ai_deck.json',file=art+'ai_generated.noteslide',template=art+'ai_template.nstpl';
const ai=JSON.parse(fs.readFileSync(source));
assert.deepEqual(cli(['schema']),JSON.parse(fs.readFileSync('ai/schema/ai-deck.schema.json')));
if(!process.argv.includes('--reuse')){
  const built=cli(['build',source,'--template',template,'-o',file,'--pdf',art+'ai_generated.pdf','--handout',art+'ai_handout.pdf','--png-dir',art+'ai_generated_pngs','--scale','2']);
  assert.deepEqual(built.diagnostics,[]);assert.equal(built.outputs.pngs.length,5);
}
const result=cli(['check',file]);
assert(result.ok);assert.deepEqual(result.diagnostics,[]);
save(art+'ai_check_clean.json',result);
const long=tmp+'overflow.noteslide';
ai.slides[1].cards[0].caption='校正样本与独立验证样本应分别报告。'.repeat(120);
cli(['build','-','--base','ai/examples','--template',template,'-o',long],ai);
const bad=cli(['check',long]);
for(const code of ['OVERFLOW','FONT_AT_MIN_LIMIT'])assert(bad.diagnostics.some(d=>d.code===code&&d.slideIndex===2),JSON.stringify(bad));
save(art+'ai_check_overflow.json',bad);
const trial=tmp+'limits.noteslide';
const z=cli(['build','-','-o',trial],{slides:[{layout:'two-figure-compare',cards:[{title:'缺图'},{title:'短边',svg:'<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="50"><rect width="2000" height="50"/></svg>'}]}]});
for(const code of ['MISSING_IMAGE','IMAGE_TOO_SMALL'])assert(z.diagnostics.some(d=>d.code===code),JSON.stringify(z));
const before=fs.readFileSync(trial);
cli(['build',source,'-o',trial,'--slides','9'],null,false);
assert(before.equals(fs.readFileSync(trial)));
const items=zip.unzipSync(fs.readFileSync(file)),deck=JSON.parse(Buffer.from(items['project.json']).toString());
const tpl=zip.unzipSync(fs.readFileSync(template)),base=JSON.parse(Buffer.from(tpl['project.json']).toString());
assert.equal(JSON.parse(Buffer.from(tpl['manifest.json'])).kind,'template');
assert.equal(JSON.parse(Buffer.from(items['manifest.json'])).kind,'deck');
for(const k of ['theme','typography','footer','progressBar'])assert.deepEqual(deck[k],base[k]);
assert(Object.keys(items).filter(k=>k.endsWith('.svg')).every(k=>Buffer.from(items[k]).toString().includes('@keyframes')));
assert.equal(deck.slides[1].revealEnabled,true);
const outline=cli(['inspect',file]);
assert.deepEqual(outline.slides[1].cards.map(c=>c.step),[1,2,3]);
assert(outline.slides[1].cards[0].blocks.some(b=>b.crop?.left>0&&b.annotations.length===2));
assert(outline.slides[2].cards[0].blocks.some(b=>b.table?.length===4));
const check=cli(['render',file,'--png-dir',tmp+'selected','--scale','3','--slides','1,6']);
assert.equal(check.outputs.pngs.length,2);
for(const png of check.outputs.pngs)assert.equal(fs.readFileSync(png).readUInt32BE(16),2880);
const legacy={};
// Public CLI check accepts portable archives. Package all five original assets
// with the v1 model, as the pre-v2 raw JSON itself only names relative files.
const v1=JSON.parse(fs.readFileSync('src/project.json'));
const members={'manifest.json':zip.strToU8(JSON.stringify({formatVersion:1,schemaVersion:1,slideCount:v1.slides.length})),
  'project.json':zip.strToU8(JSON.stringify(v1))};
for(const a of Object.values(v1.assets))members[a.src]=fs.readFileSync('src/'+a.src);
fs.writeFileSync(tmp+'v1.noteslide',zip.zipSync(members,{level:0}));
for(const name of [tmp+'v1.noteslide','artifacts/cee_demo.noteslide','output/m7/inputs/m2b_free_demo.noteslide','artifacts/m7/m7_v3_showcase.noteslide']){
  const report=cli(['check',name]);legacy[path.basename(name)]=report;
  assert(report.slideCount>0);
}
save(tmp+'legacy.json',legacy);
cli(['render','artifacts/cee_demo.noteslide','--pdf',tmp+'cee.pdf']);
console.log('Clean, deliberate overflow, minPt, short side, missing asset, bad arguments, legacy v1-v4 and PNG selection passed');
