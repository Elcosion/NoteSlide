import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
const cfg=ts.getParsedCommandLineOfConfigFile('tsconfig.json',{},ts.sys);
const prog=ts.createProgram(cfg.fileNames,cfg.options),check=prog.getTypeChecker();
const files=prog.getSourceFiles().filter(f=>!f.isDeclarationFile&&!f.fileName.includes('node_modules'));
const name=f=>path.relative('.',f.fileName).replaceAll('\\','/');
const symbols={},deps={},usage=new Map(),stats={};
for(const f of files){
  const file=name(f),refs=new Set();
  stats[file]=f.text.trimEnd().split('\n').length;
  function walk(n){
    if(ts.isIdentifier(n)){
      const sym=ts.isShorthandPropertyAssignment(n.parent)?check.getShorthandAssignmentValueSymbol(n.parent):check.getSymbolAtLocation(n);
      const def=sym?.valueDeclaration;
      if(def&&files.includes(def.getSourceFile())){
        usage.set(sym,(usage.get(sym)||0)+1);
        const other=name(def.getSourceFile());
        if(file!==other){refs.add(other);(symbols[file]??={})[sym.name]=other}
      }
    }
    ts.forEachChild(n,walk);
  }
  walk(f);deps[file]=[...refs].sort();
}
const unused=[...usage].filter(([s,n])=>{
  const d=s.valueDeclaration;
  return n===1&&(ts.isFunctionDeclaration(d)&&ts.isSourceFile(d.parent)||ts.isVariableDeclaration(d)&&ts.isSourceFile(d.parent.parent.parent));
}).map(([s])=>name(s.valueDeclaration.getSourceFile())+' '+s.name);
const sources=files.map(f=>f.text).join('\n')+fs.readFileSync('src/index.html','utf8');
const candidates=new Set();
for(const f of fs.readdirSync('src',{recursive:true}).filter(n=>n.endsWith('.css')&&!n.startsWith('vendor'))){
 const css=fs.readFileSync('src/'+f,'utf8');
 for(const m of css.replace(/\/\*.*?\*\//gs,'').matchAll(/(?:^|[{}])\s*([^{}]+)(?=\{)/g)){
   for(const [sel,k] of m[1].matchAll(/[.#]([a-zA-Z_][\w-]*)/g))if(!sources.includes(k))candidates.add(sel);
 }
}
const layers={core:0,layout:1,render:2,host:3,ui:4};
for(const [file,refs] of Object.entries(deps)){
 const layer=f=>layers[f.split('/')[1]];
 for(const other of refs)if(layer(file)<layer(other))throw Error(file+' depends on '+other);
}
if(unused.length)throw Error('Unused declarations: '+unused.join(', '));
const core=Object.keys(deps).filter(f=>f.startsWith('src/core'));
console.log(unused,[...candidates],Object.fromEntries(core.map(f=>[f,deps[f]])));
fs.mkdirSync('output/m8',{recursive:true});
fs.writeFileSync('output/m8/architecture.json',JSON.stringify({stats,deps,symbols,unused,cssCandidates:[...candidates]},null,2));
if(core.some(f=>deps[f].some(d=>!core.includes(d))))throw Error('core has external dependencies');
