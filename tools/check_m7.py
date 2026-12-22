"""Independent checks on the files emitted by Electron (no app internals)."""
from collections import Counter
from io import BytesIO
import json
import re
import unicodedata
from PIL import Image
from pypdf import PdfReader
import pypdfium2 as pdfium
from check_m6 import ROOT, archive, bitmap, compact, compare, equations, font_names, nodes

ART, OUT = ROOT / 'artifacts/m7', ROOT / 'output/m7'
cee, _ = archive(ROOT / 'artifacts/cee_demo.noteslide', 2, 9)
report = {'cee': compare('cee', ART/'cee_v4_compat.pdf', cee),
          'm5': compare('m5', OUT/'legacy.pdf')}
doc, assets = archive(ART/'m7_v3_showcase.noteslide', 4, 3)
slides = doc['slides']
assert any(display and r'\chi' in tex for tex, display in equations(doc))
assert any(n.get('type') == 'table' for n in nodes(slides[0]))
assert len({c['syncGroupId'] for c in slides[1]['cards'].values()}) == 1
assert len(slides[1]['cards']) == 4
assert doc['logo']['enabled']
notes = [compact(s['notes']) for s in slides]
assert all(notes)
expected = [[bitmap(Image.open(BytesIO(assets[n['imageAssetId']])))
             for n in nodes(s) if n.get('imageAssetId')] for s in slides]
texts = []
for kind, groups, target in [('showcase', [[0], [1], [2]], (960, 540)),
                              ('handout', [[0, 1], [2]], (595.28, 841.89))]:
    file = ART / f'm7_v3_{kind}.pdf'
    pdf = pdfium.PdfDocument(file)
    pages = PdfReader(file).pages
    assert len(pdf) == len(pages) == len(groups)
    report[kind] = []
    for i, (page, group) in enumerate(zip(pages, groups)):
        size = pdf[i].get_size()
        assert all(abs(a-b) < .4 for a,b in zip(size, target))
        fonts = font_names(page)
        assert any('NotoSansSC' in f for f in fonts)
        if not i:
            assert any('KaTeX_Math' in f for f in fonts)
        text = compact(page.extract_text())
        for token in ['\ufffd', '\x00', '切换版式', '替换图片', '调整列宽', '总览', '粘贴便签', '导出PDF', '自动字号']:
            assert token not in text, token
        for j, note in enumerate(notes):
            assert (note in text) == (kind == 'handout' and j in group)
        if kind == 'showcase':
            assert '演讲者备注' not in text
            texts.append(text)
        else:
            # Chromium may emit text in a different order at print zoom.
            want = ''.join(texts[j]+notes[j]+f'第{j+1}页·演讲者备注' for j in group)
            assert Counter(want) == Counter(text), (Counter(want)-Counter(text), Counter(text)-Counter(want))
        observed = [bitmap(img.image) for img in page.images]
        assert sorted(observed) == sorted(x for j in group for x in expected[j])
        im = pdf[i].render(scale=2).to_pil()
        im.save(OUT / f'{kind}-{i+1}.png')
        if kind == 'handout' and not i:
            im.save(ART / 'handout_preview.png')
            first = pdf[i].get_textpage().get_charbox(0)
            assert 29 < first[0] < 32
        report[kind].append(dict(page=i+1, pt=size, fonts=fonts, characters=len(text), rgb=observed))
        print(kind, i+1, size, len(text), 'non-space characters,', len(observed), 'original raster images')
    pdf.close()
report['continuations'] = {}
for channel in ('desktop', 'chrome', 'msedge'):
    pages = PdfReader(OUT / f'long-{channel}.pdf').pages
    assert len(pages) == 4
    text = unicodedata.normalize('NFKC', compact(''.join(p.extract_text() for p in pages)))
    assert list(map(int, re.findall(r'段落([0-9]+)', text))) == list(range(1, 126))
    exact = text.count('验证中文长备注连续分页。')
    print(channel, 'verbatim repeats:', exact)
    if channel == 'desktop':
        assert exact == 125
    else:
        # Local Windows typefaces alias these radical outlines in Chromium PDF ToUnicode.
        text = text.translate(str.maketrans('⻓⻚', '长页'))
    assert text.count('验证中文长备注连续分页。') == 125
    assert '(无备注)' in text and '备用B1' in text
    report['continuations'][channel] = len(pages)
print('Long notes, 125 of 125 in order, empty notes and B1:', report['continuations'])
(OUT/'pdf.json').write_text(json.dumps(report, indent=2), encoding='utf8')

