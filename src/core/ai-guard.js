'use strict';
const AIGuard=(()=>{
  const defaults=Object.freeze({allowLayoutChanges:true,allowProseEdits:true,
    protectNumbersAndUnits:true,protectFormulas:true,protectImages:false});
  function policy(value){
    const out={...defaults};
    for(const key of Object.keys(out))if(typeof value?.[key]==='boolean')out[key]=value[key];
    return out;
  }
  const num=/[+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+\-−]?\d+|\s*[×x·]\s*10\s*(?:\^\s*\{?[+\-−]?\d+\}?|[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+))?/.source;
  // Preserve case. SI prefixes are not interchangeable, including M/m and Q/q.
  const prefix=/(?:da|[qryzafpnµμumcdhkMGTPEZYRQ])?/.source;
  const base=/(?:mol|kat|rad|sr|cd|lm|lx|Hz|Pa|Bq|Gy|Sv|Wb|Ohm|Ω|Wh|Ah|eV|Da|cal|bar|barn|erg|dyn|Torr|Gal|IU|CFU|PFU|bp|nt|cells?|copies|reads|[MVAWKCJFHTLSNgmsBlU])/.source;
  const special=/(?:[wWvVmM][ \t]*\/[ \t]*[wWvVmM]|dB[mW]?|rpm|fps|ppm|ppb|ppt|atm|minutes?|hours?|days?|weeks?|years?|hrs?|min|h|Å|amu|a\.u\.|counts?|bpm|px|dpi|bits?|bytes?|°[CF]?|℃|℉|%|‰|倍|度|分钟|小时|天|日|周|年|公里|英里|公斤|公升|公分|英寸|英尺|英磅|千瓦时|细胞|拷贝|碱基对|(?:昆|容|尧|泽|艾|拍|太|吉|兆|千|百|十|分|厘|毫|微|纳|皮|飞|阿|仄|幺|柔|亏)?(?:摄氏度|华氏度|摩尔|焦耳|瓦时|瓦特|赫兹|伏特|安培|帕斯卡|欧姆|库仑|牛顿|开尔文|电子伏|安时|西门子|特斯拉|韦伯|贝可勒尔|戈瑞|希沃特|坎德拉|流明|勒克斯|法拉|亨利|弧度|焦|秒|米|克|伏|瓦|升|帕|安|欧))/.source;
  const power=/(?:\^?\{?[+\-−]?\d+\}?|[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+)?/.source;
  const known='(?:'+prefix+base+'|'+special+')'+power+'(?![A-Za-zµμΩ])';
  // An unfamiliar suffix right after a quantity is evidence too. Do not
  // search for arbitrary words elsewhere in prose or infer unit conversions.
  const unknown=/[°%‰ÅÅΩµμ\u3300-\u33ff\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}][\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}µΩ°%‰₀-₉_\d]*(?:\.[A-Za-z]+)*/u.source;
  const symbol='(?:'+unknown+power+'|'+known+')';
  const group=/\([\p{L}\p{M}\d₀-₉⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹°%‰·/⋅×*^_ .−+-]{1,80}\)/u.source;
  const factor='(?:'+symbol+'|'+group+')';
  const compound=factor+'(?:[ \\t]*[·/⋅×*][ \\t]*'+factor+')*(?:[ \\t]*'+group+')?';
  const quantity=num+'(?:\\s*(?:±|\\+/-|\\\\pm)\\s*'+num+')?';
  const token=new RegExp(quantity+'(?:[^\\S\\r\\n]*'+compound+')?|(?<![A-Za-zµμΩ])'+known+'|±|[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+|[₀-₉]+','gu');
  function tokens(text){
    return (String(text).normalize('NFC').replace(/[０-９．％＋－]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
      .match(token)||[]).filter(t=>!/^[AB度倍米克伏升秒天日周年焦安欧帕瓦]$/.test(t)).map(t=>t.replace(/\s/g,'').replaceAll('−','-').replaceAll('µ','μ'));
  }
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  // Keep cell and field boundaries. Swapping readings between cells must fail
  // even when the slide-wide multiset of values does not change.
  function fields(s,other){
    const data=new Map(),seen=new Set(),ids=new Set();
    function nodes(n){
      if(!n||typeof n!=='object'||seen.has(n))return;
      seen.add(n);
      if(n.id)ids.add(n.id);
      for(const v of Object.values(n))nodes(v);
    }
    nodes(other);seen.clear();
    function add(key,text,formulas=[]){
      if(!text&&!formulas.length)return;
      if(!formulas.length)formulas=Array.from(text.matchAll(/(\${1,2})([^$]+?)\1/g),m=>m[2]);
      data.set(key,{text,formulas,numbers:[...tokens(text),...(text.match(/\{\{[^{}\r\n]+\}\}/g)||[])]});
    }
    function visit(n,key){
      if(n==null)return;
      if(typeof n==='string'||typeof n==='number'){add(key,String(n));return}
      if(typeof n!=='object'||seen.has(n))return;
      seen.add(n);
      if(n.id&&ids.has(n.id))key='#'+n.id;
      if(n.type==='math'||typeof n.latex==='string'){add(key,n.latex,[n.latex]);return}
      if(n.blocks?.some?.(p=>Array.isArray(p.runs))){
        const formulas=/** @type {string[]} */([]);
        const text=n.blocks.map(p=>p.runs.map(r=>{
          if(r.type==='math'){formulas.push(r.latex);return '\n'+r.latex+'\n'}
          return r.text||'';
        }).join('')).join('\n');
        add(key,text,formulas);return;
      }
      if(n.imageAssetId||n.compareAssetId)data.set(key+'.image',{images:[n.imageAssetId,n.compareAssetId]});
      if(Array.isArray(n)){n.forEach((v,i)=>visit(v,key+'['+i+']'));return}
      for(const name of ['title','subtitle','body','text','caption','notes','citation','doc','rows','table','annotations',
        'elements','freeElements','blocks','stash','hiddenHeader','stashedFooterCard','footerNote','metric','lead','eyebrow']){
        visit(n[name],key+'.'+name);
      }
      if(n.cards)visit(Object.values(n.cards),key+'.cards');
      if(n.type==='card'&&!n.blocks){
        for(const name of ['step','headerRow','contentTree','bannerLeft','bannerRight'])visit(n[name],key+'.'+name);
      }
      if(n.type==='block')visit(n.block,key+'.block');
      if(n.children)visit(n.children,key+'.children');
    }
    visit(s,'slide');
    return data;
  }
  // Separate user-authored geometry from computed card/field bounds.
  function layout(s){
    const tree=t=>t&&[t.type,t.cardId,t.direction,t.autoLayout,t.autoLayout?null:t.weights,t.children?.map(tree)];
    return s&&[s.sourceTemplate,s.layout,s.headerConfig,s.density,s.bento&&tree(s.bento),s.isBackup,
      s.elements?.map(n=>[n.id,n.type,tree(n.contentTree),n.blocks?.map(b=>[b.id,b.type,b.colWeights,b.rowHeightsPt,b.rows?.length])]),
      s.freeElements?.map(n=>[n.id,n.rect,n.zIndex])];
  }
  function inspect(before,after,settings={},oldAssets={},newAssets={}){
    const p=policy(settings),a=fields(before,after),b=fields(after,before);
    const violations=/** @type {any[]} */([]);
    function record(field,kind,oldValue,newValue){violations.push({field,kind,before:oldValue??null,after:newValue??null})}
    for(const field of new Set([...a.keys(),...b.keys()])){
      const prev=a.get(field)||{},next=b.get(field)||{};
      for(const [kind,enabled] of Object.entries({numbers:p.protectNumbersAndUnits,formulas:p.protectFormulas,text:!p.allowProseEdits})){
        const empty=kind==='text'?'':[];
        const from=prev[kind]??empty,to=next[kind]??empty;
        if(enabled&&!equal(from,to))record(field,kind,from,to);
      }
      if(p.protectImages&&(prev.images||next.images)){
        const from=prev.images||[],to=next.images||[];
        if(!equal(from,to)||from.some(id=>id&&oldAssets[id]?.src!==newAssets[id]?.src))record(field,'images',from,to);
      }
    }
    if(!p.allowLayoutChanges&&!equal(layout(before),layout(after)))record('layout','layout',before?.sourceTemplate,after?.sourceTemplate);
    return {ok:!violations.length,code:violations.length?'DATA_INTEGRITY_VIOLATION':null,violations};
  }
  function compare(before,after){
    const p=policy(before.aiGuard);
    const old=new Map(before.slides.map((s,i)=>[s.id,{slide:s,index:i+1}]));
    const violations=/** @type {any[]} */([]);
    function page(a,b,slideIndex){
      for(const v of inspect(a,b,p,before.assets,after.assets).violations)violations.push({...v,slideIndex,slideId:a?.id||b?.id});
    }
    after.slides.forEach((s,i)=>{page(old.get(s.id)?.slide,s,i+1);old.delete(s.id)});
    for(const {slide,index} of old.values())page(slide,null,index);
    const styles=d=>[d.theme,d.typography,d.slides.map(s=>s.id)];
    if(!p.allowLayoutChanges&&!equal(styles(before),styles(after)))violations.push({kind:'layout',field:'deck',slideIndex:0});
    const globalText=d=>({title:d.meta?.title,subtitle:d.meta?.meetingAndDate,text:d.footer?.text});
    page(globalText(before),globalText(after),0);
    if(!equal(p,policy(after.aiGuard)))violations.push({kind:'policy',field:'aiGuard',slideIndex:0,before:p,after:policy(after.aiGuard)});
    return violations;
  }
  function reject(violations,individual=false){
    const code='DATA_INTEGRITY_VIOLATION';
    throw Object.assign(Error(code+': '+JSON.stringify(violations)),{code,violations,individual});
  }
  function enforce(before,after,allowDataChange=false){
    if(allowDataChange===true)return;
    const violations=compare(before,after);
    if(violations.length)reject(violations);
  }
  return {defaults,policy,tokens,inspect,compare,enforce,reject};
})();
function checkScientificDataIntegrity(beforeSlide,afterSlide,settings={}){
  return AIGuard.inspect(beforeSlide,afterSlide,settings);
}
if(typeof module!=='undefined')Object.assign(module.exports,{AIGuard,checkScientificDataIntegrity});
