"""Run with the project Python environment and isolated desktop CLI."""
import ctypes as ct
import shutil
import sys, json, subprocess, os, math, hashlib
from pathlib import Path
from PIL import Image, ImageDraw
from reportlab.pdfgen.canvas import Canvas
import pypdfium2 as pdfium
from pypdf import PdfReader

out=Path('output/v5.0/print').resolve()
out.mkdir(parents=True,exist_ok=True)
art=Path('artifacts/v5.0')
app=Path('release/NoteSlide-win32-x64-5.0.0/NoteSlide.exe').resolve()

def fixture():
    pdf=Canvas(str(out/'vector.pdf'),pagesize=(360,180),invariant=1)
    pdf.setStrokeColorRGB(.1,.24,.65)
    pdf.setLineWidth(.4)
    pdf.rect(5,5,350,170)
    pdf.drawString(20,150,'PDF input   /   360 x 180 pt')
    for i in range(1,101):
        pdf.line(20+i*3,20,20+i*3,80+40*math.sin(i/10))
    pdf.save()
    photo=Image.new('RGB',(4000,2000),'#f6f8fa')
    draw=ImageDraw.Draw(photo)
    for i in range(80):
        y=500+i*13
        draw.line((550,y,2150+750*math.sin(i/9),y),fill='#0061b6',width=6)
    photo.save(out/'raster.png')
    crop=dict(left=.1,right=.1,top=.1,bottom=.1)
    svg='''<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320" viewBox="0 0 640 320">
    <style>text {font: 16px Arial;fill:#163857}</style>
    <defs><linearGradient id="probe"><stop stop-color="#2184c8"/><stop offset="1" stop-color="#02af88"/></linearGradient></defs>
    <path d="M80 62V258H560" stroke="#333" fill="none"/>
    <path d="M82 248 C140 245 300 248 330 160 S468 76 558 64" fill="none" stroke="url(#probe)" stroke-width="4"/>
    <text x="102" y="92">SVG-VECTOR</text></svg>'''
    slides=[dict(layout='single-figure-conclusion',title='Vector text   /   '+title,cards=[card]) for title,card in [
        ('SVG',dict(svg=svg,imageCrop=crop)),
        ('PNG',dict(image='raster.png',imageCrop=crop,annotations=[dict(type='rect',x=.46,y=.20,w=.28,h=.53,color='#df6333')])),
        ('PDF',dict(image='vector.pdf',pdfPage=1))]]
    (out/'sample.json').write_text(json.dumps(dict(theme=dict(surfacePreset='pure-white'),slides=slides)),encoding='utf8')

def check(stage):
    base=out/stage
    env=os.environ.copy()
    for key in ['APPDATA','LOCALAPPDATA','USERPROFILE','HOME','TEMP','TMP']:
        folder=out/'profiles'/stage/key
        folder.mkdir(parents=True,exist_ok=True)
        env[key]=str(folder)
    with open(base.with_suffix('.log'),'wb') as log:
        subprocess.run([app,'--cli','build',out/'sample.json','-o',base.with_suffix('.noteslide'),'--pdf',base.with_suffix('.pdf')],stdout=log,stderr=log,env=env,check=True,timeout=120)
    pdf=base.with_suffix('.pdf')
    document=pdfium.PdfDocument(pdf)
    pages=PdfReader(pdf).pages
    assert len(pages)==3
    result=[]
    for i,page in enumerate(document):
        text=pages[i].extract_text().strip()
        images=[]
        paths=0
        annotation=False
        for obj in page.get_objects():
            if obj.type==pdfium.raw.FPDF_PAGEOBJ_PATH:
                paths+=1
                channels=[ct.c_uint() for _ in range(4)]
                pdfium.raw.FPDFPageObj_GetStrokeColor(obj,*[ct.byref(x) for x in channels])
                if [x.value for x in channels]==[223,99,51,255]:
                    annotation=True
            if obj.type!=pdfium.raw.FPDF_PAGEOBJ_IMAGE:
                continue
            w,h=obj.get_px_size()
            x,y,X,Y=obj.get_bounds()
            colorspace=obj.get_metadata().colorspace
            row=dict(px=[w,h],pt=[round(X-x,2),round(Y-y,2)],dpi=round(min(72*w/(X-x),72*h/(Y-y)),2),
                     colorspace={1:'DeviceGray',2:'DeviceRGB',3:'DeviceCMYK',7:'ICCBased'}.get(colorspace,colorspace),filters=obj.get_filters())
            if i==1 and (w,h)==(3200,1600):
                pixels=obj.get_bitmap().to_pil().convert('RGB')
                row['exactRGB']=pixels.tobytes()==Image.open(out/'raster.png').crop((400,200,3600,1800)).tobytes()
            images.append(row)
        result.append(dict(page=i+1,text=text,paths=paths,annotation=annotation,images=images))
        page.render(scale=1).to_pil().save(out/f'{stage}-{i+1}.png')
    print(json.dumps(result,ensure_ascii=False))
    doc={'sha256':hashlib.sha256(pdf.read_bytes()).hexdigest(),'pages':result}
    (out/f'{stage}.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf8')
    return doc

if __name__=='__main__':
    if sys.argv[1]=='before':
        fixture()
    stage=sys.argv[1]
    current=check(stage)
    if stage=='final':
        previous=json.loads((out/'before.json').read_text(encoding='utf8'))
        assert previous['sha256']==hashlib.sha256((out/'before.pdf').read_bytes()).hexdigest()
        for rec,name in [(previous,'before'),(current,'final')]:
            for row,page in zip(rec['pages'],PdfReader(out/(name+'.pdf')).pages):
                assert 'Vector text' in row['text']
                for image in row['images']:
                    assert image['filters']==['FlateDecode']
                    x=next(x.get_object() for x in page['/Resources']['/XObject'].values()
                           if x.get_object().get('/Subtype')=='/Image')
                    profile=x['/ColorSpace']
                    assert profile[0]=='/ICCBased' and profile[1].get_object()['/N']==3
                    image['colorspace']='ICCBased RGB'
            assert not rec['pages'][0]['images'] and 'SVG-VECTOR' in rec['pages'][0]['text']
            assert rec['pages'][1]['images'][0]['exactRGB']
            shutil.copyfile(out/(name+'.pdf'),art/('quality_'+name+'.pdf'))
        assert current['pages'][1]['annotation']
        old=previous['pages'][2]['images'][0]
        new=current['pages'][2]['images'][0]
        assert new['dpi']>=450 and new['dpi']>old['dpi']*3
        (art/'pdf_quality.json').write_text(json.dumps(dict(before=previous,after=current),indent=2,ensure_ascii=False),encoding='utf8')
