'use strict';
const one = (s, root = document) => root.querySelector(s);
const all = (s, root = document) => [...root.querySelectorAll(s)];
const english = () => document.documentElement.lang === 'en';
const local = (zh, en) => english() ? en : zh;
const nav = one('nav');
function menu(open) {
  nav.classList.toggle('open', open);
  one('.menu').setAttribute('aria-expanded', String(open));
}
one('.menu').onclick = () => menu(!nav.classList.contains('open'));
document.addEventListener('click', e => { if (!e.target.closest('.menu')) menu(false) });
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false) });

function describe(viewer) {
  const active = one('[aria-pressed=true]', viewer);
  const image = one('img', viewer);
  image.alt = active.dataset.photo === image.dataset.first ?
    local(image.dataset.original, image.dataset.alt) : active.textContent.trim();
}
function language(lang) {
  document.documentElement.lang = lang;
  document.title = local('NoteSlide · 科研演示，井然有序', 'NoteSlide · Research slides, made simple');
  for (const el of all('[data-en]')) {
    el.dataset.zh ??= el.textContent;
    el.textContent = local(el.dataset.zh, el.dataset.en);
  }
  for (const el of all('img[data-alt]')) {
    el.dataset.original ??= el.alt;
    el.alt = local(el.dataset.original, el.dataset.alt);
  }
  for (const viewer of all('.viewer')) describe(viewer);
  for (const btn of all('[data-lang]')) btn.setAttribute('aria-pressed',String(btn.dataset.lang===lang));
  for (const [s,z,e] of [
    ['.menu','导航菜单','Navigation menu'],['.close','关闭大图','Close preview'],
    ['#trim','拖动对比去白边效果','Compare before and after trimming'],
    ['[data-dir="-1"]','上一页','Previous slide'],['[data-dir="1"]','下一页','Next slide']
  ]) one(s).setAttribute('aria-label',local(z,e));
  for (const button of all('.hash')) button.setAttribute('aria-label',local('复制','Copy ') + 'SHA-256 ' + button.dataset.copy);
  one('#status').textContent = '';
}
for (const button of all('[data-lang]')) button.onclick = () => {
  language(button.dataset.lang);
  try { localStorage.setItem('noteslide.site.lang',button.dataset.lang) } catch {}
};

const dialog = one('dialog');
for (const button of all('.shot')) button.onclick = () => {
  const {src,alt} = one('img',button);
  Object.assign(one('img',dialog), {src,alt});
  dialog.showModal();
};
dialog.onclick = () => dialog.close();
for (const viewer of all('.viewer')) {
  const choices = all('[data-photo]',viewer), img = one('img',viewer);
  const counter = one('output',viewer);
  img.dataset.first = choices[0].dataset.photo;
  let index = 0;
  function show(next) {
    index = (next + choices.length) % choices.length;
    choices.forEach((btn,i) => btn.setAttribute('aria-pressed',String(i===index)));
    if (counter) counter.textContent = '0' + (index+1) + ' / 05';
    img.src = 'assets/' + choices[index].dataset.photo + '.webp';
    describe(viewer);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      img.animate([{opacity:.35},{opacity:1}],{duration:260,easing:'ease-out'});
  }
  choices.forEach((btn,i) => {
    btn.onclick = () => show(i);
    btn.onkeydown = e => {
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      show(i + (e.key==='ArrowLeft' ? -1 : 1));
      choices[index].focus();
    };
  });
  for (const btn of all('[data-dir]',viewer)) btn.onclick = () => show(index + Number(btn.dataset.dir));
}
one('#trim').oninput = e => one('.compare').style.setProperty('--cut',e.target.value+'%');
one('#ratio').oninput = e => one('.mock').style.setProperty('--ratio',e.target.value+'%');
let dismiss;
async function copyText(value) {
  try { await navigator.clipboard.writeText(value); return true } catch {
    const temp = document.createElement('textarea');
    temp.value = value;
    temp.style.cssText = 'position:fixed;left:-9999px;top:0';
    const previous = document.activeElement;
    document.body.append(temp);
    temp.select();
    try { return document.execCommand('copy') }
    finally { temp.remove(); previous.focus({preventScroll:true}) }
  }
}
for (const btn of all('[data-copy]')) btn.onclick = async () => {
  const target = btn.dataset.copy;
  const value = target.startsWith('#') ? one(target).textContent : target;
  const copied = await copyText(value).catch(() => false);
  one('#status').textContent = copied ? local('已复制到剪贴板','Copied to clipboard') : local('请手动复制','Please copy manually');
  clearTimeout(dismiss);
  dismiss = setTimeout(() => one('#status').textContent = '',2100);
};

// A static signal trace behind the product window. No network or animation loop.
const svg = one('.waves');
for (let i=0;i<19;i++) {
  const line = document.createElementNS(svg.namespaceURI,'path');
  const y = 130 + i * 9;
  line.setAttribute('d', 'M-100 '+y+' C135 '+(y-180+i*5)+' 240 '+(410-i*17)+' 557 268 S1060 '+(475-i*16)+' 1290 '+(220+i*6)+' Q1440 '+(120+i*4)+' 1540 '+(110+11*i));
  line.setAttribute('stroke', i < 13 ? '#3184f5' : '#34bdd0');
  line.setAttribute('opacity', '.145');
  line.setAttribute('fill','none');
  svg.append(line);
}
if (location.protocol === 'file:') {
  const assembled = location.pathname.includes('/_site/');
  for (const link of all('a[href^="./app/"]')) link.href = assembled ? './app/index.html' : '../dist/index.html';
}
language(document.documentElement.lang);
document.documentElement.classList.add('translated');
