'use strict';
function sheetSurface(page,s,doc){
  const t=doc.theme.surface||masters['apple-light'];
  const d=doc.theme.surface?.presetId||'apple-light';
  page.dataset.surface=d;
  page.classList.toggle('priorSurface',!doc.theme.surface);
  page.style.backgroundColor=doc.theme.surface?t.canvasBg:s.backgroundColor||'white';
  const tokens={primary:t.inkPrimary,secondary:t.inkSecondary,muted:t.inkMuted,rule:t.dividerColor,th:t.tableHeaderBg,card:t.cardBg};
  for(const [key,value] of Object.entries(tokens))page.style.setProperty('--ns-'+key,value);
  page.style.setProperty('--org-color',doc.theme.palette[0]);
  page.style.setProperty('--accent',surfaceAccent(doc.theme,doc.theme.palette[0]));
}
function surfaceAccent(theme,hex){
  return theme.surface?.presetId==='dark-keynote'?nightInk(hex):hex;
}
function paperSurface(el,card,s,theme){
  const t=theme.surface, dark=t?.presetId==='dark-keynote',a=card.accent;
  const color=surfaceAccent(theme,a?.customColor||theme.palette[a?.slot??0]);
  el.style.setProperty('--accent',color);
  el.style.setProperty('--ns-accent',Bento.accentShown(s,a,theme)?color:surfaceAccent(theme,theme.palette[0]));
  const look=card.paperLook||{},bare=t?.presetId==='pure-white';
  if(bare&&!look.background&&!look.border&&!look.shadow){
    Object.assign(el.style,{backgroundColor:'transparent',borderRadius:'0',boxShadow:'none'});
    return color;
  }
  const banner=card.variant==='banner';
  const st=card.style,base=t?.cardBg??st.fill,border=t?.cardBorderColor??st.borderColor;
  const radius=t?banner?({'apple-light':13,'dark-keynote':12,'swiss-paper':4})[t.presetId]:t.cardRadiusPt:st.radiusPt;
  const edge=card.tinted?blendHex(border,color,dark ? 0.3:.18):border;
  const shadows=[];
  if(look.border??(!bare&&(t?.cardBorderWidthPt??st.borderWidthPt)>0))
    shadows.push('inset 0 0 0 '+(t?.cardBorderWidthPt||st.borderWidthPt||.5)+'pt '+edge);
  if(look.shadow??t?.cardShadow??st.shadow)shadows.push('0 2.7pt 9.8pt rgba(32,32,32,.095)');
  Object.assign(el.style,{backgroundColor:(look.background??!bare)?card.tinted?blendHex(base,color,dark ? 0.12:.05):base:'transparent',
    borderRadius:(radius??0)+'pt',boxShadow:shadows.join(',')||'none'});
  return color;
}
function fieldInk(doc,color){
  const t=doc.theme.surface;
  if(!t)return color;
  if(color===ink)return t.inkPrimary;
  if(color===bodyInk||color===labelInk)return t.inkSecondary;
  if(color===weak)return t.inkMuted;
  return surfaceAccent(doc.theme,color);
}
