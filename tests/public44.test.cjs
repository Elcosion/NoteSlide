'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {zipSync,unzipSync,strToU8}=require('../src/vendor/fflate.js');
const {auditPublic}=require('../src/core/public-auditor');
const P=vm.runInNewContext(['schema','privacy'].map(k=>fs.readFileSync('src/core/'+k+'.js','utf8')).join('\n')+'\nPrivacy',{structuredClone,TextDecoder});
const doc=text=>({blocks:[{runs:[{type:'text',text}]}]});
const deck=()=>({schemaVersion:4,meta:{title:'Visible',meetingAndDate:''},assets:{},slides:[
  {id:'s',elements:[{type:'text',role:'page-title',doc:doc('Visible')}],cards:{},bento:null}
]});
function pack(d,entries={},extra={}){
  return zipSync({'manifest.json':strToU8(JSON.stringify({kind:'deck',schemaVersion:4,slideCount:d.slides.length,...extra})),
    'project.json':strToU8(JSON.stringify(d)),...entries});
}
test('public projection removes unknown fields recursively, including merged cells and AI data',()=>{
  const d=deck(),s=d.slides[0];
  d.aiInstructions=s.aiInstructions='PRIVATE';s.elements[0].manualOverrides={size:true};
  s.extra='PRIVATE';d.unknown='PRIVATE';d.theme={palette:[],surface:{customTag:'PRIVATE'}};
  s.elements[0].doc.blocks[0].runs[0].cachedValue='PRIVATE';
  s.aiLock={reason:'PRIVATE'};d.dataBindings={k:{localPath:'PRIVATE'}};
  s.freeElements=[{id:'x',type:'free-table',rect:{x:0,y:0,w:80,h:80,more:'PRIVATE'},
    table:{type:'table',rows:[[doc('Keep'),doc('PRIVATE')]],merges:[{row:0,col:0,rowSpan:1,colSpan:2}],dataSource:{fileHash:'PRIVATE'}}}];
  const clean=P.prepare(d,P.defaults);
  assert.match(JSON.stringify(d),/PRIVATE/);
  assert.match(JSON.stringify(clean),/Keep/);
  assert.doesNotMatch(JSON.stringify(clean),/PRIVATE/);
});
test('public verifier inspects the ZIP directly and rejects stale mirrors, private links and residual entries',()=>{
  const d=deck();
  assert.equal(auditPublic(pack(d),unzipSync).ok,true);
  d.slides[0].notes='secret';d.meta.title='Former heading';d.slides[0].isBackup=true;
  d.slides[0].elements[0].doc=doc('Contact sample@example.test at C:\\synthetic\\demo');
  const r=auditPublic(pack(d,{'assets/left.svg':strToU8('<svg/>'),'extras.txt':strToU8('hidden')},{owner:'sample'}),unzipSync);
  assert.equal(r.ok,false);
  for(const code of ['LOCAL_PATH','CONTACT','NOTES','BACKUP','ORPHAN_ENTRY','UNEXPECTED_ENTRY','STALE_MIRROR','UNDECLARED_FIELD'])assert.ok(r.counts[code],code);
  assert.doesNotMatch(JSON.stringify(r),/sample@example/);
  assert.equal(auditPublic(new Uint8Array(4),unzipSync).ok,false);
});
test('auditor rejects hidden SVG and metadata independently of renderer; transient keyframe fades allowed',()=>{
  const d=deck();
  d.assets.a={id:'a',src:'assets/a.svg'};
  d.slides[0].freeElements=[{type:'free-image',imageAssetId:'a'}];
  const read=body=>auditPublic(pack(d,{'assets/a.svg':strToU8('<svg>'+body+'</svg>')}),unzipSync);
  assert.equal(read('<style>@keyframes fade{0%{opacity:0}100%{opacity:1}}</style><text>Label</text>').ok,true);
  for(const part of ['<g display="none"/>','<path style="opacity: 0.00"/>','<g visibility="hidden"/>','<style>.hide{display:none!important}</style>']){
    assert.ok(read(part).counts.SVG_HIDDEN,part);
  }
  assert.ok(read('<!--sample-->').counts.IMAGE_METADATA);
  assert.ok(read('<metadata>author</metadata>').counts.IMAGE_METADATA);
});
test('orphaned EXIF image cannot disappear in a normalizing import',()=>{
  const img=new Uint8Array([255,216,255,225,0,8,69,120,105,102,0,0,255,217]);
  const r=auditPublic(pack(deck(),{'assets/lost.jpg':img}),unzipSync);
  assert.ok(r.counts.IMAGE_METADATA);
  assert.ok(r.counts.ORPHAN_ENTRY);
});

test('player subset drops footer linked to excluded cover, keeps independent footer',()=>{
  const d=deck(),pages=d.slides;
  d.slides=[{id:'hidden',sourceTemplate:'cover-minimal',elements:[{role:'cover-eyebrow',type:'text',doc:doc('PRIVATE')}],isBackup:true},...pages];
  d.footer={text:'PRIVATE',showFooterText:true};
  assert.equal(P.subset(d,pages).footer.text,'');
  assert.equal(d.footer.text,'PRIVATE');
  d.footer.text='Editorial footer';
  assert.equal(P.subset(d,pages).footer.text,'Editorial footer');
});
test('only canonical asset UUID paths are exempt from numeric contact heuristics',()=>{
  const d=deck(),id='aae4a32a-5a70-44f5-90a1-19331155047d';
  d.assets[id]={id,filename:'figure-'+id+'.svg',src:'assets/'+id+'.svg'};
  d.slides[0].freeElements=[{type:'free-image',imageAssetId:id}];
  const read=()=>auditPublic(pack(d,{['assets/'+id+'.svg']:strToU8('<svg/>')}),unzipSync);
  assert.equal(read().ok,true);
  d.assets[id].filename='contact-19331155047.svg';
  assert.equal(read().counts.CONTACT,1);
});
test('public player is independently checked for script integrity, private data and outgoing URLs',()=>{
  const script='void 0',digest=require('node:crypto').createHash('sha256').update(script).digest('base64');
  const doc=`<!doctype html><meta content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-${digest}'; base-uri 'none'; form-action 'none'"><body><main id="screen"><article>Public</article></main><script>${script}</script></body></html>`;
  const audit=html=>auditPublic(strToU8(html),unzipSync);
  assert.equal(audit(doc).ok,true);
  for(const hidden of ['<img src="https://example.invalid/">','{"notes":"SECRET"}','<script>void 0</script>','<img src="data:image/svg+xml;base64,'+Buffer.from('<svg><g visibility="hidden"/></svg>').toString('base64')+'">']){
    assert.equal(audit(doc.replace('Public',hidden)).ok,false);
  }
  assert.equal(audit(doc.replace(script,'void 1')).ok,false);
});