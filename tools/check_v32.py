"""Read back M8 compatibility prints and the 3.2 vector / pixel exports."""
from hashlib import sha256
from pathlib import Path
import json
import pypdfium2 as pf
from pypdf import PdfReader
from PIL import Image
from check_m4 import font_names, archive

root = Path(__file__).resolve().parents[1]
art, out = root/'artifacts/v3.2', root/'output/v32'
night, paper = (17,17,19), (250,249,246)
results = {}


def inspect(image, expected, scale):
    w, h = image.size
    assert (w,h) == (960*scale,540*scale)
    for rect in [(0,0,w,1),(0,0,1,h),(0,h-1,w,h),(w-1,0,w,h)]:
        colors = image.crop(rect).getcolors()
        assert colors and len(colors) == 1 and colors[0][1] == expected, colors
    return dict(width=w, height=h, edgePixels=2*(w+h)-4, color=expected,
                pixels=sha256(image.tobytes()).hexdigest())


for name, expected in [('ai_dark_build',night),('dark_keynote_showcase',night),('swiss_paper_showcase',paper)]:
    path = art/(name+'.pdf')
    pdf, reader = pf.PdfDocument(path), PdfReader(path)
    assert len(pdf) == len(reader.pages) == 2
    pages = results[name] = []
    for i, page in enumerate(pdf):
        assert page.get_size() == (960,540)
        raw = reader.pages[i]
        fonts = font_names(raw)
        assert any('KaTeX' in f for f in fonts)
        assert any(('NotoSansSC' if expected == night else 'NotoSerifSC') in f for f in fonts)
        text = ''.join(raw.extract_text().split())
        assert ('合成光谱与模拟读数' if not i else '合成信号') in text
        assert not any(s in text for s in ['高亮此行','风格母版','自动去白边','编辑公式','\ufffd'])
        assert not list(page.get_objects(filter=[3]))
        entry = inspect(page.render(scale=2).to_pil().convert('RGB'), expected, 2)
        entry.update(fonts=fonts, chars=len(text))
        pages.append(entry)
    pdf.close()
assert [p['pixels'] for p in results['dark_keynote_showcase']] == [p['pixels'] for p in results['ai_dark_build']]

for folder, scale, color in [('dark',2,night),('dark3',3,night),('swiss',3,paper)]:
    results[folder] = [inspect(Image.open(out/folder/f'{i:02d}.png').convert('RGB'),color,scale) for i in (1,2)]

for name in ['apple-light','dark-keynote','swiss-paper']:
    doc = archive(root/'ai/templates'/(name+'.nstpl'),4,3)[0]
    assert doc['theme']['surface']['presetId'] == name
doc = archive(art/'dark_keynote_showcase.noteslide',4,2)[0]
assert doc['transition']=='fade'
before, after = [pf.PdfDocument(p) for p in (root/'artifacts/v3.1/ai_generated.pdf',out/'previous.pdf')]
assert len(before)==len(after)==5
for a,b in zip(before,after):
    assert a.render(2).to_pil().tobytes()==b.render(2).to_pil().tobytes()
results['oldPagesIdentical'] = len(before)
(art/'visual_checks.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
print('6 PDF pages and 6 PNG edge checks passed, vector print parity, 5 old pages unchanged')
