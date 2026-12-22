import fs from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';


// Fixed vocabulary of NoteSlide.svg: rounded rectangles, a two-stop gradient
// and source-over compositing. No external renderer is needed to build offline.
function raster(svg,n){
  const color=h=>[...Buffer.from(h.slice(1),'hex')];
  const [a,b]=[...svg.matchAll(/stop-color="(.*?)"/g)].map(m=>color(m[1]));
  const shapes=[...svg.matchAll(/<rect (.*?)\/>/g)].map(m=>{
    const {x,y,width,height,rx,fill,opacity}=Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]+)"/g)].map(v=>v.slice(1)));
    return {x:+x,y:+y,w:+width,h:+height,r:+rx,alpha:+(opacity||1),rgb:fill.startsWith('#')?color(fill):null};
  });
  const rows=Buffer.alloc(n*(n*4+1));
  let off=0;
  for(let j=0;j<n;j++){
    off++;
    for(let i=0;i<n;i++){
      let accum=[0,0,0,0];
      for(let k=0;k<16;k++){
        const x=(i+((k%4)+.5)/4)*20/n,y=(j+(Math.floor(k/4)+.5)/4)*20/n;
        let rgb,alpha=0;
        for(const s of shapes){
          const dx=Math.max(0,s.x+s.r-x,x-s.x-s.w+s.r),dy=Math.max(0,s.y+s.r-y,y-s.y-s.h+s.r);
          if(dx*dx+dy*dy>s.r*s.r)continue;
          const f=Math.min(1,Math.max(0,((x-3)*14+y*20)/596));
          const v=s.rgb||a.map((c,d)=>c+(b[d]-c)*f);
          rgb=!alpha||s.alpha===1?v:v.map((c,d)=>c*s.alpha+rgb[d]*(1-s.alpha));
          alpha=1;
        }
        if(alpha){for(let d=0;d<3;d++)accum[d]+=rgb[d];accum[3]++}
      }
      for(let d=0;d<3;d++)rows[off++]=Math.round(accum[d]/(accum[3]||1));
      rows[off++]=Math.round(255*accum[3]/16);
    }
  }
  function chunk(kind,bytes){
    const buf=Buffer.alloc(bytes.length+12);
    buf.writeUInt32BE(bytes.length);buf.write(kind,4);bytes.copy(buf,8);
    buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);
    return buf;
  }
  const hdr=Buffer.alloc(13);
  hdr.writeUInt32BE(n);hdr.writeUInt32BE(n,4);hdr[8]=8;hdr[9]=6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',hdr),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
function bundle(svg){
  const sizes=[16,24,32,48,64,128,256],frames=sizes.map(n=>raster(svg,n));
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  frames.forEach((f,i)=>{
    const p=6+16*i;
    header[p]=header[p+1]=sizes[i]%256;
    header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6);
    header.writeUInt32LE(f.length,p+8);header.writeUInt32LE(offset,p+12);
    offset+=f.length;
  });
  return {ico:Buffer.concat([header,...frames]),png:frames.at(-1)};
}
export function icons(){
  const svg=fs.readFileSync('src/assets/NoteSlide.svg','utf8').replace(/^\uFEFF/,'').trim();
  const app=bundle(svg);
  const doc=bundle(`<svg>
    <stop stop-color="#46a4ff"/><stop stop-color="#0457df"/>
    <rect x="2" y="0" width="16" height="20" rx="3.5" fill="#8597ac"/>
    <rect x="2.6" y=".6" width="14.8" height="18.8" rx="3" fill="#ffffff"/>
    <rect x="4.5" y="3" width="11" height="10" rx="3.2" fill="url(#blue)"/>
    <rect x="6" y="6" width="6.8" height="5" rx="1.2" fill="#ffffff" opacity=".47"/>
    <rect x="7.2" y="5" width="6.8" height="5" rx="1.2" fill="#ffffff"/>
    <rect x="8.4" y="6" width="3.6" height="1" rx=".5" fill="#086bdc"/>
    <rect x="4.5" y="15.3" width="5" height="1.6" rx=".8" fill="#007aff"/>
    <rect x="10" y="15.3" width="2.6" height="1.6" rx=".8" fill="#12ac8d"/>
    <rect x="13" y="15.3" width="2.5" height="1.6" rx=".8" fill="#ff9500"/>
  </svg>`);
  const tpl=bundle("<svg>\n    <stop stop-color=\"#49ACFF\"/><stop stop-color=\"#0059D9\"/>\n    <rect x=\"2\" y=\"0\" width=\"16\" height=\"20\" rx=\"3.5\" fill=\"#1173DE\"/>\n    <rect x=\"2.8\" y=\".8\" width=\"14.4\" height=\"18.4\" rx=\"2.8\" fill=\"#FFFFFF\"/>\n    <rect x=\"4.5\" y=\"4\" width=\"7\" height=\"2\" rx=\"1\" fill=\"#1173DE\"/>\n    <rect x=\"4.5\" y=\"8.1\" width=\"5\" height=\"8\" rx=\"1.2\" fill=\"url(#blue)\"/>\n    <rect x=\"10.5\" y=\"8.1\" width=\"5\" height=\"3.5\" rx=\"1\" fill=\"#16B3AA\"/>\n    <rect x=\"10.5\" y=\"12.6\" width=\"5\" height=\"3.5\" rx=\"1\" fill=\"#84BBFE\"/>\n    <rect x=\"12.3\" y=\"0\" width=\"6.2\" height=\"6.2\" rx=\"1.8\" fill=\"url(#blue)\"/>\n    <rect x=\"13.55\" y=\"2.5\" width=\"3.7\" height=\"1.2\" rx=\".6\" fill=\"#FFFFFF\"/>\n    <rect x=\"14.8\" y=\"1.25\" width=\"1.2\" height=\"3.7\" rx=\".6\" fill=\"#FFFFFF\"/>\n  </svg>");
  fs.mkdirSync('dist',{recursive:true});
  fs.writeFileSync('dist/NoteSlide.ico',app.ico);
  fs.writeFileSync('dist/NoteSlide.png',app.png);
  fs.writeFileSync('dist/doc.ico',doc.ico);
  fs.writeFileSync('dist/tpl.ico',tpl.ico);
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
}
