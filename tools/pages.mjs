// Assemble only public files. The release build carries legacy sample media
// for importing early, non-portable JSON projects. Keep it out of Pages.
import {cpSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, join} from 'node:path';
import assert from 'node:assert/strict';

const out = resolve(process.argv[2] || '_site');
const html = readFileSync('dist/index.html','utf8').replace(/\r\n/g, '\n');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert(script, 'Missing application script');
const hash = s => 'sha256-' + createHash('sha256').update(s).digest('base64');
assert(html.includes(hash(script)), 'Unexpected source script integrity');
const publicScript = script.replace(/^const sample=(\{[^\n]+\})$/m, (_, data) => {
  const sample = JSON.parse(data);
  assert.equal(sample.slides.length, 0);
  sample.assets = {};
  return 'const sample=' + JSON.stringify(sample);
});
assert.match(publicScript, /^const sample=.*"assets":\{\}/m);
assert.doesNotMatch(publicScript, /"cee-\d+-\d+"/i);
assert(!Object.keys(JSON.parse(publicScript.match(/^const sample=(.*)$/m)[1]).assets).length);
const page = html.replace(hash(script), hash(publicScript)).replace(script, () => publicScript);
cpSync('site', out, {recursive:true});
mkdirSync(join(out,'app'),{recursive:true});
writeFileSync(join(out,'app/index.html'), page);
writeFileSync(join(out,'.nojekyll'), '');
for (const file of ['index.html', 'app/index.html']) assert(readFileSync(join(out,file)).length);
console.log('Built', out, 'with embedded sample media removed');
