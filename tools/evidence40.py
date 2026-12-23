"""Independently check the actual PDFs and packaged bytes after delivery.mjs."""
import hashlib
import json
from pathlib import Path

import pypdfium2 as pdfium

work = Path('output/v4.0')
art = Path('artifacts/v4.0')
load = lambda name: json.loads((work / (name + '.json')).read_text(encoding='utf-8'))
launch = load('portable')
delivery = load('delivery')
pe = load('pe')
results = {}
for f, n in [(art/'imported_from_pptx.pdf', 3), (art/'plotbox_aligned_showcase.pdf', 2), (Path(launch['pdf']), 5)]:
    with pdfium.PdfDocument(f) as doc:
        assert len(doc) == n
        pages = []
        for i, page in enumerate(doc):
            text = page.get_textpage().get_text_bounded()
            assert all(abs(a-b) < .5 for a,b in zip(page.get_size(), (960,540)))
            # Page four teaches the public-copy command by name in a sentence.
            if n == 5 and i == 3:
                assert '文件 → 公开分享脱敏导出。' in text
                text = text.replace('文件 → 公开分享脱敏导出。', '', 1)
            assert text.strip() and not any(k in text for k in ['公开分享脱敏','素材库搜索','导出 PDF ▾','添加图注','eTOF','CEE '])
            if n == 5 and i == 4:
                assert '谢谢大家！' in text
            pages.append(dict(pt=page.get_size(), text=True))
            page.render(scale=0.64).to_pil().save(work/(f.stem+str(i)+'.png'))
        results[f.name] = pages
(art/'pdf.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
sums = (art/'SHA256SUMS.txt').read_text().splitlines()
assert len(sums) == 3
for line in sums:
    digest, name = line.split('  ', 1)
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest() == digest
assert (work/'_site/app/index.html').read_bytes() == Path('dist/index.html').read_bytes()
data = {k:launch[k] for k in ('first','repeat','templateOpen','errors','external','stamp','sha256','templateHash')}
data.update({k:delivery[k] for k in ('installerRoundTrip','packageFiles','verifiedCacheFiles','uncompressedBytes','setupBytes','portableBytes')})
data['pe'] = {k:pe[k] for k in ('fields','sizes','ratio')}
data['wizard'] = load('wizard')
(art/'packaging.json').write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf-8')
print('Verified 10 PDF pages and three file hashes, public app identical')
