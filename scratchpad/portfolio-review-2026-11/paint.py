"""목업용 지어낸 그림 12점 — 절차적으로 그린다(실존 작가의 작품이 아니다)."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
OUT='/home/jho4255/ArtLink/scratchpad/portfolio-review-2026-11/assets/art/'
def hexc(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16) for i in (0,2,4)],float)/255
def noise(r,h,w,sy,sx,oct=4):
    a=np.zeros((h,w)); amp=1
    for o in range(oct):
        n=gaussian_filter(r.standard_normal((h,w)),(sy/2**o,sx/2**o),mode='reflect'); n/=n.std()+1e-9; a+=amp*n; amp*=.55
    return a/(a.std()+1e-9)
def finish(r,img,relief,weave=.018):
    h,w,_=img.shape
    gy,gx=np.gradient(gaussian_filter(relief,.8)); light=np.clip(1+ (-gx*.7-gy*.9)*.16,.75,1.25); img=img*light[...,None]
    yy,xx=np.mgrid[0:h,0:w]; wv=(np.sin(xx*2*np.pi/4.2)*np.sin(yy*2*np.pi/4.2))*weave; img=img+wv[...,None]
    img=img+r.normal(0,.008,img.shape); return np.clip(img,0,1)
def save(name,img): Image.fromarray((img*255).astype('uint8')).save(OUT+name+'.jpg',quality=86,optimize=True); print(name,img.shape[1],img.shape[0])
def mix(a,b,t): return a*(1-t[...,None])+b*t[...,None]
def ridges(name,w,h,seed,sky,layers,wob=.05,drag=(3,70),sun=None):
    r=np.random.default_rng(seed); yy=np.linspace(0,1,h)[:,None]*np.ones((1,w)); xx=np.ones((h,1))*np.linspace(0,1,w)[None]
    rel=noise(r,h,w,*drag); col=noise(r,h,w,6,120)
    img=mix(hexc(sky[0])*np.ones((h,w,3)),hexc(sky[1]),np.clip(yy*1.25+col*.06,0,1))
    if sun:
        cx,cy,rad,c=sun; asp=w/h; d=np.sqrt(((xx-cx)*asp)**2+(yy-cy)**2)+noise(r,h,w,30,30)*.006; m=gaussian_filter((d<rad).astype(float),1.6); img=mix(img,hexc(c),m*.95)
    for i,(y0,c1,c2) in enumerate(layers):
        prof=np.interp(np.arange(w),np.linspace(0,w,14),r.normal(0,1,14)); prof=gaussian_filter(prof,w/34)*wob+gaussian_filter(r.standard_normal(w),w/90)*wob*.8
        edge=y0+prof+noise(r,1,w,1,9)[0]*.0025; t=gaussian_filter((yy>edge[None]).astype(float),(1.2,1.2)); dep=np.clip((yy-edge[None])/.22,0,1)
        c=mix(hexc(c1)*np.ones((h,w,3)),hexc(c2),np.clip(dep+col*.12+rel*.05,0,1)); c=c*(1+rel*.035)[...,None]; img=mix(img,c,t)
        hl=np.exp(-((yy-edge[None]-.004)/.004)**2)*(noise(r,h,w,2,40)>.2)*.25; img=img+hl[...,None]*(1-img)
    img=img*(1+noise(r,h,w,2,60)*.018)[...,None]; save(name,finish(r,img,rel*1.1))
def poly(r,h,w,pts,soft=1.3,jit=.0025):
    from PIL import ImageDraw
    S=2; im=Image.new('L',(w*S,h*S),0); P=[]
    for (x0,y0),(x1,y1) in zip(pts,pts[1:]+pts[:1]):
        n=24
        for k in range(n):
            t=k/n; P.append(((x0+(x1-x0)*t+r.normal(0,jit))*w*S,(y0+(y1-y0)*t+r.normal(0,jit))*h*S))
    ImageDraw.Draw(im).polygon(P,fill=255); return gaussian_filter(np.array(im.resize((w,h),Image.LANCZOS),float)/255,soft)
def house(name,w,h,seed,bg,shapes):
    r=np.random.default_rng(seed); rel=noise(r,h,w,14,14); st=noise(r,h,w,40,6); st2=noise(r,h,w,6,40)
    yy=np.linspace(0,1,h)[:,None]*np.ones((1,w)); img=mix(hexc(bg[0])*np.ones((h,w,3)),hexc(bg[1]),np.clip(yy+st*.09,0,1)); img*= (1+st2*.03)[...,None]
    for pts,c1,c2 in shapes:
        m=poly(r,h,w,pts); d=st if r.random()<.5 else st2; y=[p[1] for p in pts]; g=np.clip((yy-min(y))/(max(y)-min(y)+1e-6)+d*.16,0,1)
        c=mix(hexc(c1)*np.ones((h,w,3)),hexc(c2),g)*(1+d*.04)[...,None]
        sh=np.roll(gaussian_filter(m,9),(5,4),(0,1)); img*= (1-.10*np.clip(sh-m,0,1))[...,None]; img=mix(img,c,m)
    save(name,finish(r,img,rel*.8+st*.5))
R=lambda x0,y0,x1,y1:[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
# 물의 시간
ridges('w01',1400,1125,11,('#d9dfe0','#e9d8c2'),[(.44,'#7f9aa6','#5c7f90'),(.56,'#4c7386','#2f5a70'),(.70,'#24495f','#14324a'),(.86,'#0f2a41','#0a1f33')],sun=(.70,.27,.085,'#e98f5a'))
ridges('w02',1004,1250,12,('#f0e6d6','#dcb9a0'),[(.34,'#c98f7a','#a96a5e'),(.50,'#86585f','#5f4454'),(.66,'#4b3d55','#33314e'),(.82,'#272a47','#1a1f38')],wob=.045)
ridges('w03',1600,996,13,('#3a4a63','#c67f5b'),[(.55,'#8a5a56','#5d4350'),(.68,'#433a4e','#2d2d43'),(.83,'#22263c','#161b2e')],wob=.03,sun=(.30,.50,.07,'#f2c27a'))
ridges('w04',1600,996,14,('#e6e9e6','#cfd9d6'),[(.40,'#b7c8c6','#a3b9b8'),(.54,'#8ea9aa','#779698'),(.68,'#608488','#4c7076'),(.84,'#3a5c64','#2b4a54')],wob=.05)
ridges('w05',1200,1200,15,('#f3efe4','#f0d9a8'),[(.50,'#e0b56a','#c98f4a'),(.64,'#7fa39a','#5b867f'),(.80,'#3d6a66','#294f50')],wob=.03)
ridges('w06',1000,1250,16,('#22324a','#41607c'),[(.46,'#5f8199','#3f6684'),(.60,'#2f5474','#1f3f5e'),(.76,'#17324e','#0f243b')],wob=.04,sun=(.52,.24,.10,'#e9e4d2'))
# 집
house('h01',1004,1250,21,('#1f2b46','#2f4668'),[([(0,.74),(1,.70),(1,1),(0,1)],'#33402f','#20301f'),([(.18,.46),(.5,.22),(.82,.46),(.82,.80),(.18,.80)],'#d8734a','#b4512f'),([(.14,.47),(.5,.19),(.86,.47),(.80,.48),(.5,.25),(.20,.48)],'#4a2b2a','#38201f'),(R(.28,.54,.42,.66),'#f7dd8b','#eec25c'),(R(.56,.54,.70,.66),'#f7dd8b','#e9b950'),(R(.44,.62,.54,.80),'#3a2320','#2a1816')])
house('h02',1200,1200,22,('#efe4d0','#e2cfae'),[(R(0,.0,.30,.82),'#c9b79a','#b39d7e'),(R(.70,.10,1,.86),'#8fa3a0','#728a88'),(R(.30,.34,.70,.78),'#f4efe3','#dfd3bd'),([(.26,.36),(.5,.18),(.74,.36)],'#a5483a','#86352b'),(R(.45,.54,.56,.78),'#2f4a52','#213840'),([(.0,.82),(.30,.78),(.70,.78),(1,.86),(1,1),(0,1)],'#b9a27f','#9a835f')])
house('h03',1500,1000,23,('#cfdde0','#e9e3d3'),[([(0,.62),(.16,.40),(.32,.62),(.32,1),(0,1)],'#b5553f','#93402f'),([(.22,.66),(.40,.44),(.58,.66),(.58,1),(.22,1)],'#e0b98a','#c79a67'),([(.48,.58),(.66,.34),(.84,.58),(.84,1),(.48,1)],'#4d6b78','#38535f'),([(.72,.70),(.88,.50),(1.04,.70),(1.04,1),(.72,1)],'#d9cbb2','#bfae90'),(R(.06,.70,.12,.80),'#f6e4b4','#eed08a'),(R(.58,.66,.64,.76),'#f6e4b4','#eed08a')])
house('h04',1000,1200,24,('#e8dccb','#d8c4a8'),[(R(.16,.10,.84,.72),'#8db0c4','#c7d9d8'),(R(.16,.10,.50,.72),'#9cbdce','#d5e2de'),(R(.48,.10,.52,.72),'#f5efe2','#e8dfcc'),(R(.16,.40,.84,.43),'#f5efe2','#e8dfcc'),(R(.08,.72,.92,.78),'#a88860','#8b6d48'),([(.56,.72),(.60,.52),(.70,.52),(.74,.72)],'#c9573c','#a8432d'),([(.62,.52),(.58,.36),(.66,.44),(.72,.34),(.70,.52)],'#4f7a4f','#36603a')])
house('h05',1500,1000,25,('#f0d9b0','#e8c48c'),[(R(0,.0,1,.34),'#e9e2d2','#f2d9a8'),([(0,.34),(1,.30),(1,.36),(0,.40)],'#7d6a52','#6b5944'),(R(.06,.14,.22,.40),'#b9553b','#95412c'),([(.03,.15),(.14,.05),(.25,.15)],'#4b3a36','#3a2c29'),([(.62,.40),(.64,.10),(.66,.40)],'#5b4a3a','#46382c'),([(.50,.16),(.64,.02),(.80,.16),(.72,.26),(.56,.26)],'#6f8f5f','#557548')])
house('h06',1000,1166,26,('#f2ece0','#e6dac5'),[(R(.0,.0,1,.70),'#dfe6e0','#eadfcb'),([(.0,.70),(1,.70),(1,1),(0,1)],'#b78b61','#94693f'),(R(.14,.14,.44,.50),'#cfe3ea','#f4e9c2'),(R(.28,.14,.30,.50),'#ffffff','#f1ede2'),([(.14,.70),(.44,.70),(.62,.96),(.22,.96)],'#f0dba2','#dcb873'),([(.60,.52),(.86,.52),(.86,.80),(.60,.80)],'#3f6470','#2d4d58'),([(.58,.42),(.64,.42),(.64,.80),(.58,.80)],'#2d4d58','#234049')])
