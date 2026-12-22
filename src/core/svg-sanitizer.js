'use strict';
// Rebuild a deliberately small, passive SVG vocabulary. Never parse external
// entities, foreign namespaces, embedded documents or resource-bearing CSS.
function sanitizeSvg(raw,print=false){
  if(typeof raw!=='string'||raw.length>16*1024*1024)throw Error('无效 SVG 或超过 16 MiB');
  const allowed=new Set('svg g defs style title desc path circle rect ellipse line polyline polygon text tspan textPath clipPath mask marker symbol use linearGradient radialGradient stop pattern'.split(' '));
  const attrs=new Set(('id class style transform viewBox preserveAspectRatio width height x y dx dy x1 x2 y1 y2 cx cy r rx ry fx fy d points pathLength rotate textLength lengthAdjust text-anchor dominant-baseline alignment-baseline baseline-shift letter-spacing font font-family font-weight font-size font-style opacity fill fill-opacity fill-rule color stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray stroke-dashoffset stroke-miterlimit vector-effect clip-path clip-rule mask offset gradientUnits gradientTransform spreadMethod stop-color stop-opacity marker-start marker-mid marker-end refX refY markerWidth markerHeight markerUnits orient patternUnits patternTransform patternContentUnits visibility display shape-rendering href data-print-frame').split(' '));
  function safe(value){
    return !/[\\&<>\x00-\x08]|\/\*|(?:https?:|javascript:|data:|@import|@font-face|expression\s*\(|image-set\s*\(|src\s*\(|url\s*\(\s*(?!#[\w.-]+\s*\)))/i.test(value);
  }
  const input=raw.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g,'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1');
  const tokens=/<(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+/gy;
  const stack=/** @type {string[]} */([]),out=/** @type {string[]} */([]);
  let cursor=0,blocked=0,root=false,token;
  const invalid=()=>{throw Error('SVG 结构不完整或含不支持的声明')};
  while((token=tokens.exec(input))){
    const t=token[0];cursor=tokens.lastIndex;
    if(t[0]!=='<'){
      if(blocked||!stack.length)continue;
      if(stack.at(-1)==='style'){
        if(safe(t))out.push(t);
      }else out.push(t);
      continue;
    }
    const tag=/^<(\/?)([\w:-]+)(?=\s|\/?>)/.exec(t);
    if(!tag)throw Error('SVG 标签无效');
    const name=tag[2];
    if(tag[1]){
      if(stack.pop()!==name)invalid();
      if(blocked)blocked--;
      else{
        if(!stack.length&&print)out.push('<style>*{animation:none!important;animation-play-state:paused!important;transition:none!important}[data-print-frame="false"]{display:none!important}[data-print-frame="true"]{display:inline!important;visibility:visible!important;opacity:1!important}</style>');
        out.push('</'+name+'>');
      }
      continue;
    }
    if(stack.at(-1)==='style')invalid();
    if(!stack.length){if(root||name!=='svg')invalid();root=true}
    const empty=t.endsWith('/>');
    if(!empty){stack.push(name);if(stack.length>256)invalid()}
    if(blocked||!allowed.has(name)){
      if(!empty)blocked++;
      continue;
    }
    out.push('<'+name+(name==='svg'?' xmlns="http://www.w3.org/2000/svg"':''));
    const seen=new Set();
    for(const match of t.matchAll(/\s([\w:-]+)\s*=\s*("[^"]*"|'[^']*')/g)){
      const key=match[1]==='xlink:href'?'href':match[1],v=match[2].slice(1,-1);
      if(!attrs.has(key)||seen.has(key)||!safe(v)||key==='href'&&!/^#[\w.-]+$/.test(v))continue;
      seen.add(key);out.push(' '+key+'='+match[2]);
    }
    out.push(empty?'/>':'>');
  }
  if(!root||stack.length||cursor!==input.length)invalid();
  return out.join('');
}
function sanitizeSvgSource(src,print=false){
  const prefix='data:image/svg+xml;base64,';
  if(!/^data:image\/svg\+xml/i.test(src))return src;
  if(!/^data:image\/svg\+xml[^,]*;base64,/i.test(src))throw Error('SVG 需要 base64 编码');
  const xml=new TextDecoder().decode(Uint8Array.fromBase64(src.slice(src.indexOf(',')+1)));
  return prefix+new TextEncoder().encode(sanitizeSvg(xml,print)).toBase64();
}
