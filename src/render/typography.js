'use strict';
// A preset stores just the two overrides, e.g. "kai:mono", ":serif".
// Empty axes inherit the deck. Old decks without a typography property
// keep their original sheet metrics until the user explicitly changes type.
const FontStyles=(()=>{
  const cjk={
    sans:['思源黑体','"Noto Sans SC","PingFang SC","Microsoft YaHei"'],
    serif:['思源宋体','"Noto Serif SC","Songti SC",SimSun'],
    kai:['楷体','"Kaiti SC",STKaiti,KaiTi,"Noto Serif SC",SimSun'],
    fangsong:['仿宋','FangSong,STFangsong,"Noto Serif SC",SimSun'],
    round:['圆体 / 细黑','"PingFang SC",YouYuan,"Microsoft YaHei UI","Noto Sans SC"']
  };
  const latin={
    sans:['现代无衬线','Inter,"Noto Greek",Exponents,"Helvetica Neue",Arial','Inter'],
    serif:['学术衬线','"Noto Serif","Noto Greek",Exponents,"Times New Roman","Liberation Serif"','Times'],
    mono:['等宽数字','"JetBrains Mono","Noto Greek",Exponents,"Liberation Mono",Consolas,"Courier New"','Mono'],
    calibri:['Calibri 风格','Calibri,Carlito,"Segoe UI",Arial','Calibri'],
    georgia:['Georgia','Georgia,"Liberation Serif","Noto Serif","Times New Roman"','Georgia']
  };
  /** @type {Array<['cjkFont'|'latinFont', Record<string,string[]>]>} */
  const axes=[['cjkFont',cjk],['latinFont',latin]];
  const pair=p=>typeof p==='string'?p.split(':',2):[];
  const config=doc=>axes.map(([axis,fonts])=>{
    const name=doc.typography?.[axis];
    return typeof name==='string'&&Object.hasOwn(fonts,name)?name:'sans';
  });
  function stack(doc,preset){
    if(!preset&&!doc.typography)return '';
    const local=pair(preset),keys=config(doc);
    const [zh,en]=axes.map(([,fonts],i)=>fonts[Object.hasOwn(fonts,local[i])?local[i]:keys[i]][1]);
    return en+','+zh+',"Noto Greek",Exponents,Science,"Noto Sans SC","Microsoft YaHei",sans-serif';
  }
  function sheet(el,doc){
    el.style.fontFamily=stack(doc);
  }
  function render(el,preset,source){
    if(preset)el.dataset.fontPreset=preset;
    else delete el.dataset.fontPreset;
    el.style.fontFamily=stack(source,preset);
  }
  return {axes,config,pair,sheet,render};
})();
