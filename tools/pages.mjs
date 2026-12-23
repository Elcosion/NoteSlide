// Publish the verified offline editor only when its sample payload is empty.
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
const sample = JSON.parse(script.match(/^const sample=(.*)$/m)[1]);
assert.equal(sample.slides.length,0);
assert.deepEqual(sample.assets,{});
assert.doesNotMatch(script, /"cee-\d+-\d+"/i);
cpSync('site', out, {recursive:true});
mkdirSync(join(out,'app'),{recursive:true});
cpSync('dist/index.html',join(out,'app/index.html'));
writeFileSync(join(out,'.nojekyll'), '');
for (const file of ['index.html', 'app/index.html']) assert(readFileSync(join(out,file)).length);
console.log('Built', out, 'with empty sample verified');
