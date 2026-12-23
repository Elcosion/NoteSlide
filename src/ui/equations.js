'use strict';

const expansions={
  fr:'\\frac{}{}',sq:'\\sqrt{}',rt:'\\sqrt[]{}',sm:'\\sum_{}^{}',in:'\\int_{}^{}',
  pd:'\\frac{\\partial }{\\partial }',pr:'\\prod_{}^{}',lm:'\\lim_{}',vc:'\\vec{}',
  br:'\\overline{}',ht:'\\hat{}',dt:'\\dot{}',tx:'\\text{}',lr:'\\left( \\right)',
  mt:'\\begin{pmatrix} & \\\\ & \\end{pmatrix}',dg:'^\\circ'
};
const aliases='al:alpha be:beta ga:gamma Ga:Gamma de:delta dl:delta De:Delta Dl:Delta ep:varepsilon et:eta th:theta Th:Theta ka:kappa la:lambda La:Lambda mu:mu nu:nu xi:xi pi:pi Pi:Pi rh:rho sg:sigma sig:sigma Sg:Sigma Sig:Sigma ta:tau ph:phi Ph:Phi ch:chi chi:chi ps:psi Ps:Psi om:omega Om:Omega pm:pm mp:mp ti:times cd:cdot dg:circ ap:approx eq:equiv ne:neq le:le ge:ge ll:ll gg:gg pt:propto oo:infty inf:infty hb:hbar ra:Rightarrow lar:leftarrow lra:leftrightarrow na:nabla pa:partial';
for(const pair of aliases.split(' ')){
  const [key,name]=pair.split(':');expansions[key]??='\\'+name;
}
const operators={'+-':'\\pm','->':'\\to','<=':'\\le','>=':'\\ge','!=':'\\neq','~=':'\\approx'};
const templates=[
 ['fr','\\frac{□}{□}'],['^','□^{□}','^{}'],['_','□_{□}','_{}'],['_^','□_{□}^{□}','_{}^{}'],
 ['sq','\\sqrt{□}'],['rt','\\sqrt[□]{□}'],['sm','\\sum_{□}^{□}'],['in','\\int_{□}^{□}'],
 ['pd','\\frac{\\partial □}{\\partial □}'],['lm','\\lim_{□\\to □}'],['vc','\\vec{□}'],
 ['br','\\overline{□}'],['ht','\\hat{□}'],['lr','\\left(□\\right)'],
 ['mt','\\begin{pmatrix}□ & □ \\\\ □ & □\\end{pmatrix}'],['tx','\\mathrm{ps}','\\mathrm{}']
];
function convertLinear(prefix){
  const alias=prefix.match(/(?<!\\)\\([a-zA-Z]{2,3})$/);
  if(alias&&Object.hasOwn(expansions,alias[1])){
    const value=expansions[alias[1]];
    if(value!==alias[0]) return [alias[0],value];
    return;
  }
  const tail=prefix.slice(-2);
  if(Object.hasOwn(operators,tail)) return [tail,operators[tail]];
  // Parse only full trailing atoms. Keep standard macros and their arguments intact.
  const atom="(?:\\([^()]+\\)|(?:\\\\[a-zA-Z]+|[a-zA-Z0-9.]+)(?:[_^](?:\\{[^{}]+\\}|[a-zA-Z0-9]+))*)";
  const frac=prefix.match(new RegExp('(?:^|[\\s=+*,;-])('+atom+')/('+atom+')$'));
  const strip=x=>x.startsWith('(')&&x.endsWith(')')?x.slice(1,-1):x;
  if(frac) return [frac[1]+'/'+frac[2],'\\frac{'+strip(frac[1])+'}{'+strip(frac[2])+'}'];
  const power=prefix.match(/([_^])(?:\(([^()]+)\)|([a-zA-Z0-9]+))$/);
  if(power) return [power[0],power[1]+'{'+(power[2]||power[3])+'}'];
}
function insertFormula(value,start,end){
  const el=$('latex');
  el.focus();
  el.setRangeText(value,start,end,'end');
  const n=value.indexOf('{}');
  const at=n>=0?n+1:value===expansions.pd?value.indexOf(' }')+1:value===expansions.lr?6:value===expansions.mt?15:value.length;
  el.setSelectionRange(start+at,start+at);
  previewMath();
}
function setupMath(){
  if($('templates').childElementCount) return;
  for(const [key,shape,snippet] of templates){
    const b=button($('templates'),'',(/^[a-z]/.test(key)?'\\':'')+key+' + 空格','',()=>{
      const el=$('latex');
      insertFormula(snippet||expansions[key],el.selectionStart,el.selectionEnd);
    });
    renderMath(b,shape.replaceAll('□','\\square '));
  }
  const guide=$('mathGuide').querySelector('div');
  for(const [key,value] of Object.entries(expansions)) element(guide,'code','','\\'+key+'  '+value);
}
let undoExpansion,mathRange,displayMode;
let eqFields;
function bindNumbering(){
  const row=element($('mathDialog'),'div','eqOptions');
  $('mathPreview').before(row);
  const prompt=element(row,'label');
  const toggle=element(prompt,'input');toggle.type='checkbox';toggle.id='numbered';
  prompt.append('自动编号');
  const label=element(row,'input');label.type='text';label.id='eqLabel';
  label.placeholder='可选标签，如 eq:res';label.maxLength=96;
  label.setAttribute('aria-label','公式引用标签');
  function sync(){
    toggle.disabled=!displayMode;label.disabled=!displayMode||!toggle.checked;
  }
  toggle.onchange=sync;
  eqFields={toggle,label,sync};
}
function previewMath(){
  const el=$('mathPreview'), text=$('latex').value.trim();
  const source=$('latex'),prefix=source.value.slice(0,source.selectionStart);
  const suffix=prefix.match(/\\([a-zA-Z]*)$/)?.[1];
  const choices=suffix==null?[]:Object.keys(expansions).filter(k=>k.startsWith(suffix)).slice(0,5);
  $('candidate').textContent=choices.length?choices.map(k=>'\\'+k).join('   ')+'  + 空格':'a/b · x^(n+1) · \\fr + 空格';
  el.classList.remove('invalid');
  $('saveMath').disabled=true;
  if(!text){el.textContent='公式预览';return}
  try{
    renderMath(el,text,displayMode);
    $('saveMath').disabled=false;
  }catch(err){
    el.classList.add('invalid');
    el.textContent='公式未完成，请检查括号和命令。 '+err.message.replace(/^KaTeX parse error: /,'');
  }
}
function mode(value){
  displayMode=value;
  eqFields.sync();
  $('inlineMode').setAttribute('aria-pressed',String(!value));
  $('displayMode').setAttribute('aria-pressed',String(value));
  previewMath();
}
function openMath(atom){
  if(atom){editing=atom.closest('.field');showQuick()}
  if(!editing?.isConnected)return;
  let initial='';
  if(atom){
    const i=inspectField(editing).offset(atom,0);
    mathRange=[i,i+1];
    initial=atom.dataset.latex;
  }else{
    remember();
    mathRange=[...rangeAt];
    const text=units(docOf(editing)).map(t=>t?.text??' ').join('');
    if(mathRange[0]===mathRange[1]){
      const match=text.slice(0,mathRange[0]).match(/\$([^$]+)\$$/);
      if(match) mathRange[0]-=match[0].length;
    }
    initial=text.slice(...mathRange).replace(/^\$(.*)\$$/,'$1');
  }
  const sel=requireValue(getSelection());
  const range=sel.rangeCount?sel.getRangeAt(0):null;
  let box=atom?.getBoundingClientRect()||range?.getBoundingClientRect();
  if((!box?.height||(!atom&&!editing.contains(sel.anchorNode)))) box=editing.getBoundingClientRect();
  setupMath();undoExpansion=null;
  $('mathGuide').open=false;
  $('latex').value=initial;
  $('deleteMath').hidden=!(atom);
  $('saveMath').textContent=atom?'更新公式':'插入公式';
  eqFields.toggle.checked=atom?.dataset.numbered==='true';
  eqFields.label.value=atom?.dataset.label||'';
  mode(atom?.dataset.display==='true');
  const panel=$('mathDialog');
  panel.show();
  const h=panel.offsetHeight;
  const y=box.bottom+h+12<innerHeight?box.bottom+9:box.top-h-9;
  Object.assign(panel.style,{left:clamp(box.left-30,10,innerWidth-panel.offsetWidth-10)+'px',top:clamp(y,10,innerHeight-h-10)+'px'});
  $('latex').focus();
  $('latex').select();
}
function bindMath(){
  bindNumbering();
  $('formula').onclick=()=>openMath();
  $('deck').addEventListener('click',e=>{
    const atom=eventElement(e).closest('.math');
    if(atom && !preview) openMath(atom);
  });
  $('inlineMode').onclick=()=>mode(false);
  $('displayMode').onclick=()=>mode(true);
  const source=$('latex'),panel=$('mathDialog');
  source.oninput=previewMath;
  source.onbeforeinput=e=>{
    if(!undoExpansion||source.value!==undoExpansion.result||!/^\\[a-z]+$/i.test(undoExpansion.command)||
       source.selectionStart!==undoExpansion.end||source.selectionEnd!==source.selectionStart||e.isComposing||!e.cancelable||!/^[a-z]/i.test(e.data||'')) return;
    e.preventDefault();
    source.setRangeText(' '+e.data,source.selectionStart,source.selectionEnd,'end');
    previewMath();
  };
  source.onkeydown=e=>{
    if(e.isComposing) return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&undoExpansion&&source.value===undoExpansion.result){
      e.preventDefault();
      source.value=undoExpansion.before;
      source.setSelectionRange(undoExpansion.pos,undoExpansion.pos);
      undoExpansion=null;previewMath();return;
    }
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('saveMath').click();return}
    if(e.key!==' '||source.selectionStart!==source.selectionEnd) return;
    const pos=source.selectionStart,before=source.value,change=convertLinear(before.slice(0,pos));
    if(!change) return;
    e.preventDefault();
    insertFormula(change[1],pos-change[0].length,pos);
    undoExpansion={before,pos,result:source.value,command:change[1],end:source.selectionStart};
  };
  panel.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();panel.close();if(editing){editing.blur();clearEditing();choose(picked,owner)}}};
  document.addEventListener('pointerdown',e=>{
    if(panel.open&&!panel.contains(eventElement(e))&&!eventElement(e).closest('#formula')) panel.close();
  });
  $('saveMath').onclick=()=>{
    const atom=units(docOf(editing))[mathRange[0]];
    const label=eqFields.label.value.trim(),numbered=displayMode&&eqFields.toggle.checked;
    if(numbered&&label&&(/[{}\s]/.test(label)||atom?.label!==label&&equationState.get(project)?.labels.has(label))){
      $('mathPreview').textContent='标签不可重复或包含空格、花括号。';eqFields.label.focus();return;
    }
    const next={...(atom?.type==='math'?atom:{}),type:'math',latex:$('latex').value.trim(),displayMode};
    delete next.numbered;delete next.label;
    if(numbered){next.numbered=true;if(label)next.label=label}
    $('mathDialog').close();
    insertItems([next],mathRange);
    document.fonts.ready.then(()=>check(pages[current]));
  };
  $('deleteMath').onclick=()=>{
    $('mathDialog').close();
    insertItems([],mathRange);
  };
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog')?.close());
}

const symbolGroups=[
 ['希腊字母','α β γ δ ε ζ η θ ι κ λ μ ν ξ π ρ σ τ υ φ χ ψ ω Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω ϕ',
 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega phi'],
 ['运算与关系','± ∓ × · ÷ ≈ ≡ ≠ ≤ ≥ ≪ ≫ ∝ ∼ ≃ ≅ ∞ ∂ ∇ ∑ ∏ ∫ ∮ √',
 '正负 负正 乘 乘点 除 约等于 恒等于 不等于 小于等于 大于等于 远小于 远大于 正比 相似 渐近 全等 无穷 偏导 梯度 求和 连乘 积分 环路积分 根号'],
 ['箭头与集合','→ ← ↔ ⇒ ⇐ ⇔ ↑ ↓ ↦ ∴ ∵ ∀ ∃ ∈ ∉ ⊂ ⊆',
 '右箭头 左箭头 双向箭头 推出 左双箭头 等价 向上 向下 映射 所以 因为 任意 存在 属于 不属于 子集 包含'],
 ['单位与标点','° ′ ″ ℃ Å ℏ ‰ ² ³ ⁻¹ ⁻² – —',
 '角度 角分 角秒 摄氏度 埃 普朗克常数 千分号 平方 立方 负一次方 负二次方 短横 破折号']
];
let recentSymbols=[];
function bindSymbols(){
  const pop=$('symbols');
  $('symbolsBtn').onclick=()=>{
    const r=$('symbolsBtn').getBoundingClientRect();
    Object.assign(pop.style,{left:clamp(r.right-400,8,innerWidth-424)+'px',top:clamp(r.bottom+8,8,innerHeight-560)+'px'});
    pop.replaceChildren();
    const input=element(pop,'input');
    input.type='search';input.placeholder='搜索符号、组名或关键词，如 sigma、积分';
    const grid=element(pop,'div');
    function fill(){
      const search=input.value.trim().toLowerCase();
      grid.replaceChildren();
      const groups=recentSymbols.length&&!search?[['最近使用',recentSymbols.join(' '),''],...symbolGroups]:symbolGroups;
      for(const [group,chars,names] of groups){
        const list=element(grid,'div','symbolGroup');
        element(list,'h3','',group);
        chars.split(' ').forEach((ch,i)=>{
          const label=names.split(' ')[i]||ch;
          if(!(group+ch+label).toLowerCase().includes(search))return;
          button(list,'',ch+' '+label,ch,()=>{
            recentSymbols=[ch,...recentSymbols.filter(x=>x!==ch)].slice(0,10);
            pop.hidePopover();insertText(ch);
          });
        });
        if(list.childElementCount===1) list.remove();
      }
    }
    input.oninput=fill;fill();
  };
}
