'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {atomic,stamp}=require('./background');
const digest=s=>createHash('sha256').update(s).digest('hex');
function preference(change){
  const {field,after,type}=change;
  if(['showNumbers','inlineNumbers','showAccents'].includes(field)&&typeof after==='boolean')return [field,after];
  if(field==='tableStyle'&&['apple-clean','three-line','theme-header','zebra-data','compare-highlight'].includes(after)||
    field==='density'&&['standard','compact','spacious'].includes(after)||
    field==='surface'&&['apple-light','swiss-paper','dark-keynote','pure-white'].includes(after)||
    field==='imageRadiusPt'&&Number.isFinite(after)&&after>=0&&after<=100)return [field,after];
  if(field==='fontSizePt'&&['body','free-text'].includes(type)&&Number.isFinite(after)&&after>=11&&after<=72)return ['minBodyPt',after];
}
function store(base=process.env.LOCALAPPDATA||path.join(require('node:os').homedir(),'AppData','Local')){
  const dir=path.join(base,'NoteSlide','feedback'),stateFile=path.join(dir,'history.json'),md=path.join(dir,'DESIGN_PREFERENCES.md');
  const key=file=>digest((path.isAbsolute(file)?path.resolve(file):file).toLowerCase());
  function load(){
    if(!fs.existsSync(stateFile))return {decks:{},accepted:{}};
    const generation=stamp(stateFile);
    return {...JSON.parse(fs.readFileSync(stateFile,'utf8')),generation};
  }
  function save({decks,accepted,generation}){
    fs.mkdirSync(dir,{recursive:true});
    atomic(stateFile,JSON.stringify({decks,accepted}),generation);
  }
  function baseline(file){return load().decks[key(file)]?.baseline}
  function report(file,changes=[],baseline=undefined,guard=undefined){
    const state=load(),id=key(file),record=state.decks[id]||{votes:{}};
    // Each page contributes at most one vote per property, including after repeated reads.
    // Keep previous completed handoffs separate from the open diff. Undoing a
    // manual edit before the next handoff withdraws its tentative vote.
    const votes={...record.committed};
    for(const c of changes){
      const pair=preference(c);
      if(!pair)continue;
      votes[digest(JSON.stringify([c.slideId||'deck',pair[0]]))]=pair;
    }
    if(baseline||record.baseline&&JSON.stringify(record.votes)!==JSON.stringify(votes)){
      state.decks[id]=baseline?{baseline,votes,committed:votes,guard}: {...record,votes};save(state);
    }
    const counts=new Map();
    for(const deck of Object.values(state.decks))for(const pair of Object.values(/** @type {any} */(deck).votes)){
      const tag=JSON.stringify(pair);counts.set(tag,(counts.get(tag)||0)+1);
    }
    const suggestions=Array.from(counts,([tag,count])=>{
      const [field,value]=JSON.parse(tag);return {field,value,count,requiresConfirmation:true};
    }).filter(x=>x.count>=3&&state.accepted[x.field]!==x.value);
    return {hasBaseline:!!record.baseline,changes,suggestions,stylePreference:state.accepted,
      preferencesPath:md,summary:!record.baseline?'尚无 AI 交付基线。':changes.length?
        '相对上次 AI 交付有 '+changes.length+' 项差异，请保留人工调整。':'与上次 AI 交付一致。'};
  }
  function confirm(pair){
    const state=load();
    if(pair){
      const {field,value}=pair;
      if(!report('settings').suggestions.some(s=>s.field===field&&s.value===value))throw Error('偏好建议已失效，请重新查看');
      state.accepted[field]=value;
    }else{state.accepted={};state.decks={}}
    const marker='<!-- NoteSlide preferences -->',end='<!-- /NoteSlide preferences -->';
    const generation=fs.existsSync(md)?stamp(md):null;
    const previous=generation?fs.readFileSync(md,'utf8'):'';
    const section=pair?marker+'\n## 已确认的 NoteSlide 设计偏好\n\n'+Object.entries(state.accepted).map(([k,v])=>'- '+k+' = '+v).join('\n')+'\n'+end:'';
    const start=previous.indexOf(marker),stop=previous.indexOf(end);
    if(start>=0&&stop<start)throw Error('偏好文件标记不完整，请先检查');
    const next=start<0?previous+(previous?'\n':'')+section:previous.slice(0,start)+section+previous.slice(stop+end.length);
    fs.mkdirSync(dir,{recursive:true});
    if(next!==previous)atomic(md,next,generation);
    save(state);
    return state.accepted;
  }
  return {baseline,report,confirm,guard:file=>load().decks[key(file)]?.guard,accepted:()=>load().accepted};
}
module.exports={store,preference};
