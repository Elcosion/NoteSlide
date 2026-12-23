'use strict';
// Convert a theme to local tokens. Keep original colours when contrast allows it.
function pptxStyle({scheme,background,eastAsian,latin}){
  const bg=background||scheme.lt1||'#FFFFFF';
  const [r,g,b]=[1,3,5].map(i=>parseInt(bg.slice(i,i+2),16));
  const brightness=c=>[.213,.715,.072].reduce((a,k,i)=>a+k*parseInt(c.slice(i*2+1,i*2+3),16),0);
  const dark=brightness(bg)<140;
  const surface=surfacePreset(dark?'dark-keynote':r>=220&&r>=g&&g>b&&r-b>=4?'swiss-paper':'apple-light');
  surface.canvasBg=bg;
  const ink=dark?scheme.lt1:scheme.dk1;
  if(ink&&Math.abs(brightness(ink)-brightness(surface.cardBg))>=148)surface.inkPrimary=ink;
  const fallback=['#007AFF','#00B785','#FF8A00','#9252F5','#FF375F','#009FCB'];
  const palette=fallback.map((c,i)=>scheme['accent'+(i+1)]||c);
  const cjkFont=/仿宋|fang.?song/i.test(eastAsian)?'fangsong':/楷|kai/i.test(eastAsian)?'kai':
    /圆|圓|youyuan|round/i.test(eastAsian)?'round':/明|宋|song|serif|mincho/i.test(eastAsian)?'serif':'sans';
  const latinFont=/mono|courier|consolas|menlo/i.test(latin)?'mono':/georgia|cambria/i.test(latin)?'georgia':
    /times|serif|garamond|palatino/i.test(latin)?'serif':/calibri|carlito|aptos|segoe/i.test(latin)?'calibri':'sans';
  return {theme:{presetId:'custom',surface,palette,hideAllAccents:true},typography:{cjkFont,latinFont}};
}
function pptxLogoBox(x,y,w,h,width,height){
  if(![x,y,w,h,width,height].every(Number.isFinite)||width<=0||height<=0||w<=0||h<=0)return;
  x/=width;y/=height;w/=width;h/=height;
  if(w*h>=.08||x<0||y<0||x+w>1.001||y+h>1.001)return;
  if(y>.15&&!(y+h>.85&&(x<.16||x+w>.84)))return;
  return {x:x*960,y:y*540,w:w*960,h:h*540};
}

// Widths and padding in points. Never grow a frame into a neighbour.
function pptxLineBudget(width,ink,desiredPadding=0){
  const required=ink*1.035+.45;
  const inset=Math.max(0,Math.min(desiredPadding,(width-required)/2));
  return {inset,ratio:Math.min(1,(width-2*inset)/required)};
}
