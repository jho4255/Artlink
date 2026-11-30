"""실제 작가 포트폴리오(골든 5권, git 제외) — 펼쳐 보기 + 글자 크기(A4 폭으로 환산한 pt)"""
import fitz,glob,os,collections
from PIL import Image
S='/home/jho4255/ArtLink/scratchpad/portfolio-review-2026-11/real/'
for f in sorted(glob.glob('/home/jho4255/ArtLink/portfolio/*.pdf')):
    d=fitz.open(f); r=d[0].rect; n=os.path.basename(f)[:6]
    k=(595.3 if r.width<r.height else 841.9)/r.width
    c=collections.Counter()
    for p in d:
        for b in p.get_text('dict')['blocks']:
            for l in b.get('lines',[]):
                for s in l['spans']:
                    c[round(s['size']*k*2)/2]+=len(s['text'].strip())
    print(os.path.basename(f), len(d),'쪽', [round(r.width),round(r.height)], '글자크기(A4 환산 pt):', [(a,b) for a,b in sorted(c.items(),key=lambda x:-x[1])[:8]])
    ims=[]
    for p in list(d)[:24]:
        z=300/p.rect.width; px=p.get_pixmap(matrix=fitz.Matrix(z,z)); ims.append(Image.frombytes('RGB',(px.width,px.height),px.samples))
    cols=6; rows=[ims[i:i+cols] for i in range(0,len(ims),cols)]
    H=sum(max(i.height for i in rr)+12 for rr in rows)+12; W=Image.new('RGB',(cols*312+12,H),'#777'); y=12
    for rr in rows:
        x=12
        for i in rr: W.paste(i,(x,y)); x+=312
        y+=max(i.height for i in rr)+12
    W.save(S+f'golden-{n}.jpg',quality=80)
