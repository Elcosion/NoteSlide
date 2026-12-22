"""Refresh the bundled v2 project from the nine original CEE slides (Python 3)."""
from pathlib import Path
import json
import re
import struct
import xml.etree.ElementTree as ET
import zipfile

root = Path(__file__).resolve().parents[1]
refs = root / 'docs/references'
src = root / 'src'
deck = zipfile.ZipFile(refs / 'CEE_彩线便签示例.pptx')
assets = {}


def rich(*texts):
    return dict(blocks=[dict(runs=[dict(type='text',text=t)] if t else []) for t in (texts or [''])])


def extract(page):
    xml = ET.fromstring(deck.read(f'ppt/slides/slide{page}.xml'))
    strings = [t.text for t in xml.findall('.//{*}t')]
    paths = ET.fromstring(deck.read(f'ppt/slides/_rels/slide{page}.xml.rels'))
    targets = {r.get('Id'): r.get('Target').lstrip('/') for r in paths}
    images = []
    for pic in xml.findall('.//{*}blip'):
        path = targets[pic.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed')]
        filename = Path(path).name
        data = deck.read(path)
        (src / 'assets' / filename).write_bytes(data)
        if filename.endswith('.png'):
            width, height = struct.unpack_from('>II', data, 16)
            mime = 'image/png'
        else:
            # Source JPEGs use a baseline or progressive SOF marker.
            marker = re.search(b'\\xff[\\xc0\\xc2]', data)
            height, width = struct.unpack_from('>HH', data, marker.start()+5)
            mime = 'image/jpeg'
        key = f'cee-{page}-{len(images)+1}'
        assets[key] = dict(id=key, filename=filename, mimeType=mime, width=width,
                           height=height, src='assets/'+filename)
        images.append(key)
    return strings, images


(title, meeting, authors, affiliation), _ = extract(1)
slides = [dict(id='cover', layout='cover-minimal', cards=[],
               header=dict(title=rich(title), showSubtitle=False),
               coverFields=dict(eyebrow=rich(meeting), title=rich(title),
                                authors=rich(authors), affiliation=rich(affiliation)))]
layouts = ['side-figure-notes','four-metrics','three-column-cards','side-figure-notes',
           'three-column-cards','two-figure-compare','wide-figure-two-notes','summary-split']
slots = [[1,0,2],[0,1,2,3],[0,5,1,2],[0,1,2,3],[0,1,2],[0,2],[3,0,2],[1,2]]
for i, (layout, colors) in enumerate(zip(layouts, slots), 2):
    text, images = extract(i)
    header = dict(title=rich(text.pop(0)), showSubtitle=i in (2,3,4,6))
    header['subtitle'] = rich(text.pop(0) if header['showSubtitle'] else '')
    cfg = dict(visibleCount=len(colors))
    if i==2:
        cfg.update(mirror=True,columnWeights=[500,366.5])
        text.insert(0,text.pop(6))
    if i==9:
        cfg.update(showThanks=True)
        header.update(thanks=rich(text.pop(0)))
    cards=[]
    for j,slot in enumerate(colors):
        c = dict(id=f'card-{i}-{j}',slot=slot)
        if images: c.update(imageAssetId=images.pop(0))
        if i in (4,6) or (i==2 and j): c.update(stepLabel=rich(text.pop(0)))
        if i!=8: c.update(title=rich(text.pop(0)))
        if i==3: c.update(metric=rich(text.pop(0)))
        if i==9:
            c.update(body=dict(**rich(*text[:3]),listType='bullet'))
            del text[:3]
        elif i==7: c.update(caption=rich(text.pop(0)))
        elif i in (3,4,6) or (i in (2,5,8) and j): c.update(body=rich(text.pop(0)))
        cards.append(c)
    if i in (4,6,7): cfg.update(columnWeights=[1]*len(cards))
    slide=dict(id=f'cee-{i}',layout=layout,header=header,layoutConfig=cfg,cards=cards)
    if i in (2,4,5,6,7):
        slide.update(footerNote=dict(id=f'note-{i}',slot=3,visible=i!=5,
                     metric=rich(text.pop(0) if text else ''),body=rich(text.pop(0) if text else '')))
    assert not text and not images
    slides.append(slide)
picker = (refs / 'CEE_便签选色器.html').read_text('utf8')
palette = ['#'+x for x in re.search(r"\['明亮','([^']+)'", picker)[1].split()]
master = ET.fromstring(deck.read('ppt/slideMasters/slideMaster2.xml'))
footer = master.find('.//{*}t').text
project = dict(schemaVersion=2, meta=dict(title=title, meetingAndDate=footer,
               updatedAt='2026-12-20T00:00:00.000Z'), theme=dict(presetId='bright', palette=palette),
               assets=assets, slides=slides)
(src / 'cee.json').write_text(json.dumps(project, ensure_ascii=False, indent=2)+'\n', 'utf8')
print([(k, v['width'], v['height']) for k, v in assets.items()])
