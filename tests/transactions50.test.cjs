'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({crypto,structuredClone});
for(const id of ['core/table-merge','core/table-style','core/schema','core/sync','core/bento','core/layouts','core/migrate',
  'core/placement','core/relative-layout','core/ai-compiler','core/ai-guard','core/ai-edits','core/ai-transactions','core/figures',
  'core/plotbox-detector','render/table','ui/presets','ui/colors']){
  vm.runInContext(fs.readFileSync('src/'+id+'.js','utf8'),ctx,{filename:id});
}
const {makeTable,makeBlock,makePaper,presets,AITransactions,plain,RelativeLayout}=vm.runInContext(
  '({makeTable,makeBlock,makePaper,presets,AITransactions,plain,RelativeLayout})',ctx);
const compile=(slides,stylePreference,media=new Map())=>ctx.compileAI({slides,stylePreference},{makeTable,makeBlock,makePaper,presets,media});
const source=()=>compile([{layout:'blank',slideId:'main',title:'Demo',freeElements:[
  {elementId:'caption',type:'free-text',text:'signal 4 mV',defaultFontSizePt:12,rect:{x:4,y:4,w:200,h:30}},
  {elementId:'data',type:'free-table',table:[['mass','gain'],['sample','7']],rect:{x:10,y:120,w:240,h:120}}
]},{layout:'cover-minimal',title:'Unused',isBackup:true}]);
const tx=(doc,operations,opts={},context={})=>AITransactions.apply(doc,{operations,...opts},context);
const node=(doc,i=0)=>doc.slides[0].freeElements[i];
const notes={action:'set_notes',selector:'all_main_slides',notes:'ready'};
const edit={action:'update_text',elementId:'caption',text:'peak 4 mV'};
const move={action:'move_element',elementId:'caption',relativeTo:'data',position:'bottom-right',offset:[0,5]};
test('relative compiler resolves forward aliases, matches an edge and honors preference defaults',()=>{
  const doc=compile([{layout:'blank',freeElements:[
    {type:'free-text',relativeTo:'base',position:'below',offset:[4,7],matchWidthOf:'base',rect:{h:40}},
    {type:'free-table',elementKey:'base',table:[['title'],['value']],rect:{x:5,y:80,w:250,h:50}}
  ]}],{surface:'pure-white',minBodyPt:20,tableStyle:'three-line'});
  assert.deepEqual({...node(doc).rect},{x:9,y:137,w:250,h:40});
  assert.equal(node(doc).defaultFontSizePt,20);
  assert.equal(node(doc,1).table.tableStyle,'three-line');
  assert.equal(doc.theme.surface.presetId,'pure-white');
});
test('relative positioning rejects impossible placements and cycles',()=>{
  const slide=source().slides[0];
  assert.throws(()=>RelativeLayout.solve(slide,{...move,avoidOverlapWith:['page']},node({slides:[slide]}).rect),/无法避让/);
  assert.throws(()=>compile([{layout:'blank',freeElements:['a','b'].map((id,i)=>({
    type:'free-text',id,relativeTo:i?'a':'b',rect:{w:60,h:20}}))}]),/循环/);
});
test('mixed selectors respect scope and original object graph',async()=>{
  const before=source(),snapshot=JSON.stringify(before);
  const {doc,changes}=await tx(before,[notes,{...notes,selector:'all_backup_slides',notes:'review'},
    {action:'set_table_style',selector:'type:table',tableStyle:'three-line'},
    {action:'set_style',selector:['all_main_slides','fontSize<14'],fontSizePt:15},
    {action:'set_citation',selector:['missing_citation','all_main_slides'],citation:'Team'}]);
  assert.equal(doc.slides[0].notes,'ready');assert.equal(doc.slides[1].notes,'review');
  assert.equal(plain(doc.slides[0].citation),'Team');assert.equal(node(doc).doc.fontSizePt,15);
  assert.equal(node(doc,1).table.tableStyle,'three-line');assert(changes.length>=5);
  assert.equal(JSON.stringify(before),snapshot);
});
test('a failed selector, stale revision, invalid geometry or unit change rolls back every operation',async()=>{
  const before=source(),snapshot=JSON.stringify(before);
  await assert.rejects(tx(before,[notes],{expectedRevision:'b'},{deckRevision:'c'}),{code:'CONFLICT_REVISION'});
  for(const bad of [{...notes,selector:'typo'},{...move,rect:{w:-3}},{...edit,text:'peak 4 V'}]){
    await assert.rejects(tx(before,[notes,bad]),{operationIndex:2,code:bad.text?'DATA_INTEGRITY_VIOLATION':'INVALID_OPERATION'});
    assert.equal(JSON.stringify(before),snapshot);
  }
});
test('manual overrides skip only the relevant property and opt-out cannot bypass granular permissions',async()=>{
  const before=source();node(before).manualOverrides={position:true};
  const {doc,skipped}=await tx(before,[move,edit]);
  assert.equal(skipped.length,1);assert.equal(node(doc).rect.x,4);assert.equal(plain(node(doc).doc),edit.text);
  const opts={respectManualOverrides:false,allowDataChange:true};
  assert.equal(node((await tx(before,[move],opts)).doc).rect.x,50);
  node(before).aiPermissions={lockGeometry:true,lockData:true};
  await assert.rejects(tx(before,[notes,move],opts),{code:'AI_LOCKED'});
  await assert.rejects(tx(before,[{...edit,text:'peak 9 mV'}],opts),{code:'DATA_INTEGRITY_VIOLATION'});
  node(before).aiPermissions.allowText=false;
  await assert.rejects(tx(before,[edit],opts),{code:'AI_LOCKED'});
});
test('overflow and manual selectors only touch identified objects',async()=>{
  const before=source();node(before).manualOverrides={style:true};
  const {doc}=await tx(before,[{action:'fix_overflow',selector:['has_overflow','!manual_override']}],{},
    {overflowIds:['data','caption']});
  assert.equal(node(doc,1).table.compact,true);assert.equal(node(doc).doc.fontSizePt,undefined);
});
test('sequential references insert a free node and avoid an obstruction',async()=>{
  const before=source();
  const {doc}=await tx(before,[{action:'add_free_text',slideId:'main',id:'label',text:'peak',
    rect:{w:50,h:35},position:'top-left',relativeTo:'data',avoidOverlapWith:['data']},
    {action:'update_text',elementId:'label',text:'signal'}]);
  const n=node(doc,2);assert.equal(plain(n.doc),'signal');assert.equal(n.rect.y,85);
  assert.equal(n.placement.mode,'free');
});
test('locked card in a batch rejects earlier permitted modifications',async()=>{
  const before=compile([{layout:'three-column-cards',cards:[{title:'A'},{title:'B',aiLock:{locked:true}}]}]);
  const snapshot=JSON.stringify(before);
  await assert.rejects(tx(before,[notes,{action:'set_style',selector:'card.accent',slot:4}]),{code:'AI_LOCKED'});
  assert.equal(JSON.stringify(before),snapshot);
});
test('linked image replacement retains crop, annotations and unrelated images',async()=>{
  const figures=[0,1].map(i=>({type:'free-image',elementId:'img'+i,rect:{x:5+450*i,y:40,w:400,h:200},image:'test.png'}));
  const media=new Map(figures.map((n,i)=>[n,{id:'asset'+i,width:200,height:100}]));
  const before=compile([{layout:'blank',freeElements:figures}],null,media);
  Object.assign(node(before),{imageSource:{linked:true},imageCrop:{left:.1},annotations:[{id:'test'}]});
  const images={decode:async()=>({id:'new',width:200,height:100})};
  const {doc}=await tx(before,[{action:'replace_image',selector:'linked_images',dataUrl:'demo'}],{},{images});
  assert.equal(node(doc).imageAssetId,'new');assert.equal(node(doc).imageCrop.left,.1);
  assert.equal(node(doc).annotations[0].id,'test');assert.equal(node(doc,1).imageAssetId,'asset1');
});
test('intermediate unauthorized data edits cannot be masked by a later rewrite',async()=>{
  const before=source();
  await assert.rejects(tx(before,[edit,{...edit,text:'peak 8 mV'},edit]),{operationIndex:2,code:'DATA_INTEGRITY_VIOLATION'});
  assert.equal(plain(node(before).doc),'signal 4 mV');
});
test('four-card alignment updates all four plots while preserving neighbors',async()=>{
  const cards=Array.from({length:4},(_,i)=>({image:'plot',plotBox:{x:.04+.01*i,y:.08,w:.7,h:.8}}));
  const media=new Map(cards.map((n,i)=>[n,{id:'img'+i,width:260,height:145}]));
  const before=compile([{layout:'four-grid',cards},{layout:'blank'}],null,media);
  const images={measure:async({width,height},{plotBox})=>({box:plotBox,width,height,plotBox})};
  const {doc,changes}=await tx(before,[{action:'align_plots',index:1}],{},{images});
  assert.equal(changes.length,4);
  for(const n of ctx.aiCards(doc.slides[0])){
    const transform=n.blocks.find(b=>b.type==='image').imageTransform;
    assert(transform.zoom>0&&transform.zoom<=1);
  }
  assert.equal(JSON.stringify(doc.slides[1]),JSON.stringify(before.slides[1]));
});
test('page title and accent selectors address only their intended objects',async()=>{
  const before=compile([{layout:'three-column-cards',title:'Draft',cards:[{title:'Left'},{title:'Right'}]}]);
  const {doc}=await tx(before,[{action:'update_text',selector:'page.title',text:'Revision'},
    {action:'set_style',selector:'card.accent',slot:3}]);
  const page=doc.slides[0];
  assert.equal(plain(page.elements.find(n=>n.role==='page-title').doc),'Revision');
  assert(ctx.aiCards(page).every(n=>n.accent.slot===3));
  assert.equal(plain(ctx.aiCards(page)[0].blocks.find(b=>b.kind==='title').doc),'Left');
});

const AIEdit=vm.runInContext('AIEdit',ctx);
const gridSource=free=>free?source():compile([{layout:'single-figure-conclusion',cards:[
  {table:[['mass','gain'],['sample','7']]}]}]);
const gridNode=(doc,free)=>free?node(doc,1).table:ctx.aiCards(doc.slides[0])[0].blocks.find(n=>n.type==='table');
for(const free of [false,true]){
  const kind=free?'free-table.table':'card table';
  const dimensions=[{colWeights:[1,3]},{rowHeightsPt:{0:31}},{compact:true},
    {merges:[{row:0,col:0,rowSpan:1,colSpan:2}]},{table:[['mass','gain'],['sample','7'],['more','']]},
    {table:[['mass','gain','group'],['sample','7','data']]}];
  test(kind+' protects manual grid dimensions, style and structure, while admitting content-only edits',async()=>{
    const before=gridSource(free),t=gridNode(before,free);
    const op={action:'update_table',elementId:t.id};
    t.manualOverrides={size:true};
    for(const update of dimensions){
      const {doc,skipped}=await tx(before,[{...op,...update}]);
      assert.equal(skipped[0].reason,'manual_override');
      assert.equal(JSON.stringify(gridNode(doc,free)),JSON.stringify(t));
    }
    const forced=await tx(before,[{...op,colWeights:[1,3],rowHeightsPt:{0:31}}],{respectManualOverrides:false});
    assert.deepEqual(gridNode(forced.doc,free).colWeights,[1,3]);
    assert.equal(gridNode(forced.doc,free).rowHeightsPt[0],31);
    t.manualOverrides={style:true};t.rows[0][0].cellFill='#BADBAD';
    for(const update of [{colAligns:['right','center']},{highlightRows:[1]},{striped:true},
      {tableStyle:'three-line'},{hasHeaderRow:false},{verticalAlign:'bottom'}]){
      const {skipped}=await tx(before,[{...op,...update}]);
      assert.equal(skipped[0].reason,'manual_override');
    }
    const {doc}=await tx(before,[{...op,table:[['amount','gain'],['sample','7']]}]);
    const cell=gridNode(doc,free).rows[0][0];
    assert.equal(plain(cell),'amount');assert.equal(cell.cellFill,'#BADBAD');
  });
  test(kind+' lockGeometry vetoes direct, collateral and legacy edits even with all bypass flags',async()=>{
    const before=gridSource(free),t=gridNode(before,free);
    t.aiPermissions={lockGeometry:true};t.manualOverrides={size:true};
    if(free)node(before,1).aiPermissions={allowText:true};
    const snapshot=JSON.stringify(before);
    const opts={respectManualOverrides:false,allowDataChange:true};
    for(const update of dimensions){
      const op={action:'update_table',elementId:t.id,...update};
      await assert.rejects(tx(before,[notes,op],opts),{code:'AI_LOCKED',operationIndex:2});
      const draft=structuredClone(before);
      AIEdit.apply(draft,{...op,index:1});
      assert.throws(()=>AIEdit.guard(before,draft,true,false),{code:'AI_LOCKED'});
      assert.equal(JSON.stringify(before),snapshot);
    }
    await assert.rejects(tx(before,[{action:'fix_overflow',elementId:t.id}],opts),{code:'AI_LOCKED'});
    const draft=structuredClone(before);
    gridNode(draft,free).rowHeightsPt={1:25};
    assert.throws(()=>AIEdit.guard(before,draft,true,false),{code:'AI_LOCKED'});
    delete t.aiPermissions;
    assert.throws(()=>AIEdit.guard(before,draft,true),{code:'MANUAL_OVERRIDE'});
  });
}
test('manual plots and explicit image geometry locks protect plotBox independently of zoom',async()=>{
  const cards=[0,1].map(()=>({image:'plot',plotBox:{x:.1,y:.08,w:.7,h:.8}}));
  const media=new Map(cards.map((n,i)=>[n,{id:'plot'+i,width:260,height:145}]));
  const before=compile([{layout:'two-figure-compare',cards}],null,media);
  const img=d=>ctx.aiCards(d.slides[0])[0].blocks.find(n=>n.type==='image');
  img(before).manualOverrides={crop:true};
  const draft=structuredClone(before);img(draft).plotBox.x=.2;
  assert.throws(()=>AIEdit.guard(before,draft,true),{code:'MANUAL_OVERRIDE'});
  assert.doesNotThrow(()=>AIEdit.guard(before,draft,true,false));
  img(before).aiPermissions={lockGeometry:true};
  assert.throws(()=>AIEdit.guard(before,draft,true,false),{code:'AI_LOCKED'});
  await assert.rejects(tx(before,[{action:'align_plots',index:1}],{respectManualOverrides:false}),{code:'AI_LOCKED'});
});

test('unit changes roll back notes and identify operation two even when explicit data lock overrides global permission',async()=>{
  for(const [from,to] of [['5 mM','5 µM'],['4 kWh','4 MWh'],['2 ZetaUnits','2 ZetaOther']]){
    for(const policy of ['default','locked','explicit']){
      const d=source(),target=node(d);
      target.doc.blocks[0].runs[0].text=from;
      if(policy!=='default')target.aiPermissions={lockData:true};
      if(policy==='explicit')d.aiGuard={protectNumbersAndUnits:false};
      const original=JSON.stringify(d);
      await assert.rejects(tx(d,[notes,{...edit,text:to}],{allowDataChange:policy==='explicit'}),e=>{
        assert.equal(e.code,'DATA_INTEGRITY_VIOLATION');
        assert.equal(e.operationIndex,2);
        assert.equal(e.violations[0].elementId,target.id);
        return true;
      });
      assert.equal(JSON.stringify(d),original);
      if(policy==='default')assert.equal(plain(node((await tx(d,[{...edit,text:to}],{allowDataChange:true})).doc).doc),to);
    }
  }
});
test('update_text preserves uniform user formatting, skips ambiguous ranges and still enforces data',async()=>{
  const d=source(),target=node(d),style={bold:true,color:'#C81111',fontPreset:'serif',underline:true};
  target.manualOverrides={style:true};
  Object.assign(target.doc.blocks[0].runs[0],style);
  const snapshot=JSON.stringify(d);
  const result=await tx(d,[edit]);
  const run=node(result.doc).doc.blocks[0].runs[0];
  assert.deepEqual({...run},{type:'text',text:edit.text,...style});
  assert.equal(result.skipped.length,0);
  assert.equal(JSON.stringify(d),snapshot);
  const legacy=structuredClone(d);
  AIEdit.apply(legacy,{...edit,index:1});
  assert.deepEqual(node(legacy).doc.blocks[0].runs[0],run);
  const draft=structuredClone(d);delete node(draft).doc.blocks[0].runs[0].color;
  assert.throws(()=>AIEdit.guard(d,draft,false),{code:'MANUAL_OVERRIDE'});
  target.doc.blocks[0].runs=[{type:'text',text:'signal ',...style},{type:'text',text:'4 mV',bold:false}];
  const skip=await tx(d,[edit]);
  assert.equal(skip.changes.length,0);
  assert.equal(skip.skipped[0].reason,'manual_style_unmappable');
  assert.equal(JSON.stringify(skip.doc),JSON.stringify(d));
  await assert.rejects(tx(d,[notes,{...edit,text:'peak 4 MV'}]),{code:'DATA_INTEGRITY_VIOLATION',operationIndex:2});
  const force=await tx(d,[edit],{respectManualOverrides:false});
  assert.equal(force.skipped.length,0);
  assert.equal(plain(node(force.doc).doc),edit.text);
  assert.equal(node(force.doc).doc.blocks[0].runs[0].color,undefined);
});
test('mixed paragraph styles are retained per paragraph, unmatched paragraphs skip by default',async()=>{
  const d=source(),target=node(d);
  target.manualOverrides={style:true};
  target.doc.blocks=[{runs:[{type:'text',text:'red',color:'#C81111'}]},{runs:[{type:'text',text:'bold',bold:true}]}];
  const out=await tx(d,[{...edit,text:'first\nsecond'}]);
  const blocks=node(out.doc).doc.blocks;
  assert.equal(blocks[0].runs[0].color,'#C81111');assert.equal(blocks[1].runs[0].bold,true);
  assert.equal((await tx(d,[{...edit,text:'short'}])).skipped[0].reason,'manual_style_unmappable');
});