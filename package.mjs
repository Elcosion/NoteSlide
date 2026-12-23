import {brand} from './tools/pe.mjs';
import {desktop} from './build.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {unzipSync}=createRequire(import.meta.url)('./src/vendor/fflate.js');
const dest='release/NoteSlide-win32-x64-5.0.0/';
const app=dest+'resources/app/';
const raw=fs.readFileSync('resources/runtime/electron.zip');
const sha='995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3';
if(createHash('sha256').update(raw).digest('hex')!==sha) throw Error('Unexpected Electron 45.8.2 binary');
const target=name=>dest+(name==='electron.exe'?'NoteSlide.exe':name);
const locales=new Set(['locales/en-US.pak','locales/zh-CN.pak']);
const files=unzipSync(raw,{filter:f=>!f.name.endsWith('/')&&f.name!=='resources/default_app.asar'&&
  (!f.name.startsWith('locales/')||locales.has(f.name))&&!/\.(map|pdb|log|d\.ts)$/i.test(f.name)&&
  (f.name==='electron.exe'||!fs.existsSync(target(f.name))||fs.statSync(target(f.name)).size!==f.originalSize||process.argv.includes('--refresh'))});
for(const [name,data] of Object.entries(files)){
  fs.mkdirSync(path.dirname(target(name)),{recursive:true});
  if(name!=='electron.exe')fs.writeFileSync(target(name),data);
}
fs.mkdirSync(app,{recursive:true});
for(const name of fs.readdirSync('electron').filter(name=>/\.m?js$/.test(name)||name==='package.json')) fs.copyFileSync('electron/'+name,app+name);
desktop(app);
fs.mkdirSync(dest+'bin',{recursive:true});
fs.copyFileSync('bin/noteslide.cmd',dest+'bin/noteslide.cmd');
fs.copyFileSync('src/core/public-auditor.js',app+'public-auditor.js');
fs.copyFileSync('src/core/md-deck-parser.js',app+'md-deck-parser.js');
fs.copyFileSync('ai/mcp/server.mjs',app+'server.mjs');
fs.copyFileSync('ai/skill/SKILL.md',app+'SKILL.md');
for(const dir of ['examples','templates']){
  fs.mkdirSync(app+'ai/'+dir,{recursive:true});
  for(const file of fs.readdirSync('ai/'+dir)){
    if(/^[a-z0-9_-]+\.(?:md|svg|json|nstpl)$/i.test(file))
      fs.copyFileSync('ai/'+dir+'/'+file,app+'ai/'+dir+'/'+file);
  }
}
for(const ext of ['png','ico'])fs.copyFileSync('dist/NoteSlide.'+ext,app+'NoteSlide.'+ext);
fs.copyFileSync('dist/NoteSlide.ico',app+'assets/app.ico');
for(const type of ['doc','tpl'])fs.copyFileSync('dist/'+type+'.ico',app+'assets/'+type+'.ico');
fs.copyFileSync('ai/schema/ai-deck.schema.json',app+'ai-deck.schema.json');
brand(dest+'NoteSlide.exe',files['electron.exe'],app+'assets/app.ico');
fs.copyFileSync('resources/fonts/Math-OFL.txt',dest+'NotoSansMath-OFL.txt');
fs.copyFileSync('resources/fonts/OFL.txt',dest+'NotoSansSC-OFL.txt');
fs.copyFileSync('resources/fonts/Greek-OFL.txt',dest+'NotoSans-Greek-OFL.txt');
for(const font of ['NotoSerifSC','NotoSerif','Inter','JetBrainsMono']){
  const license=font+'-OFL.txt';
  fs.copyFileSync('resources/fonts/'+license,dest+license);
}
for(const where of [dest,'dist/']){
  fs.copyFileSync('src/vendor/pdfjs-LICENSE.txt',where+'pdfjs-LICENSE.txt');
  fs.copyFileSync('src/vendor/LICENSE',where+'KaTeX-LICENSE.txt');
  fs.copyFileSync('src/vendor/pptxgen-LICENSE.txt',where+'pptxgen-LICENSE.txt');
  fs.copyFileSync('src/vendor/fflate-LICENSE.txt',where+'fflate-LICENSE.txt');
}
console.log(dest+'NoteSlide.exe');
