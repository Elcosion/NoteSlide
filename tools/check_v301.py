"""Validate the raw Electron prints, then assemble a single vector comparison."""
import json
from pathlib import Path
from pypdf import PdfReader, PdfWriter
import pypdfium2 as pf
from check_m6 import baseline, compare, archive, digest, font_names, glyphs

root = Path(__file__).resolve().parents[1]
out, art = root/'output/v301', root/'artifacts/v3.0.1'
cee = archive(root/'artifacts/cee_demo.noteslide', 2, 9)[0]
results = {'cee':compare('cee',out/'cee.pdf',cee)}


def verify(path, count):
    reader = PdfReader(path)
    doc = pf.PdfDocument(path)
    assert len(doc) == len(reader.pages) == count
    pages = []
    for i, page in enumerate(doc):
        assert page.get_size() == (960, 540)
        fonts = font_names(reader.pages[i])
        text = ''.join(c for c,_ in glyphs(page))
        assert not any(s in text for s in ('\ufffd','恢复此前保存','开源字体许可','重置裁切','导出全部页为PNG','导出讲义PDF'))
        pages.append(dict(pixels=digest(page.render(2).to_pil().convert('RGB').tobytes()),
                          glyphs=len(text),images=len(list(page.get_objects(filter=[3]))),
                          paths=len(list(page.get_objects(filter=[2]))),fonts=fonts))
    doc.close()
    return pages


tutorial = art/'tutorial_export.pdf'
results['tutorial'] = verify(tutorial, 5)
assert all(p['images']==0 for p in results['tutorial'])
assert all(p['paths']>40 for p in results['tutorial'][1:4])
assert any('KaTeX' in f for f in results['tutorial'][2]['fonts'])
assert '谢谢大家！' in ''.join(PdfReader(tutorial).pages[4].extract_text().split())
writer = PdfWriter()
expected = []
for name, pages in [('cee',range(9)),('local',[4,5,6]),('global',[5])]:
    source = out/(name+'.pdf')
    info = verify(source,9)
    different = [i+1 for i,x in enumerate(info) if x['pixels']!=baseline['cee'][i]['pixels']]
    assert different=={'cee':[], 'local':[5,6,7], 'global':list(range(2,10))}[name],different
    reader = PdfReader(source)
    for i in pages:
        writer.add_page(reader.pages[i])
        expected.append(info[i]['pixels'])
    results[name+'Changed']=different
showcase = art/'v301_polish_showcase.pdf'
writer.write(showcase)
results['showcase'] = verify(showcase,13)
assert [p['pixels'] for p in results['showcase']]==expected
if (out/'portable.json').exists():
    state=json.loads((out/'portable.json').read_text('utf-8'))
    portable=Path(state['pdf'])
    results['isolated']=verify(portable,5)
    archive(Path(state['project']),4,5)
    assert '单文件便携版' in ''.join(PdfReader(portable).pages[0].extract_text().split())
    assert [p['pixels'] for p in results['isolated'][1:]]==[p['pixels'] for p in results['tutorial'][1:]]
(out/'pdf.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
print('Verified', {k:len(v) for k,v in results.items()})
