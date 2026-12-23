'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const P=vm.runInNewContext(fs.readFileSync('src/core/schema.js','utf8')+'\n'+fs.readFileSync('src/core/privacy.js','utf8')+'\nPrivacy',{structuredClone,TextDecoder});
const {libraryStore,create}=require('../electron/library');
test('cleanup works on an isolated clone, preserving alias identities and the original source',()=>{
  const b={imageSource:{localPath:'D:/foo'},imageAssetId:'id',imageCrop:{left:.2}};
  const source={assets:{},meta:{title:'A',author:'B',meetingAndDate:'C'},slides:[{notes:'private',stash:[{private:true}],elements:[b],cards:{a:b}},{isBackup:true}]};
  const original=structuredClone(source);
  const d=P.prepare(source,P.defaults);
  assert.deepEqual(source,original);assert.equal(d.slides.length,1);
  assert.equal(P.refs(d).length,1);assert(!d.slides[0].notes&&!d.slides[0].stash&&!d.meta.author&&!d.slides[0].elements[0].imageSource);
  assert.equal(P.prepare(source,{...P.defaults,notes:false}).slides[0].notes,'private');
  assert.throws(()=>P.prepare({...source,slides:[{isBackup:true}]},P.defaults));
});
test('physical cropping keeps surviving labels, ROI, and clipped arrows in normalized bounds',()=>{
  const b={imageCrop:{left:.25},annotations:[{type:'label',x:.1,y:.5},{type:'label',x:.5,y:.5},{type:'arrow',x1:0,y1:.5,x2:1,y2:.5}],
    magnifiers:[{source:{x:.1,y:.4,w:.35,h:.1},target:{x:.45,y:.45,w:.2,h:.2}}],plotBox:{x:0,y:0,w:1,h:1}};
  P.rebase(b,{width:200,height:100},{left:50,top:25,width:100,height:50});
  assert.equal(b.annotations.length,2);assert.equal(b.annotations[0].x,.5);
  assert.equal(b.annotations[1].x1,0);assert.equal(b.annotations[1].x2,1);
  assert.equal(b.magnifiers[0].source.x,0);assert.equal(b.plotBox.w,1);
  assert.equal(b.imageCrop,undefined);
});
test('JPEG, PNG, WebP and SVG metadata are counted by format',()=>{
  for(const s of ['\xff\xd8\xff\xe1\x00\x08Exif\x00\x00','\x89PNG0123\x00\x00\x00\x00eXIf0123','RIFF0123WEBPEXIF1234','<svg><desc>author</desc></svg>'])
    assert(P.metadata(Buffer.from(s,'latin1')));
  assert(!P.metadata(Buffer.from('<svg><path/></svg>')));
});
test('library persists through restarts and accepts only confined archive identifiers; public export refuses overwrite',()=>{
  const root=path.resolve('output/v4.0/privacy');fs.mkdirSync(root,{recursive:true});
  const dir=fs.mkdtempSync(path.join(root,'store-')),data=Buffer.from('PKsynthetic');
  const init=()=>libraryStore(dir,fs.writeFileSync);
  const entry=init()('add',{name:'demo',type:'page',tags:'methods',bytes:data});
  assert.equal(init()('list')[0].id,entry.id);
  assert.deepEqual(init()('get',entry.id),data);
  assert.throws(()=>init()('get','../not-allowed'));
  const file=path.join(dir,'demo.noteslide');create(file,data);assert.throws(()=>create(file,Buffer.from('PKother')));
  assert.deepEqual(fs.readFileSync(file),data);
});
test('a logo restricted to removed backup slides is discarded too',()=>{
  const d={meta:{},slides:[{hideLogo:true},{isBackup:true}],logo:{assetId:'secret',enabled:true,showOnContent:true}};
  assert(!P.prepare(d,P.defaults).logo);
  assert(P.prepare(d,{...P.defaults,backups:false}).logo);
});
test('hidden footer and its metadata mirror disappear after the last visible backup is removed',()=>{
  const d={meta:{meetingAndDate:'hidden'},footer:{text:'hidden',hideOnCover:true,showFooterText:true},slides:[{sourceTemplate:'cover-minimal'},{isBackup:true}]};
  const clean=P.prepare(d,P.defaults);
  assert.equal(clean.footer.text,'');assert.equal(clean.meta.meetingAndDate,'');
  assert.equal(P.prepare(d,{...P.defaults,backups:false}).footer.text,'hidden');
});

const field=(role,text)=>({type:'text',role,doc:{blocks:[{runs:[{type:'text',text}]}]}});
const mirrors={title:'PRIVATE_TITLE',meetingAndDate:'PRIVATE_MEETING'};
const cover={sourceTemplate:'cover-minimal',isBackup:true,elements:[
  field('cover-title',mirrors.title),field('cover-eyebrow',mirrors.meetingAndDate)
]};
const body={elements:[field('page-title','Public title'),field('page-subtitle','Keep this')]};
const stale=d=>P.audit({...d,meta:{...d.meta,...mirrors}},()=>{}).hidden;
for(const author of [true,false]){
  test('backup cover metadata cannot return via author option '+author,()=>{
    const src={meta:{...mirrors,author:'Byline'},assets:{},slides:[cover,body],footer:{showFooterText:true,text:mirrors.meetingAndDate}};
    const d=P.prepare(src,{...P.defaults,author});
    assert.equal(d.meta.title,'Public title');
    assert.equal(d.meta.meetingAndDate,'');assert.equal(d.footer.text,'');
    assert.equal(d.meta.author,author?undefined:'Byline');
    assert(!JSON.stringify(d).includes('PRIVATE_'));
    assert.equal(P.audit(d,()=>{}).hidden,0);assert.equal(stale(d),2);
    assert.equal(src.meta.title,mirrors.title);assert.equal(src.slides[0].isBackup,true);
  });
  test('hidden header stays out of the metadata even with author option '+author,()=>{
    const d=P.prepare({meta:mirrors,assets:{},slides:[{elements:[body.elements[1]],hiddenHeader:[field('page-title',mirrors.title)]}]},{...P.defaults,author});
    assert.equal(d.meta.title,'公开演示文稿');assert.equal(d.meta.meetingAndDate,'');
    assert(!JSON.stringify(d).includes('PRIVATE_'));assert.equal(P.audit(d,()=>{}).hidden,0);
    assert.equal(stale(d),2);
  });
}
test('rebuild visible rich cover text, preserve independent footer and reject stale mirrors',()=>{
  const title=field('cover-title','Public ');
  title.doc.blocks[0].runs.push({type:'math',latex:'x^2'});
  const s={sourceTemplate:'cover-minimal',elements:[title,field('cover-eyebrow','Open meeting')]};
  const d=P.prepare({meta:mirrors,slides:[cover,s,body],footer:{text:'Separate',showFooterText:true},assets:{}},P.defaults);
  assert.equal(d.meta.title,'Public x^2');assert.equal(d.meta.meetingAndDate,'Open meeting');
  assert.equal(d.footer.text,'Separate');assert.equal(P.audit(d,()=>{}).hidden,0);
  assert.equal(stale(d),2);
});
