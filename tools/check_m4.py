"""Reproduce M4 desktop PDF and archive checks. Run from the project root with Python 3.11+."""
from collections import Counter
from hashlib import sha256
from math import ceil, floor
from pathlib import Path
from statistics import mean
from zipfile import ZipFile
import json
import re

from PIL import Image, ImageChops, ImageStat
from pypdf import PdfReader
import pypdfium2 as pf


ROOT = Path(__file__).resolve().parents[1]
BASE, WORK = ROOT / 'output/m2a', ROOT / 'output/m4'
ART = ROOT / 'artifacts'
OUT = WORK / 'pdfcheck'


def compact(text):
    return re.sub(r'[\s\u200b]', '', text)


def archive(path, version, count):
    with ZipFile(path) as z:
        assert z.testzip() is None
        doc = json.loads(z.read('project.json'))
        meta = json.loads(z.read('manifest.json'))
        assert meta['formatVersion'] == 1
        assert doc['schemaVersion'] == meta['schemaVersion'] == version
        assert len(doc['slides']) == meta['slideCount'] == count
        paths = [asset['src'] for asset in doc['assets'].values()]
        assert sorted(z.namelist()) == sorted(['project.json', 'manifest.json', *paths])
        data = {k: z.read(a['src']) for k, a in doc['assets'].items()}
        return doc, data


def nodes(slide):
    def visit(n):
        if not n:
            return
        if n['type']=='split':
            for child in n['children']:
                yield from visit(child)
        elif n.get('block'):
            yield n['block']
    yield from slide['elements']
    for card in slide['cards'].values():
        yield card
        for k in ['step','title','bannerLeft','bannerRight']:
            if card.get(k):
                yield card[k]
        yield from visit(card.get('contentTree'))


def equations(value):
    if isinstance(value, list):
        for obj in value:
            yield from equations(obj)
    elif isinstance(value, dict):
        if value.get('type') == 'math':
            yield (value['latex'], value.get('displayMode', False))
        else:
            for obj in value.values():
                yield from equations(obj)


def verify_archive(demo, m2a):
    for prop in ('footer', 'theme'):
        assert demo[prop] == m2a[prop], prop
    ids = set()
    for slide in demo['slides']:
        for item in [slide, *nodes(slide)]:
            assert item['id'] not in ids, item['id']
            ids.add(item['id'])
    for idx, old in enumerate(m2a['slides']):
        new = demo['slides'][idx]
        assert old.get('notes') and old['notes'] == new['notes']
        assert bool(old.get('hideFooter')) == bool(new.get('hideFooter'))
        assert Counter(equations(old)) == Counter(equations(new))
        for before in old['cards']:
            if before.get('imageAssetId'):
                [after] = [n for n in nodes(new) if n.get('imageAssetId') == before['imageAssetId']]
                assert before.get('imageCrop') == after.get('imageCrop')
                assert before.get('imageTransform') == after.get('imageTransform')
    page = demo['slides'][12]
    assert len(page['cards']) == 4
    assert Counter(n['type'] for n in nodes(page))['image']==2
    assert any(n.get('imageCrop') for n in nodes(page))
    assert {display for _,display in equations(page)}=={True,False}
    assert demo['slides'][-1]['sourceTemplate']=='thank-you-minimal'
    assert demo['slides'][-1]['hideFooter']
    assert demo['assets'][demo['logo']['assetId']]['mimeType']=='image/svg+xml'


def font_names(page):
    names = set()
    for f in page['/Resources']['/Font'].values():
        obj = f.get_object()
        desc = obj['/DescendantFonts'][0].get_object()['/FontDescriptor']
        assert '/ToUnicode' in obj and ('/FontFile2' in desc or '/FontFile3' in desc)
        names.add(str(obj['/BaseFont']).split('+')[-1])
    return sorted(names)


def bitmap(draw):
    return [*draw.size, sha256(draw.convert('RGB').tobytes()).hexdigest()]


def check_bitmaps(page, doc, index):
    slide = doc['slides'][index]
    elements = nodes(slide) if 'elements' in slide else slide['cards']
    expected, observed = [], []
    for obj in elements:
        key = obj.get('imageAssetId')
        if not key or doc['assets'][key]['mimeType'] == 'image/svg+xml':
            continue
        # Reference RGB is the original Chromium decode from the M2a fixture.
        with Image.open(BASE / (key + '.png')) as image:
            crop = obj.get('imageCrop')
            if crop:
                w, h = image.size
                px = lambda side, n: floor(crop[side]*n + .5)
                image = image.crop((px('left', w), px('top', h),
                                    w - px('right', w), h - px('bottom', h)))
            expected.append(dict(id=key, cropped=bool(crop), rgb=bitmap(image)))
    # Compare every draw including reused XObjects and images wrapped by Form XObjects.
    keys = page.images.keys()
    for args, op in page.get_contents().operations:
        if op != b'Do':
            continue
        matches = [k for k in keys if k == args[0] or isinstance(k, list) and k[0] == args[0]]
        for key in matches:
            observed.append(bitmap(page.images[key].image))
    assert sorted(item['rgb'] for item in expected) == sorted(observed), (index+1, expected, observed)
    return expected


def glyphs(page):
    tp = page.get_textpage()
    chars = []
    for j in range(tp.count_chars()):
        ch = tp.get_text_range(j, 1)
        if compact(ch):
            chars.append((ch, tuple(tp.get_charbox(j))))
    tp.close()
    return chars


def symbols(page):
    spec = next((ROOT/'docs').glob('*M2a*技术*.md')).read_text('utf8')
    scope = spec.split('### 4.4')[1].split('零缺字硬标准')[0]
    lines = '\n'.join(line for line in scope.splitlines() if line.startswith('- **'))
    items = ' '.join(re.findall(r'\x60([^\x60]+)\x60', lines)).split()
    assert len(items) == len(set(items)) == 88
    chars = glyphs(page)
    full = ''.join(c for c, _ in chars)
    raster = page.render(scale=4).to_pil().convert('L')
    preview = Image.open(WORK/'preview-12.png').convert('L')
    pos, boxes = 0, {}
    for item in items:
        start = full.index(item, pos)
        pos = start + len(item)
        boxes[item] = []
        for ch, box in chars[start:pos]:
            x, y, right, top = box
            assert right > x and top > y and y > 45 and x > 40 and right < 920
            for surface, scale, pad in [(raster, 4, 0), (preview, 4/3, 2)]:
                region = surface.crop((floor(x*scale)-pad, floor((540-top)*scale)-pad,
                                       ceil(right*scale)+pad, ceil((540-y)*scale)+pad))
                assert region.getextrema()[0] < 175, (ch, box, scale)
            boxes[item].append([round(n, 3) for n in box])
    return boxes

def parity(old, new, changed_count):
    """Strict comparison, excluding only the incremented total's final digit."""
    zero = old.render(scale=2).to_pil().convert('RGB')
    one = new.render(scale=2).to_pil().convert('RGB')
    before, after = glyphs(old), glyphs(new)
    if changed_count:
        for chars, last in [(before, '2'), (after, '3')]:
            selected = [pair for pair in chars if pair[1][0] > 914.5 and pair[1][1] < 30]
            assert len(selected) == 1 and selected[0][0] == last, selected
            chars.remove(selected[0])
        for image in (zero, one):
            image.paste('white', (1829, 1020, 1842, 1044))
    diff = ImageChops.difference(zero, one)
    return {
        'changed_digit': bool(changed_count),
        'bbox_changed_px': diff.getbbox(),
        'different_pixels': diff.width*diff.height - diff.convert('L', matrix=(1, 1, 1, 0)).histogram()[0],
        'glyph_boxes': len(after),
        'geometry_changes': sum((Counter(before) - Counter(after)).values()) +
                            sum((Counter(after) - Counter(before)).values())
    }


def review(name, reference, doc, demo=False):
    path = ART / 'm4' / (name+'.pdf')
    pages = PdfReader(path).pages
    pdf = pf.PdfDocument(path)
    old = pf.PdfDocument(reference)
    count = len(doc['slides'])
    assert len(pages) == len(pdf) == count == len(old) + 6*int(demo)
    sheet = Image.new('RGB', (1446, 272*ceil(count/3)), '#ddd')
    logs = []
    for i, page in enumerate(pages):
        row = {'page': i+1}
        assert list(page.mediabox) == list(page.cropbox) == [0, 0, 960, 540]
        assert not page.get('/Annots') and not page.rotation
        text = compact(page.extract_text())
        assert not set(text) & set('□�')
        assert all(compact(s['notes']) not in text for s in doc['slides'] if s.get('notes'))
        for label in ['移至新窗口','切换结论条','全稿 Logo','跟随便签彩线色','重置裁切', '完成裁切', '演讲者备注', '删除便签', '空图槽',
                      '替换图片', '自动整理', '贴合内容', '点击上传', '添加内容','设为同步','选择颜色','完成标注','填充','紧凑','切换底色','导出本页高清','已对齐','激光笔']:
            assert label not in text, (i, label)
        if demo and 0 < i < 13:
            footer = compact(doc['footer']['text']) + f'{i+1}/{count}'
            assert footer in text, (footer, text)
            if i == 12:
                for label in ['从击中点到候选径迹','动量分辨率设计目标','用残差检查拟合','生成径迹种子','偏大的候选径迹']:
                    assert label in text
                assert text.count('χ')==2 and '∑' in text
        if demo and i==count-1:
            assert '谢谢大家！' in text and '欢迎各位老师和同学批评指正' in text and '18/18' not in text
        row['fonts'] = fonts = font_names(page)
        assert 'NotoSansSCThin-Regular' in fonts
        if demo and i==16:
            assert all(k in text for k in ['MWDC3','指标','300','θ']), text
            assert 'KaTeX_Math-Italic' in fonts
        if demo and i in (10, 12):
            assert {'KaTeX_Main-Regular', 'KaTeX_Math-Italic'} <= set(fonts)
        if demo and i == 11:
            assert {'NotoSansMath-Regular', 'NotoSans-Regular'} <= set(fonts)
        row['bitmaps'] = check_bitmaps(page, doc, i)
        pg = pdf[i]
        if not demo:
            row['parity'] = parity(old[i], pg, demo and i)
        image = pg.render(scale=4/3).to_pil().convert('RGB')
        if demo:
            # Original outline-only SVG has navy strokes and no raster. Check
            # the upper right of every page for that path colour.
            r = doc['logo']['rect']
            region = image.crop(tuple(round(q*4/3) for q in (r['x'],r['y'],r['x']+r['w'],r['y']+r['h'])))
            row['logo_pixels'] = sum(1 for color in region.get_flattened_data() if color==(32,51,75))
            assert (row['logo_pixels']==0 if doc['slides'][i].get('hideLogo') else row['logo_pixels']>75), row
            if i==12:
                for rgb in [(0,93,207),(162,60,21)]:
                    assert rgb in image.get_flattened_data(), rgb
            preview = Image.open(WORK/f'preview-{i+1}.png').convert('RGB')
        else:
            preview = Image.open(BASE/f'regression/cee_full-{i+1}.png').convert('RGB')
        assert image.size == preview.size == (1280, 720)
        mae = round(mean(ImageStat.Stat(ImageChops.difference(preview, image)).mean), 4)
        row['preview_mae_255'] = mae
        sheet.paste(image.resize((480, 270)), (i%3*482, i//3*272))
        if demo and i == 12:
            image.save(OUT/'demo.png')
        print(name, i+1, 'MAE', mae, 'RGB', len(row['bitmaps']), row.get('parity', {}))
        logs.append(row)
    sheet.save(OUT/(name+'.png'))
    report = dict(pages=logs, sha256=sha256(path.read_bytes()).hexdigest())
    if demo:
        report['symbols'] = symbols(pdf[11])
    pdf.close()
    old.close()
    return report


def science_anchors(doc):
    chapter, grid, left, full = doc['slides'][13:17]
    assert chapter['sourceTemplate'] == 'section-divider' and chapter['hideFooter']
    assert [list(map(n['rect'].get,'xywh')) for n in chapter['elements']] == [
        [80,152,240,72],[80,252,800,76],[80,336,760,72]]
    group = [c['syncGroupId'] for c in grid['cards'].values()]
    assert len(group)==4 and group[0] and len(set(group))==1
    a,b = grid['bento']['children']
    assert a['weights']==b['weights'] and a['weights'][0]!=a['weights'][1]
    assert left['headerConfig']['placement']=='left' and list(left['cards'].values())[1]['rect']['y']==24
    assert len(full['hiddenHeader'])==2 and full['stashedFooterCard']
    assert all(c['rect']['y']==24 and c['rect']['h']==468 for c in full['cards'].values())
    assert [len(t['rows']) for t in nodes(full) if t['type']=='table']==[3,5]
    assert list(equations(full))==[(r'\theta',False)]
    item=next(x for x in nodes(full) if x.get('annotations'))
    rect,arrow,label=item['annotations']
    assert [x['type'] for x in (rect,arrow,label)]==['rect','arrow','label']
    asset=doc['assets'][item['imageAssetId']]
    w,h=asset['width'],asset['height']
    l,r,t,b=[floor(item['imageCrop'][name]*dim+.5) for name,dim in zip(['left','right','top','bottom'],[w,w,h,h])]
    card=next(iter(full['cards'].values()))['rect']
    s=item['rect']
    k=min(s['w']/(w-l-r),s['h']/(h-t-b))
    def point(u,v):
        return (card['x']+s['x']+(s['w']-(w-l-r)*k)/2+(u*w-l)*k,
                card['y']+s['y']+(s['h']-(h-t-b)*k)/2+(v*h-t)*k)
    anchor=[point(rect['x']+rect['w']/2,rect['y']),point(rect['x'],rect['y']+rect['h']/2),
            point(arrow['x1'],arrow['y1']),point(arrow['x2'],arrow['y2'])]
    return anchor


def verify_science(doc):
    anchor=science_anchors(doc)
    pdf=pf.PdfDocument(ART/'m4/m4_showcase.pdf')
    result=check_pngs(pdf, ART/'m4', 'm4', anchor)
    for i,pg in enumerate(pdf):
        im=pg.render(scale=2).to_pil().convert('RGB')
        actual=sum(im.getpixel((u,1077))==(0,122,255) for u in range(1920))
        target=0 if i in (0,17) else 1920*i/16
        assert abs(actual-target)<=2,(i,actual,target)
    pdf.close()
    before=pf.PdfDocument(ART/'m3/m3_showcase.pdf')
    after=pf.PdfDocument(WORK/'m3_compat.pdf')
    assert len(before)==len(after)==14
    result['m3']=[parity(a,b,False) for a,b in zip(before,after)]
    assert not any(p['geometry_changes'] or p['different_pixels'] for p in result['m3']),result['m3']
    before.close()
    after.close()
    return result


def check_pngs(pdf, folder, prefix, anchor):
    result={}
    for scale in (2,3):
        png=Image.open(folder/f'{prefix}_slide_{scale}x.png').convert('RGB')
        vector=pdf[16].render(scale=scale).to_pil().convert('RGB')
        assert png.size==vector.size==(960*scale,540*scale)
        mae=mean(ImageStat.Stat(ImageChops.difference(png, vector)).mean)
        assert mae<4,mae
        errors=[]
        for im in (vector,png):
            for x,y in anchor:
                distances=[((u+.5-x*scale)**2+(v+.5-y*scale)**2)**.5
                           for u in range(round(x*scale)-5,round(x*scale)+6)
                           for v in range(round(y*scale)-5,round(y*scale)+6)
                           if im.getpixel((u,v))==(0,93,207)]
                assert distances and min(distances)<4,(x,y,distances)
                errors.append(min(distances))
        result[scale]=dict(size=png.size,mae=mae,nearestBluePx=errors)
    return result


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cee, raw = archive(ART/'m1b/cee_demo.noteslide', 2, 9)
    m2a, earlier = archive(ART/'m2a/m2a_edited.noteslide', 2, 12)
    demo, current = archive(ART/'m4/m4_showcase.noteslide', 4, 18)
    assert {k: current[k] for k in earlier} == earlier and len(current)==len(earlier)+1 and all(earlier[k] == data for k, data in raw.items())
    verify_archive(demo, m2a)
    (OUT/'science.json').write_text(json.dumps(verify_science(demo),indent=2), 'utf8')
    reports = {
        'cee': review('cee_v4_compat', ART/'m1b/m1b_cee_full.pdf', cee),
        'demo': review('m4_showcase', ART/'m2a/m2a_edited.pdf', demo, True),
    }
    (OUT/'results.json').write_text(json.dumps(reports, ensure_ascii=False, indent=2), 'utf8')
    for name, report in reports.items():
        rgb = [b for row in report['pages'] for b in row['bitmaps']]
        print(name, 'RGB', len(rgb), 'cropped', sum(b['cropped'] for b in rgb),
              'symbols', len(report.get('symbols', {})))
        assert len(rgb) >= (18 if name == 'demo' else 12)
        for row in report['pages']:
            assert row['preview_mae_255'] < 6, row
            if 'parity' in row:
                assert row['parity']['geometry_changes'] == row['parity']['different_pixels'] == 0, row


if __name__ == '__main__':
    main()
