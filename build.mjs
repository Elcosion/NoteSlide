
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const read=path=>fs.readFileSync(path,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
const inline=path=>fs.readFileSync(path).toString('base64');
import {icons} from './tools/icon.mjs';
const icon=icons();
const template=read('src/index.html').replace('</head>',
  '<link rel="icon" href="'+icon+'"><style>#tabBar .logo{background:center/cover url('+icon+')}#tabBar .logo i{display:none}</style></head>');
const sample=JSON.parse(read('src/cee.json'));
sample.slides=[];sample.meta={title:'',meetingAndDate:''};
const files=Array.from(template.matchAll(/<script defer src="([^"]+)"><\/script>/g),m=>m[1]);
const styles=Array.from(template.matchAll(/<link rel="stylesheet" href="([^"]+)">/g),m=>m[1]);
const bare=template.replace(/<script defer src="[^"]+"><\/script>|<link rel="stylesheet" href="[^"]+">/g,'');
const vendor=['katex.min.js','fflate.js'];
const licenses=['LICENSE','fflate-LICENSE.txt'].map(name=>'/*\n'+read('src/vendor/'+name)+'\n*/\n').join('');
function scripts(doc){
  return licenses+files.map(name=>name==='sample.js'?'const sample='+JSON.stringify(doc):
    read('src/'+(vendor.includes(name)?'vendor/':'')+name)).join('\n;\n');
}
export function desktop(app){
  fs.copyFileSync('src/vendor/fflate.js',app+'fflate.js');
  for(const dir of ['fonts','assets']) fs.mkdirSync(app+dir,{recursive:true});
  for(const a of Object.values(sample.assets)) fs.copyFileSync('src/'+a.src,app+a.src);
  for(const dir of ['src/vendor','resources/fonts']){
    for(const name of fs.readdirSync(dir)) if(name.endsWith('.woff2')) fs.copyFileSync(dir+'/'+name,app+'fonts/'+name);
  }
  fs.writeFileSync(app+'assets.json',JSON.stringify(Object.values(sample.assets).map(a=>a.filename)));
  const greek=[400,700].map(w=>"@font-face{font-family:'Noto Greek';font-weight:"+w+";src:url(fonts/noto-sans-greek-"+w+"-normal.woff2);unicode-range:U+0370-03FF}").join('');
  const extra="@font-face{font-family:Science;src:url(fonts/math.woff2)}@font-face{font-family:Exponents;src:url(fonts/minus.woff2);unicode-range:U+207B}";
  const cjk=['noto','serif'].map(f=>read('resources/fonts/'+f+'.css').replaceAll('url(','url(fonts/')).join('\n');
  const latin=[['Inter','inter'],['Noto Serif','noto-serif'],['JetBrains Mono','jetbrains-mono']]
    .flatMap(([family,file])=>[400,700].map(weight=>`@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url(fonts/${file}-latin-${weight}-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2212,U+2215}`)).join('\n');
  const css=styles.map(name=>name==='katex.css'?math:read('src/'+name)).join('\n');
  fs.writeFileSync(app+'app.css',cjk+latin+greek+extra+css+
    "\n.sheet,#symbols button{font-family:'Noto Sans SC','Noto Greek',Exponents,Science,'Microsoft YaHei',sans-serif}");
  fs.writeFileSync(app+'app.js',scripts(sample));
  fs.writeFileSync(app+'index.html',bare.replace('font-src data:',"font-src 'self'").replace('</head>',
    '<link rel="stylesheet" href="app.css"><script defer src="app.js"></script></head>'));
}
const math=read('src/vendor/katex.min.css').replace(/src:url\(fonts\/([\w-]+\.woff2)\)[^}]+/g,
  (_,name)=>'src:url(fonts/'+name+') format("woff2")');
const web=structuredClone(sample);
for(const a of Object.values(web.assets)) a.src='data:'+a.mimeType+';base64,'+inline('src/'+a.src);
const css=styles.map(name=>name==='katex.css'?math.replace(/url\(fonts\/([^)]+)\)/g,
  (_,name)=>'url(data:font/woff2;base64,'+inline('src/vendor/'+name)+')'):read('src/'+name)).join('\n');
if(/url\((?!["']?data:)/.test(css)||css.split('data:font/woff2').length!==21) throw Error('Unexpected fonts');
const js=scripts(web).replace(/<\/script/gi,'<\\/script');
const hash=createHash('sha256').update(js).digest('base64');
const bundled=bare.replace("script-src 'self'","script-src 'sha256-"+hash+"'").replace("img-src 'self'","img-src")
  .replace('</head>',()=>'<style>'+css+'</style></head>').replace('</body>',()=>'<script>'+js+'</script></body>');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',bundled);
console.log('NoteSlide 3.1 · dist/index.html');
