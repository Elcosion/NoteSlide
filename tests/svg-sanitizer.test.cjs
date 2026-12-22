'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const clean=vm.runInNewContext(fs.readFileSync('src/core/svg-sanitizer.js','utf8')+';sanitizeSvg');
test('preserves CSS motion and printable layer geometry',()=>{
  const original='<svg viewBox="0 0 100 80"><style>@keyframes pulse{to{opacity:1}}</style><path d="M1 2" data-print-frame="true"/></svg>';
  assert.match(clean(original),/@keyframes pulse/);
  assert.match(clean(original,true),/animation-play-state:paused/);
  assert.match(clean(original,true),/data-print-frame="true"/);
  assert.equal(clean(clean(original)),clean(original));
});
test('retains gradient fragments and local symbols only',()=>{
  const cleanSvg=clean('<svg><use xlink:href="#a"/><path fill="url(#b)"/><use href="https://example.com"/></svg>');
  assert.match(cleanSvg,/href="#a"/);assert.match(cleanSvg,/url\(#b\)/);assert(!cleanSvg.includes('example'));
});
test('strips active content and remote CSS',()=>{
  const result=clean('<svg onload="blocked"><script>blocked</script><foreignObject><img src="blocked"/></foreignObject><style>@import "blocked";</style><path fill="url(//blocked)" onClick="blocked"/><image href="blocked"/><a href="blocked"><text>blocked</text></a></svg>');
  assert(!result.includes('blocked'));
});
test('rejects malformed and ambiguous XML',()=>{
  for(const bad of ['<svg>','<html/>','<svg/><svg/>','<!DOCTYPE svg><svg/>','<svg><style><g/></style></svg>','<svg><g></svg>'])assert.throws(()=>clean(bad));
});
test('animated example vector scenes sanitize without external links',()=>{
  const image=clean(fs.readFileSync('ai/examples/residual.svg','utf8'),true);
  assert(image.includes('animation:none'));assert(image.includes('<circle'));
});
