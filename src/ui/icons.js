'use strict';
// Keep paths local, including controls created after the first render.
const toolGlyphs={
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  back:'m14 7-5 5 5 5',plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'m6 6 12 12M6 18 18 6',more:'M5 12h.5M12 12h.5M19 12h.5',
  down:'m7 10 5 5 5-5',right:'m10 7 5 5-5 5',upArrow:'M12 20V4L5 11m7-7 7 7',downArrow:'M12 4v16l-7-7m7 7 7-7',
  copy:'M8 8h12v12H8zM4 16V4h12',maximize:'M5 5h14v14H5z',restore:'M4 8h12v12H4zM8 5V4h12v12h-1',
  undo:'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2',redo:'m15 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2',
  bullet:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  number:'M10 7h11M10 17h11M3 5l2-1v6m-2 5a2 2 0 1 1 3 2l-3 3h4',
  text:'M4 8V5h16v3M12 5v14m-3 0h6',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2',
  annotate:'m3 21 1-5L17 3l4 4L8 20zM14 6l4 4M12 20h9',crop:'M6 3v15h15M3 6h15v15',
  trim:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M8 8h8v8H8z',
  lens:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6m-3-3v6',
  replace:'M4 8h16l-4-4m4 12H4l4 4',refresh:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  tint:'M12 2 5 12a7.4 7.4 0 1 0 14 0ZM9 16q1 2 3 2',
  sync:'M9 15l6-6M7 11l-2 2a4 4 0 0 0 6 6l2-2M11 7l2-2a4 4 0 0 1 6 6l-2 2',
  unlink:'M8 11 5 14a4 4 0 0 0 5 5l3-3M11 8l3-3a4 4 0 0 1 5 5l-3 3M3 3l18 18',
  header:'M3 4h18v16H3zM3 10h18M7 7h10',highlight:'M3 9h18v6H3zM4 5h16M4 19h16',
  merge:'M3 4h18v16H3zM5 12h5l-2-2m2 2-2 2m11-2h-5l2-2m-2 2 2 2',
  split:'M3 4h18v16H3zM12 4v16M10 12H5l2-2m-2 2 2 2m7-2h5l-2-2m2 2-2 2',
  decimal:'M3 6h9M3 17h5m3 0h1m3-11h.1m3 0h3m-6 11h.1m3 0h3M15 2v1m0 7v4m0 6v2',
  compact:'M3 9h18M3 15h18M12 2v4l-2-2m2 2 2-2m-2 18v-4l2 2m-2-2-2 2',
  normal:'M3 9h18M3 15h18M12 6V2l-2 2m2-2 2 2m-2 14v4l2-2m-2 2-2-2',
  left:'M4 3v18M7 6h13v4H7zM7 14h8v4H7z',center:'M12 2v4m0 4v4m0 4v4M3 6h18v4H3zM7 14h10v4H7z',
  rightAlign:'M20 3v18M4 6h13v4H4zM9 14h8v4H9z',spread:'M3 4v16M21 4v16M7 7h3v10H7zm7 0h3v10h-3z',
  equal:'M4 4v16m16-16v16M7 12h10m-3-3 3 3-3 3m-4-6-3 3 3 3',
  addRow:'M3 4h18v6H3zm3 13h12m-6-4v8',delRow:'M3 4h18v6H3zm3 13h12',
  addCol:'M4 3h6v18H4zm9 9h8m-4-4v8',delCol:'M4 3h6v18H4zm9 9h8'
};
function toolIcon(key){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.classList.add('toolIcon');
  path.setAttribute('d',toolGlyphs[key]);
  path.setAttribute('stroke-width','1.6');
  path.setAttribute('vector-effect','non-scaling-stroke');
  svg.append(path);
  return svg;
}
function iconText(b,key,label=''){
  b.replaceChildren(toolIcon(key));
  if(label){const span=document.createElement('span');span.textContent=label;b.append(span)}
  if(!label&&!b.hasAttribute('aria-label')&&b.title)b.setAttribute('aria-label',b.title);
}
function initIcons(){
  for(const b of document.querySelectorAll('[data-icon]'))iconText(b,b.getAttribute('data-icon'),b.textContent?.trim());
}
initIcons();
