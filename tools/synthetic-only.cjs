const fs=require('node:fs');
const orig=fs.readFileSync;
fs.readFileSync=function(file,...rest){
 if(/(?:src[\\/](?:project|cee)\.json|tools[\\/]fixtures[\\/]|docs[\\/]references[\\/]|artifacts[\\/]m\d)/i.test(String(file))) throw Error("Non-synthetic fixture");
 return orig.call(this,file,...rest);
};
