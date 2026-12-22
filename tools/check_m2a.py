
"""Verify the 12-page desktop file against source archives, decoded pixels and glyphs."""
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
from statistics import mean
from math import floor, ceil
from hashlib import sha256
import re, json

from pypdf import PdfReader
import pypdfium2 as pf
from PIL import Image, ImageChops, ImageStat

root=Path(__file__).resolve().parents[1]
work=root/'output/m2a'
art=root/'artifacts/m2a'
def read(name):
    return json.loads((work/name).read_text('utf-8-sig'))

def compact(s):
    return re.sub(r'[\s\u200b]','',s)

for old in read('original.json'):
    assert sha256(Path(old['Path']).read_bytes()).hexdigest().upper()==old['Hash']
with ZipFile(art/'m2a_edited.noteslide') as z, ZipFile(art/'m2a_source_extra.noteslide') as extra:
    assert not extra.testzip() and not z.testzip()
    doc=json.loads(z.read('project.json'))
    assert doc['schemaVersion']==2 and len(doc['slides'])==12
    assert len(doc['assets'])==13
    assert all(z.read(a['src'])==(root/'src/assets'/('wave.svg' if a['mimeType']=='image/svg+xml' else a['filename'])).read_bytes()
               for a in doc['assets'].values())
    for old,new in zip(json.loads(extra.read('project.json'))['slides'],doc['slides'][9:],strict=True):
        assert old['notes']==new['notes'] and old['id']!=new['id']
        for a,b in zip(old['cards'],new['cards'],strict=True):
            assert a['id']!=b['id'] and a.get('imageCrop')==b.get('imageCrop')
            for field in ['title','body','metric']: assert a.get(field)==b.get(field)
path=art/'m2a_edited.pdf'
pdf=pf.PdfDocument(path)
pages=PdfReader(path).pages
fields=read('fields.json')
assert len(pages)==len(pdf)==len(fields)==12
sheet=Image.new('RGB',(1446,1088),'#ddd')
logs=[]
for i,(page,ref) in enumerate(zip(pages,fields,strict=True)):
    assert list(page.mediabox)==list(page.cropbox)==[0,0,960,540]
    assert not page.get('/Annots') and not page.rotation
    text=compact(page.extract_text())
    assert not set(text)&set('□�')
    assert all(s['notes'] and compact(s['notes']) not in text for s in doc['slides'])
    expected=compact(''.join(ref['fields']))
    assert text.startswith(compact(ref['fields'][0]))
    if i: assert text.endswith(compact(doc['footer']['text'])+str(i+1)+'/12')
    else: assert compact(doc['footer']['text']) not in text
    if i==8: assert Counter(text)==Counter(expected+'·'*6)
    elif i==10: assert Counter(text)==Counter(expected+'mV50001234μsTestpulse')
    else: assert text==expected,(text,expected)
    fonts=set()
    for f in page['/Resources']['/Font'].values():
        font=f.get_object()
        desc=font['/DescendantFonts'][0].get_object()['/FontDescriptor']
        assert '/ToUnicode' in font and ('/FontFile2' in desc or '/FontFile3' in desc)
        fonts.add(str(font['/BaseFont']).split('+')[-1])
    assert {'NotoSansSCThin-Regular','NotoSansSCThin-Bold'}<=fonts
    if i==10: assert {'KaTeX_Main-Regular','KaTeX_Math-Italic'}<=fonts
    if i==11: assert {'NotoSansMath-Regular','NotoSans-Regular'}<=fonts
    used=[args[0] for args,op in page.get_contents().operations if op==b'Do']
    images=[a for a in ref['assets'] if doc['assets'][a['id']]['mimeType']!='image/svg+xml']
    assert len(used)==len(page.images)==len(images)
    sizes=[]
    for obj,a in zip(used,images,strict=True):
        original=Image.open(work/(a['id']+'.png')).convert('RGB')
        card=next(c for c in doc['slides'][i]['cards'] if c.get('imageAssetId')==a['id'])
        crop=card.get('imageCrop')
        if crop:
            w,h=original.size
            px=lambda side,n:floor(crop[side]*n+.5)
            original=original.crop((px('left',w),px('top',h),w-px('right',w),h-px('bottom',h)))
        matches=[key for key in page.images.keys() if key==obj or isinstance(key,list) and key[0]==obj]
        assert len(matches)==1
        actual=page.images[matches[0]].image.convert('RGB')
        assert original.size==actual.size and original.tobytes()==actual.tobytes(),(i+1,a,actual.size,original.size)
        sizes.append(actual.size)
    preview=Image.open(work/f'preview-{i+1}.png').convert('RGB')
    actual=pdf[i].render(scale=4/3).to_pil().convert('RGB')
    assert actual.size==preview.size==(1280,720)
    error=round(mean(ImageStat.Stat(ImageChops.difference(preview,actual)).mean),3)
    assert error<6,(i,error)
    sheet.paste(actual.resize((480,270)),((i%3)*482,(i//3)*272))
    logs.append(dict(page=i+1,fonts=sorted(fonts),rgb=sizes,mae=error))
    print(i+1,error,sizes)
assert sum(len(row['rgb']) for row in logs)==16
sheet.save(work/'contact.png')
# Independently parse the agreed symbol list, including the two superscript pairs.
spec=next((root/'docs').glob('*M2a*技术*.md')).read_text('utf8')
scope=spec.split('### 4.4')[1].split('零缺字硬标准')[0]
symbols=' '.join(re.findall(r'\x60([^\x60]+)\x60','\n'.join(l for l in scope.splitlines() if l.startswith('- **')))).split()
assert len(symbols)==len(set(symbols))==88
assert read('results.json')['preview']==symbols
page=pdf[11]
tp=page.get_textpage()
chars=[(j,tp.get_text_range(j,1)) for j in range(tp.count_chars()) if compact(tp.get_text_range(j,1))]
full=''.join(c for j,c in chars)
raster=page.render(scale=4).to_pil().convert('L')
pos=0
glyphs=[]
for item in symbols:
    start=full.index(item,pos)
    pos=start+len(item)
    boxes=[]
    for j,ch in chars[start:pos]:
        x,y,r,t=tp.get_charbox(j)
        assert r>x and t>y and y>45 and x>40 and r<920
        area=raster.crop((floor(4*x),floor(4*(540-t)),ceil(4*r),ceil(4*(540-y))))
        assert area.getextrema()[0]<175,(ch,area.getextrema())
        boxes.append([round(v,2) for v in [x,y,r,t]])
    glyphs.append(dict(symbol=item,boxes=boxes))
print('desktop glyph checks',len(glyphs),'of 88')
(work/'pdf.json').write_text(json.dumps(dict(pages=logs,symbols=glyphs),ensure_ascii=False,indent=2),'utf8')
