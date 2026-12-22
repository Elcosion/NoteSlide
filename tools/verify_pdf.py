"""Verify desktop prints against the saved packages, PPTX and CSS-size preview."""
from pathlib import Path
from collections import Counter
from statistics import mean
from zipfile import ZipFile
import json, re
from PIL import Image, ImageStat, ImageChops
import pypdfium2 as pdfium
from pypdf import PdfReader

root = Path(__file__).resolve().parents[1]
art = root/'artifacts/m1b'
out = root/'output/m2a/regression'
art = out
sample = json.loads((root/'src/cee.json').read_text('utf8'))
compact = lambda s: re.sub(r'[\s\u200b]+', '', s)


def verify(name, package, count):
    with ZipFile(art/package) as z, ZipFile(root/'docs/references/CEE_彩线便签示例.pptx') as deck:
        assert z.testzip() is None
        manifest = json.loads(z.read('manifest.json'))
        doc = json.loads(z.read('project.json'))
        assert manifest['formatVersion'] == 1 and doc['schemaVersion'] == manifest['schemaVersion'] == 2
        assert len(doc['slides']) == count == manifest['slideCount']
        assert set(z.namelist()) == {'manifest.json','project.json',*(a['src'] for a in doc['assets'].values())}
        for key, a in sample['assets'].items():
            assert z.read(doc['assets'][key]['src']) == (root/'src'/a['src']).read_bytes() == deck.read('ppt/media/'+a['filename'])
        if count == 12:
            [svg] = set(doc['assets']) - set(sample['assets'])
            assert z.read(doc['assets'][svg]['src']) == (root/'src/assets/wave.svg').read_bytes()
    path = art/('m1b_'+name+'.pdf')
    pages = PdfReader(path).pages
    fields = json.loads((out/(name+'.json')).read_text('utf8'))
    pdf = pdfium.PdfDocument(path)
    assert len(fields) == len(pdf) == len(pages) == count
    metrics = []
    sheet = Image.new("RGB",(1446,272*((count+2)//3)),"#d0d0d0")
    for i, (p, reference) in enumerate(zip(pages, fields, strict=True)):
        assert list(p.mediabox) == list(p.cropbox) == [0, 0, 960, 540]
        assert not p.get('/Annots') and not p.rotation
        text = compact(p.extract_text())
        assert not any(c in text for c in '□�')
        strings = reference['fields']
        expected = compact(''.join(strings))
        assert text.startswith(compact(strings[0]))
        if i:
            assert text.endswith(str(i+1))
        if i == 11:
            assert Counter(text) == Counter(expected+'mV50001234μsTestpulse')
            assert 'χ' in text and '∑' in text and 'μ' in text
        else:
            assert text == expected if i!=8 else text.replace('·','') == expected.replace('·','') and text.count('·')==expected.count('·')+6, (i,text,expected)
        fonts = set()
        for obj in p['/Resources']['/Font'].values():
            font = obj.get_object()
            assert '/ToUnicode' in font
            desc = font['/DescendantFonts'][0].get_object()['/FontDescriptor']
            assert '/FontFile2' in desc or '/FontFile3' in desc
            fonts.add(str(font['/BaseFont']).split('+')[-1])
        assert {'NotoSansSCThin-Bold','NotoSansSCThin-Regular'} <= fonts
        if i == 11:
            assert {'KaTeX_Math-Italic','KaTeX_Main-Regular','KaTeX_Size2-Regular'} <= fonts
        else:
            assert all(f.startswith('NotoSans') for f in fonts)
        images = []
        ids = [key for key in reference['ids'] if key in sample['assets']]
        # XObjects are reused across pages. Compare in content-stream paint order.
        uses = [args[0] for args,op in p.get_contents().operations if op==b'Do']
        assert len(uses)==len(p.images)
        for key, ref in zip(ids,uses,strict=True):
            pic = p.images[ref]
            src = Image.open(out/(key+'.png')).convert('RGB')
            actual = pic.image.convert('RGB')
            assert src.size == actual.size and src.tobytes() == actual.tobytes(), (name,i,key,src.size,actual.size)
            images.append([key,*actual.size])
        preview = Image.open(out/f'{name}-{i+1}.png').convert('RGB')
        rendered = pdf[i].render(scale=4/3).to_pil().convert('RGB')
        sheet.paste(rendered.resize((480,270)),(i%3*482,i//3*272))
        assert rendered.size == preview.size == (1280,720)
        error = round(mean(ImageStat.Stat(ImageChops.difference(preview,rendered)).mean),3)
        print(name,i+1,len(text),error,len(images))
        assert error < 6
        metrics.append(dict(page=i+1, title=strings[0], fonts=sorted(fonts), characters=len(text),exact_rgb=images, preview_mae_255=error))
    assert sum(len(row['exact_rgb']) for row in metrics) == (12 if count==9 else 22)
    sheet.save(out/(name+'-contact.png'))
    pdf.close()
    return metrics


result = {'cee_full':verify('cee_full','cee_demo.noteslide',9),'e2e_edited':verify('e2e_edited','m1b_edited.noteslide',12)}
for browser in ['chrome','msedge']:
    pages = PdfReader(out/(browser+'.pdf')).pages
    fields = json.loads((out/'cee_full.json').read_text('utf8'))
    assert len(pages) == 9
    for i,(page,ref) in enumerate(zip(pages,fields,strict=True)):
        assert list(page.mediabox)==list(page.cropbox)==[0,0,960,540]
        text = compact(page.extract_text())
        if i == 8:
            assert text.count('•')==6
            text=text.replace('•','')
        assert text==compact(''.join(ref['fields']))
        assert len(page.images)==len(ref['ids'])
    print(browser,'9 pages, text, media boxes and image counts OK')
(out/'pdf.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),'utf8')
