'use strict';
const fs=require('node:fs'),path=require('node:path');
function bindMarkdown({handle,output}){
  handle('markdown',async(client,{markdown,assets},options)=>{
    if(typeof markdown!=='string'||!Array.isArray(assets)||assets.length>4094)throw Error('Markdown 数据无效');
    return output.save(client,options,'md','导出为 Markdown','',root=>markdownFiles(root,markdown,assets));
  });
}
function markdownFiles(root,markdown,assets){
    const dir=path.join(root,'assets');
    if(assets.length){
      fs.mkdirSync(dir,{recursive:true});
      if(fs.lstatSync(dir).isSymbolicLink())throw Error('请选择不含 assets 快捷链接的目录');
    }
    for(const {name,base64} of assets){
      if(typeof name!=='string'||!/^figure-[\w-]{1,128}\.(png|jpg|webp|svg)$/.test(name)||typeof base64!=='string')throw Error('图片文件名或格式无效');
      const data=Buffer.from(base64,'base64'),target=path.join(dir,name);
      // Only a confirmed .md destination may be replaced. Reuse identical
      // originals and never overwrite a pre-existing sibling image.
      try{fs.writeFileSync(target,data,{flag:'wx'})}
      catch(e){
        if(e.code!=='EEXIST')throw e;
        const stat=fs.lstatSync(target);
        if(!stat.isFile()||stat.size!==data.length||!data.equals(fs.readFileSync(target))){
          const next='figure-'+require('node:crypto').randomUUID()+path.extname(name);
          fs.writeFileSync(path.join(dir,next),data,{flag:'wx'});
          markdown=markdown.replaceAll('](assets/'+name+')','](assets/'+next+')');
        }
      }
    }
    return markdown;
}
module.exports={bindMarkdown};
