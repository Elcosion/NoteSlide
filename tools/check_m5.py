"""Compare M5 exports with M1b, M4 and desktop previews, including both export scopes."""
import json
from hashlib import sha256
from statistics import mean
from math import ceil
from PIL import Image, ImageChops, ImageStat
from pypdf import PdfReader
import pypdfium2 as pf
import check_m4 as base

ROOT = base.ROOT
WORK = base.WORK = ROOT/'output/m5'
OUT = WORK/'pdfcheck'
ART = ROOT/'artifacts/m5'


def inspect(path, doc, reference, main=False, demo=False):
    pdf = pf.PdfDocument(path)
    ref = pf.PdfDocument(reference) if reference else None
    slides = doc['slides']
    indexes = [i for i,s in enumerate(slides) if not main or not s.get('isBackup')]
    pages = PdfReader(path).pages
    assert len(pages) == len(pdf) == len(indexes)
    sheet = Image.new('RGB',(1446,272*ceil(len(pdf)/3)), '#ddd')
    rows = []
    body = 0
    for j,i in enumerate(indexes):
        s,page,pg = slides[i],pages[j],pdf[j]
        row = dict(page=j+1,physical=i+1,backup=s.get('isBackup',False))
        assert list(page.mediabox) == list(page.cropbox) == [0,0,960,540]
        assert not page.rotation and not page.get('/Annots')
        text = base.compact(page.extract_text())
        for bad in ('□','�','格式刷','查找与替换','全部替换','设为同步','演讲者备注','切换结论条',
                    '激光笔','临时红笔','恢复为正文页','设为备用页','裁切','选择颜色','导出PDF','删除便签','看片台'):
            assert bad not in text,(i,bad)
        assert not any(base.compact(p['notes']) in text for p in slides if p.get('notes'))
        row['fonts'] = fonts = base.font_names(page)
        assert 'NotoSansSCThin-Regular' in fonts
        row['rgb'] = base.check_bitmaps(page,doc,i)
        if ref:
            diff = row['parity'] = base.parity(ref[i],pg,False)
            assert diff['different_pixels'] == diff['geometry_changes'] == 0,(path,i,diff)
        if demo:
            if not row['backup']:
                body += 1
            if i and not s.get('hideFooter'):
                footer = base.compact(doc['footer']['text'])
                assert footer in text, (i,text)
                if row['backup']:
                    assert '/17' not in text
                else:
                    assert footer + f'{body}/17' in text, (i,body,text)
            if i == 11:
                assert {'NotoSansMath-Regular', 'NotoSans-Regular'} <= set(fonts)
            if i in (10,12,16):
                assert 'KaTeX_Math-Italic' in fonts
            im = pg.render(scale=2).to_pil().convert('RGB')
            pixels = [x for x in range(1920) if im.getpixel((x,1077)) == (0,122,255)]
            width = 0 if row['backup'] or i in (0,18) else 1920*body/17
            assert abs(len(pixels)-width)<=2 and (not pixels or pixels==list(range(len(pixels)))),(i,len(pixels),width)
            row.update(progress_pixels=len(pixels),expected=width)
        image = pg.render(scale=4/3).to_pil().convert('RGB')
        sample = WORK/f'preview-{i+1}.png' if demo else base.BASE/'regression'/f'cee_full-{i+1}.png'
        preview = Image.open(sample).convert('RGB')
        assert image.size == preview.size == (1280,720)
        mae = mean(ImageStat.Stat(ImageChops.difference(preview,image)).mean)
        assert mae<6,(i,mae)
        row['mae'] = round(mae,4)
        sheet.paste(image.resize((480,270)),(j%3*482,j//3*272))
        rows.append(row)
    sheet.save(OUT/(path.stem+'.png'))
    result = dict(rows=rows,sha256=sha256(path.read_bytes()).hexdigest())
    if demo:
        result['symbols'] = base.symbols(pdf[indexes.index(11)])
        if not main:
            result['png'] = base.check_pngs(pdf,ART,'m5',base.science_anchors(doc))
    if ref:
        ref.close()
    pdf.close()
    rgb = [x for r in rows for x in r['rgb']]
    print(path.name,len(rows),'RGB',len(rgb),'cropped',sum(x['cropped'] for x in rgb),
          'max MAE',max(r['mae'] for r in rows),'symbols',len(result.get('symbols',{})),
          'identical glyph boxes',sum(r.get('parity',{}).get('glyph_boxes',0) for r in rows))
    return result


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    cee,_ = base.archive(ROOT/'artifacts/m1b/cee_demo.noteslide',2,9)
    old,assets = base.archive(ROOT/'artifacts/m4/m4_showcase.noteslide',4,18)
    doc,now = base.archive(ART/'m5_showcase.noteslide',4,19)
    assert assets == now and doc['footer']['align'] == 'right'
    assert [i for i,s in enumerate(doc['slides']) if s.get('isBackup')]==[9,10]
    assert list(base.equations(doc)) == list(base.equations(old))
    assert '候选路径' not in json.dumps(doc,ensure_ascii=False)
    cards = list(doc['slides'][17]['cards'].values())[:3]
    assert cards[0]['syncGroupId'] and len(set(c['syncGroupId'] for c in cards))==1
    assert all(c['headerRow']['stepLabel']['blocks'][0]['runs'][0]['color']=='accent' for c in cards)
    m3 = pf.PdfDocument(ROOT/'artifacts/m3/m3_showcase.pdf')
    migrated = pf.PdfDocument(WORK/'m3_compat.pdf')
    assert len(m3)==len(migrated)==14
    legacy = [base.parity(a,b,False) for a,b in zip(m3,migrated)]
    assert not any(x['different_pixels'] or x['geometry_changes'] for x in legacy),legacy
    print('M3',len(legacy),'identical glyph boxes',sum(x['glyph_boxes'] for x in legacy))
    m3.close()
    migrated.close()
    v4 = pf.PdfDocument(ROOT/'artifacts/m4/m4_showcase.pdf')
    latest = pf.PdfDocument(WORK/'m4_compat.pdf')
    assert len(v4)==len(latest)==18
    matches = [base.parity(a,b,False) for a,b in zip(v4,latest)]
    assert not any(x['different_pixels'] or x['geometry_changes'] for x in matches),matches
    print('M4',len(matches),'identical glyph boxes',sum(x['glyph_boxes'] for x in matches))
    v4.close()
    latest.close()
    # Additional scope test created by tools/m5.cjs --ranges.
    scope = [i for i,s in enumerate(doc['slides']) if not s.get('isBackup') and i not in (0,18)]
    alt = PdfReader(WORK/'alternate.pdf').pages
    assert len(alt)==len(scope)==15
    for j,i in enumerate(scope):
        text = base.compact(alt[j].extract_text())
        s = doc['slides'][i]
        if s.get('hideFooter'):
            assert '/15' not in text
        else:
            assert text.endswith(f'{j+1}/15'), (i,text[-45:])
        base.check_bitmaps(alt[j],doc,i)
    print('First, last and interleaved backup slides skipped. Numbering and bitmaps OK',len(alt))
    full = ART/'m5_with_backup.pdf'
    reports = dict(m3=legacy,m4=matches,extra_scope=[i+1 for i in scope],
        cee=inspect(ART/'cee_v4_compat.pdf',cee,ROOT/'artifacts/m1b/m1b_cee_full.pdf'),
        full=inspect(full,doc,None,demo=True),
        main=inspect(ART/'m5_main_only.pdf',doc,full,main=True,demo=True))
    (OUT/'results.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2),'utf8')


if __name__=='__main__':
    main()
