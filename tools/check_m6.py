"""M6 release checks. Baselines are per-page hashes, independent of old exports."""
from hashlib import sha256
from pathlib import Path
from statistics import mean
from zipfile import ZipFile
import json
import re

import pypdfium2 as pf
from PIL import Image, ImageChops, ImageStat
from pypdf import PdfReader
from check_m4 import archive, compact, bitmap, nodes, font_names, glyphs, parity, equations

ROOT = Path(__file__).resolve().parents[1]
OUT, ART = ROOT/'output/m6', ROOT/'artifacts/m6'
REF = ROOT/'tools/fixtures'
baseline = json.loads((REF/'reference.json').read_text('utf8'))
rgb = json.loads((REF/'decoded.json').read_text('utf8'))


def digest(data):
    return sha256(data).hexdigest()


def check_images(page, slide):
    expected = [rgb[n['imageAssetId']] for n in (nodes(slide) if 'elements' in slide else slide['cards']) if n.get('imageAssetId')]
    seen = []
    for args, op in page.get_contents().operations:
        if op == b'Do':
            for key in page.images.keys():
                if key == args[0] or isinstance(key, list) and key[0]==args[0]:
                    seen.append(bitmap(page.images[key].image))
    assert sorted(expected) == sorted(seen), (expected,seen)
    return len(seen)


def compare(label, path, doc=None):
    pdf = pf.PdfDocument(path)
    pages = PdfReader(path).pages
    assert len(pdf) == len(baseline[label]) == len(pages)
    result = []
    for i,(page,expected) in enumerate(zip(pdf,baseline[label])):
        chars = glyphs(page)
        got = dict(pixels=digest(page.render(scale=2).to_pil().convert('RGB').tobytes()),
                   glyphs=digest(json.dumps(sorted(chars)).encode()),count=len(chars))
        assert got == expected, (label,i+1,got,expected)
        assert list(pages[i].mediabox)==[0,0,960,540]
        font_names(pages[i])
        if doc:
            got['images']=check_images(pages[i],doc['slides'][i])
        result.append(got)
    if label=='m5':
        spec=next((ROOT/'docs/archive').glob('*M2a*技术*.md')).read_text('utf8')
        scope=spec.split('### 4.4')[1].split('零缺字硬标准')[0]
        text='\n'.join(x for x in scope.splitlines() if x.startswith('- **'))
        tokens=' '.join(re.findall(r'\x60([^\x60]+)\x60',text)).split()
        assert len(set(tokens))==88
        actual=''.join(x[0] for x in glyphs(pdf[11]))
        pos=0
        for item in tokens:
            pos=actual.index(item,pos)+len(item)
        print('All 88 scientific symbols found, original glyph boxes and pixels unchanged')
    pdf.close()
    print(label, len(result),'pages,',sum(r['count'] for r in result),'glyph boxes unchanged')
    return result


def main():
    cee,old=archive(ROOT/'artifacts/cee_demo.noteslide',2,9)
    doc,assets=archive(ART/'m6_showcase.noteslide',4,3)
    assert all(old[k]==v for k,v in assets.items())
    assert doc['typography']==dict(cjkFont='serif',latinFont='serif')
    assert [s.get('isBackup',False) for s in doc['slides']]==[False,False,True]
    assert list(equations(doc))==[(r'\chi^2',False)]
    assert 'bullet' in json.dumps(doc)
    for slide,n in zip(doc['slides'],[4,3,2]):
        cards=[c for c in slide['cards'].values() if c.get('syncGroupId')]
        assert len(cards)==n and len(set(c['syncGroupId'] for c in cards))==1
        assert all(c['contentTree']['autoLayout'] for c in cards)
        assert all(c['contentTree']['weights']==cards[0]['contentTree']['weights'] for c in cards)
    report=dict(cee=compare('cee',ART/'cee_v4_compat.pdf',cee),m5=compare('m5',OUT/'legacy.pdf'))
    full=ART/'m6_showcase.pdf'
    pdf=pf.PdfDocument(full)
    body=pf.PdfDocument(OUT/'main.pdf')
    assert len(pdf)==3 and len(body)==2
    used=set()
    report['demo']=[]
    for i,page in enumerate(PdfReader(full).pages):
        assert list(page.mediabox)==list(page.cropbox)==[0,0,960,540]
        assert not page.rotation and not page.get('/Annots')
        text=compact(page.extract_text())
        assert not any(bad in text for bad in ['□','�','此页展示','专注模式','切换主题','备用页','裁切','自动排版','撤销','格式刷','演讲者备注','上传图片','复制便签'])
        if i<2:
            assert f'{i+1}/2' in text
            delta=parity(body[i],pdf[i],False)
            assert delta['different_pixels']==delta['geometry_changes']==0
        else:
            assert '/2' not in text
        fonts=font_names(page)
        used.update(fonts)
        row=dict(fonts=fonts,images=check_images(page,doc['slides'][i]),page=i+1)
        report['demo'].append(row)
        print('Showcase',row)
    for face in ('Inter','NotoSansSC','NotoSerifSC','JetBrainsMono','NotoSerif-','KaTeX_Math'):
        assert any(f.startswith(face) for f in used),face
    controls=PdfReader(OUT/'fonts.pdf').pages[0]
    test=font_names(controls)
    assert len(test)==10
    report['font_proof']=test
    # Chromium may encode synthetic bold via embedded Type 3 vector glyphs.
    system=PdfReader(OUT/'system-fonts.pdf').pages[0]
    assert compact(system.extract_text()).count('楷体D123仿宋E456圆体')==4
    proof=[]
    for ref in system['/Resources']['/Font'].values():
        obj=ref.get_object()
        assert '/ToUnicode' in obj
        if obj['/Subtype']=='/Type3':
            desc=obj['/FontDescriptor']
            assert any(b' m' in path.get_object().get_data() for path in obj['/CharProcs'].values())
        else:
            desc=obj['/DescendantFonts'][0].get_object()['/FontDescriptor']
            assert '/FontFile2' in desc or '/FontFile3' in desc
        proof.append([str(desc['/FontName']).split('+')[-1],str(obj['/Subtype'])])
    report['system_fonts']=proof
    print('System stacks',proof)
    for family in ('NotoSansSC','NotoSerifSC','NotoSerif-','Inter','JetBrainsMono'):
        assert sum(f.startswith(family) for f in test)==2
    card=list(doc['slides'][1]['cards'].values())[2]
    r=card['rect']
    img=Image.open(ART/'m6_card_copy.png').convert('RGB')
    assert img.size==(640,654)
    x,y,w,h=[round(2*r[a]) for a in 'xywh']
    reference=pdf[1].render(scale=2).to_pil().convert('RGB').crop((x,y,x+w,y+h))
    interior=img.crop((36,36,36+w,36+h))
    diff=mean(ImageStat.Stat(ImageChops.difference(interior,reference)).mean)
    print('2x card vs PDF interior MAE',diff)
    assert diff<10
    report['card']=dict(size=img.size,mae=diff)
    for label in ['main.pdf','legacy.pdf']:
        report[label]=digest((OUT/label).read_bytes())
    pdf.close()
    body.close()
    (OUT/'pdf.json').write_text(json.dumps(report,indent=2),'utf8')


if __name__=='__main__':
    main()
