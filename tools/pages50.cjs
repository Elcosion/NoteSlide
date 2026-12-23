'use strict';
// Exercise the same public directory and project prefix as Pages.
const {chromium}=require('playwright'),http=require('node:http'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve('output/v5.0/_site'),prefix='/NoteSlide/';
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,p.slice(prefix.length)+(p.endsWith('/')?'index.html':''));
  if(!p.startsWith(prefix)||!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return}
  res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.css':'text/css','.js':'text/javascript','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
async function test(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port+prefix;
  const c=await chromium.launchPersistentContext(fs.mkdtempSync(path.resolve('output/v5.0/site-')),{headless:true,channel:'chrome',locale:'zh-CN'});
  const results={views:[],errors:[],external:[]};
  try{
    const p=await c.newPage();p.setDefaultTimeout(9000);
    await c.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(results.external.push(r.request().url().slice(0,90)),r.abort()));
    p.on('pageerror',e=>results.errors.push(e.message));p.on('console',m=>{if(m.type()==='error')results.errors.push(m.text().slice(0,130))});
    await p.goto(url);
    for(const [index,name] of ['Portable','Setup'].entries()){
      const exe='release/NoteSlide-'+name+'-5.0.0-x64.exe';
      assert.equal(await p.locator('.hash').nth(index).getAttribute('data-copy'),require('node:crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex'));
    }
    results.alternateImages=await p.evaluate(async()=>{
      const urls=new Set([...document.querySelectorAll('[data-photo]')].map(el=>el.dataset.photo));
      for(const name of urls){const image=new Image();image.src='assets/'+name+'.webp';await image.decode()}
      return urls.size;
    });
    for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
      await p.setViewportSize(viewport);
      for(const lang of ['zh-CN','en']){
        await p.click('[data-lang="'+lang+'"]');
        await p.click('[data-photo="tutorial_grid"]');
        const view=await p.evaluate(async()=>{
          const imgs=[...document.querySelectorAll('img[src]')].filter(i=>i.getAttribute('src'));
          await Promise.all(imgs.map(i=>{i.loading='eager';return i.decode()}));
          return {width:innerWidth,lang:document.documentElement.lang,overflow:document.documentElement.scrollWidth-innerWidth,images:imgs.length};
        });
        results.views.push(view);assert.equal(view.lang,lang);assert.equal(view.overflow,0);
        assert.doesNotMatch(await p.locator('body').innerText(),/\bCEE\b|eTOF|CEPC/i);
        assert.equal(await p.locator('a[href*="/v5.0.0/"][href$=".exe"]').count(),4);
      }
    }
    await p.setViewportSize({width:1440,height:900});
    await p.locator('a[href="./app/"]').first().click();
    await p.waitForSelector('body[data-ready]');assert.equal(p.url(),url+'app/');
    results.pages=await p.locator('#pages .thumb').count();assert.equal(results.pages,5);
    assert.doesNotMatch(await p.locator('#pages').textContent(),/\bCEE\b|eTOF|CEPC/i);
    assert.deepEqual(results.errors,[]);assert.deepEqual(results.external,[]);
  }finally{console.log(results);await c.close()}
  fs.writeFileSync('artifacts/v5.0/site.json',JSON.stringify(results,null,2));
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
