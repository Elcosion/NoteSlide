"""Verify real Electron AI exports, MCP output, old CEE and package hashes."""
import json
from hashlib import sha256
from zipfile import ZipFile

import pypdfium2 as pf
from PIL import Image
from pypdf import PdfReader
from check_m6 import ROOT, compare, archive, font_names

out, art = ROOT/'output/m8', ROOT/'artifacts/v3.1'
results = {}


def verify(path, count, handout=False):
    reader = PdfReader(path)
    doc = pf.PdfDocument(path)
    assert len(doc) == len(reader.pages) == count
    rows = []
    for page, raw in zip(doc, reader.pages):
        size = page.get_size()
        expected = (595, 842) if handout else (960, 540)
        assert all(abs(x-y) < 0.1 for x, y in zip(size, expected))
        text = ''.join(raw.extract_text().split())
        assert ('演讲者备注' in text) == handout
        assert not any(t in text for t in ('\ufffd', '+图注', '重置裁切', '快速上手教程', '逐卡显现'))
        assert not list(page.get_objects(filter=[3])), 'unexpected bitmap in SVG-only demo'
        rows.append(dict(size=size, fonts=font_names(raw), chars=len(text),
                         paths=len(list(page.get_objects(filter=[2])))))
    doc.close()
    assert any('KaTeX' in f for row in rows for f in row['fonts'])
    text = ''.join(''.join(p.extract_text().split()) for p in reader.pages)
    for term in ('幅度校正与时间测量', '低幅区', '读图要点', '时间分辨率', '报告指标', '谢谢大家！'):
        assert term in text, term
    assert ('备用资料' in text) == (count == 6)
    assert ('先指出左图的低幅拖尾' in text) == handout
    return rows


for name, kind, n in [('ai_template.nstpl','template',3), ('ai_generated.noteslide','deck',6)]:
    archive(art/name, 4, n)
    with ZipFile(art/name) as z:
        assert json.loads(z.read('manifest.json'))['kind'] == kind

results['slides'] = verify(art/'ai_generated.pdf', 5)
results['handout'] = verify(art/'ai_handout.pdf', 3, True)
results['mcp'] = verify(out/'mcp/full.pdf', 6)
results['png'] = {}
for folder, pages, scale in [(art/'ai_generated_pngs', range(1,6), 2),
                             (out/'selected', [1,6], 3), (out/'mcp', [2], 2)]:
    for i in pages:
        file = folder/f'{i:02d}.png'
        with Image.open(file) as img:
            assert img.size == (960*scale, 540*scale)
            assert img.convert('L').getextrema()[0] < 100
            results['png'][file.relative_to(ROOT).as_posix()] = list(img.size)

cee = archive(ROOT/'artifacts/cee_demo.noteslide', 2, 9)[0]
results['cee'] = compare('cee', out/'cee.pdf', cee)
sums = art/'SHA256SUMS.txt'
if sums.exists():
    for line in sums.read_text().splitlines():
        value, path = line.split('  ')
        assert sha256((ROOT/path).read_bytes()).hexdigest() == value, path
(out/'pdf.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
print('Verified', {k:len(v) for k,v in results.items()})
