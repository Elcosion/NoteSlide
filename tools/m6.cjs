'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {resolve,join}=require('node:path');
const {desktop,ready,write,destination,errors,external}=require('./verify.cjs');
const {unzipSync}=require('../src/vendor/fflate.js');
const out=resolve('output/m6'),art=resolve('artifacts/m6'),demo=join(art,'m6_showcase.noteslide');
const keyOf=f=>JSON.parse(Buffer.from(unzipSync(fs.readFileSync(f))['project.json']).toString());
const active='#deck .active ';
const shot=async(p,name)=>{
  await p.mouse.move(300,23);await p.waitForTimeout(280);
  await p.screenshot({path:join(art,name+'.png'),scale:'css'});
};
async function print(p,ea,file){
  await ready(p);await destination(ea,file);
  const over=await p.evaluate(()=>{AutoFit.flush();textFits();return [...document.querySelectorAll('#deck .overflow,#deck .outside')].map(x=>x.innerText)});
  assert.deepEqual(over,[]);
  await p.evaluate(()=>message(''));await p.click('#export');
  await p.waitForFunction(()=>host.idle()&&$('status').textContent==='PDF 已保存。',null,{timeout:20000});
  console.log('PDF',file);
}
async function create(p,ea){
  await p.evaluate(()=>{
    const labels=project.slides[2].elements.filter(n=>n.type==='card');
    function make(layout,title,subtitle,rows){
      const s=createSlide(layout);
      for(const n of s.elements.filter(b=>b.type==='text'))n.doc={...rich(n.role==='page-title'?title:subtitle),fontPreset:'sans:sans'};
      Object.values(s.cards).forEach((card,i)=>card.blocks.forEach((b,j)=>{
        const value=rows[i][j];
        if(b.type==='image'){b.imageAssetId=value;return}
        if(!value)throw Error('Missing '+b.kind);
        b.doc=rich(value);
        if(b.kind==='step'||b.kind==='title')b.doc.fontPreset='sans:sans';
        if(b.kind==='metric')b.doc.fontPreset='sans:mono';
      }));
      return s;
    }
    const metrics=labels.map(c=>c.blocks.map(b=>plain(b.doc)));
    metrics[2][2]='在探测器中区分相邻的两条径迹，要求最小可分辨间距小于 3 cm。';
    const a=make('four-metrics','CEE 径迹重建的性能目标','用动量分辨率、重建效率、双径迹分辨能力和联合重建残差衡量重建质量。',metrics);
    const b=make('three-column-cards','从击中点到候选径迹','元胞自动机（CA）生成径迹种子，卡尔曼滤波器（KF）逐点更新拟合结果。',[
      ['01    CA','构建元胞','cee-4-1','配对不同探测层的击中点，保留方向和位置相容的组合。'],
      ['02    CA','生成径迹种子','cee-4-2','连接相容的元胞，保留至少包含 5 个击中点的候选路径。'],
      ['03    KF','拟合候选径迹','cee-4-3','逐点更新径迹参数和协方差。'],
      ['筛选依据','同一组起始击中点可能通向不同的候选径迹，需结合拟合质量进行筛选。']
    ]);
    const c=make('two-figure-compare','TPC 与 MWDC 联合寻迹','',[
      ['探测器几何布局','cee-7-1','TPC 与 MWDC 覆盖不同的探测区域。'],
      ['击中点的分配','cee-7-2','沿候选径迹寻找相容的击中点。'],
      ['联合拟合','将两个探测器中的击中点关联起来，检查拟合后的残差。']
    ]);
    project.meta.title='CEE 径迹重建';project.slides=[a,b,c];
    project.footer={...project.footer,text:'CEE 合作组  ·  径迹重建',pageNumberFormat:'number-total'};
    a.notes='此页展示设计目标，不能当作实测结果。';
    current=0;sweep();redraw();
  });
  await p.click('#typeSettings summary');
  await p.selectOption('#cjkFont','serif');await p.selectOption('#latinFont','serif');
  await p.click('#typeSettings summary');await p.evaluate(()=>go(2));await p.check('#backup');
  await p.evaluate(()=>go(1));
  const body=p.locator(active+'.card').nth(2).locator('.field').last();
  await body.click();await p.keyboard.press('Control+a');
  await p.keyboard.insertText('逐点更新径迹参数和协方差，再按 ');
  await p.keyboard.type('$\\chi^2$ ');
  await p.keyboard.insertText('比较候选径迹。');
  assert.equal(await body.locator('.katex').count(),1);
  const first=p.locator(active+'.card').first().locator('.field').last();
  await first.click();await p.keyboard.press('Control+a');await p.keyboard.type('- ');
  await p.keyboard.insertText('配对不同探测层的击中点。');
  await p.keyboard.press('Enter');await p.keyboard.insertText('保留角度和位置相容的组合。');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(450);await ready(p);
  const data=await p.evaluate(()=>{
    AutoFit.flush();
    return project.slides.slice(0,2).map(s=>Object.values(s.cards).filter(c=>c.syncGroupId).map(c=>c.blocks.map(b=>[b.kind||b.type,b.rect.y,b.rect.h])));
  });
  for(const [i,group] of data.entries()){
    assert.equal(group.length,4-i);
    for(const col of group)assert.deepEqual(col,group[0]);
  }
  console.log('Group geometry',data.map(g=>g[0]));
  fs.writeFileSync(join(out,'groups.json'),JSON.stringify(data,null,2));
  await write(p,ea,demo,true);
}
async function reopen(p,ea){
  const packed=await p.evaluate(()=>JSON.parse(fflate.strFromU8(fflate.unzipSync(archive.pack())['project.json'])));
  assert.deepEqual(packed,keyOf(demo));
  assert.equal(await p.locator('#pdfBackup').getAttribute('aria-pressed'),'false');
  await p.evaluate(()=>go(0));await p.click('#typeSettings summary');
  await shot(p,'sync_text');
  await p.locator(active+'.card .field').first().click();await p.click('#fontChoice');
  await shot(p,'fonts');await p.keyboard.press('Escape');
  await p.evaluate(()=>{go(1);$('stage').focus()});
  await shot(p,'sync_figure');
  await p.keyboard.press('?');await p.waitForSelector('#shortcuts');await shot(p,'shortcuts');await p.keyboard.press('Escape');
  await p.locator(active+'.card').nth(2).click({button:'right',position:{x:21,y:8}});
  await p.waitForSelector('#copyCardPNG');await shot(p,'card_menu');
  // Exercise the native ClipboardItem API. Capture the bytes at write time
  // without changing the user's operating-system clipboard.
  await ea.evaluate(({clipboard})=>{
    globalThis.realWrite=clipboard.write;
    clipboard.write=async items=>{
      const data=await items[0].getType('image/png');
      globalThis.copied=Buffer.from(await data.arrayBuffer());
    };
  });
  await p.click('#copyCardPNG');
  await p.waitForFunction(()=>host.idle(),null,{timeout:18000});
  console.log('Copy',await p.locator('#status').textContent());
  const png=await ea.evaluate(({clipboard})=>{clipboard.write=realWrite;return globalThis.copied?.toString('base64')});
  assert(png);fs.writeFileSync(join(art,'m6_card_copy.png'),Buffer.from(png,'base64'));
  await p.locator(active+'.slot').first().click({button:'right'});
  await shot(p,'image_menu');
  const bytes=await p.evaluate(()=>host.source(project.assets[byCard(pages[current].querySelector('.slot')).imageAssetId]).split(',')[1]);
  const ext=await p.evaluate(()=>project.assets[byCard(pages[current].querySelector('.slot')).imageAssetId].mimeType==='image/png'?'png':'jpg');
  const original=join(out,'original.'+ext);
  await destination(ea,original);await p.click('#menuOriginal');await p.waitForFunction(()=>host.idle());
  assert(fs.readFileSync(original).equals(Buffer.from(bytes,'base64')));
  await print(p,ea,join(out,'main.pdf'));
  await p.click('#pdfBackup');assert.equal(await p.locator('#pdfBackup').getAttribute('aria-pressed'),'true');
  await print(p,ea,join(art,'m6_showcase.pdf'));
}
(async()=>{
  // Run only when the user has agreed to replace the OS clipboard.
  if(process.argv.includes('--system-clipboard')){
    await desktop(demo,async(p,ea)=>{
      await p.evaluate(()=>go(1));
      await p.locator(active+'.card').nth(2).click({button:'right',position:{x:21,y:8}});
      await p.click('#copyCardPNG');
      await p.waitForFunction(()=>host.idle(),null,{timeout:18000});
      const message=await p.locator('#status').textContent();console.log(message);
      assert.equal(message,'已复制高清便签 PNG。');
      const native=await ea.evaluate(async({clipboard})=>{
        const item=(await clipboard.read()).find(it=>it.types.includes('image/png'));
        if(!item)return null;
        return Buffer.from(await (await item.getType('image/png')).arrayBuffer()).toString('base64');
      });
      assert(native);
      const png=Buffer.from(native,'base64');
      assert.equal(png.readUInt32BE(16),640);assert.equal(png.readUInt32BE(20),654);
      fs.writeFileSync(join(out,'native-readback.png'),png);
      console.log('Windows native PNG',png.length);
    });
    assert.deepEqual([...errors,...external],[]);
    return;
  }
  if(!process.argv.includes('--resume')){
    if(!process.argv.includes('--demo')){
      await desktop(resolve('artifacts/cee_demo.noteslide'),(p,ea)=>print(p,ea,join(art,'cee_v4_compat.pdf')));
      await desktop(join(out,'inputs/m5_showcase.noteslide'),async(p,ea)=>{await p.click('#pdfBackup');await print(p,ea,join(out,'legacy.pdf'))});
    }
    await desktop(null,create);
  }
  await desktop(demo,reopen);
  assert.deepEqual([...errors,...external],[]);
  fs.writeFileSync(join(out,'desktop.json'),JSON.stringify({errors,external,reopened:true,originalBytes:true}));
})().catch(e=>{console.error(e);process.exitCode=1});
