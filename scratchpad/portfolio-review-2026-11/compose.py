"""캔버스에 올릴 합성 그림 — 한 권 펼침·디자인 6종 띠"""
from PIL import Image
import os
B='/home/jho4255/ArtLink/scratchpad/portfolio-review-2026-11/assets/'; O=B+'up/'; os.makedirs(O,exist_ok=True)
def strip(fs,out,w,cols,gap,bg=(232,232,230)):
    ims=[Image.open(B+f).convert('RGB') for f in fs]; ims=[i.resize((w,round(i.height*w/i.width)),Image.LANCZOS) for i in ims]; h=ims[0].height
    rows=(len(ims)+cols-1)//cols; W=Image.new('RGB',(cols*w+(cols-1)*gap,rows*h+(rows-1)*gap),bg)
    for n,i in enumerate(ims): W.paste(i,((n%cols)*(w+gap),(n//cols)*(h+gap)))
    W.save(O+out,quality=84,optimize=True); print(out,W.size,os.path.getsize(O+out)//1024,'KB')
strip([f'now/def-{i:02d}.jpg' for i in range(1,14)],'book-now.jpg',480,7,24)
strip([f'new/bk-{i:02d}.jpg' for i in range(1,12)],'book-new.jpg',480,7,24)
for k,n in (('gal','dgallery'),('min','dminimal'),('edi','deditorial'),('art','dartwork'),('dark','ddark'),('col','dcollection')):
    strip([f'now/{k}-{i:02d}.jpg' for i in (1,4,6)],f'd-now-{k}.jpg',360,3,14); strip([f'new/{n}-{i:02d}.jpg' for i in (1,2,3)],f'd-new-{k}.jpg',360,3,14)
for f in ('now/prev-01','now/prev-02','now/prev-04','now/def-01','now/def-02','now/def-04','now/def-05','now/def-06','now/def-08','now/def-11','now/def-12','now/def-13','now/desc-03','now/desc-06','now/desc-07','now/desc-08','now/lab-08','now/land-02','now/g3-04','now/cp-01','new/one-01','new/one-02','new/bk-01','new/bk-02','new/bk-03','new/bk-05','new/bk-06','new/bk-07','new/bk-08','new/bk-10','new/bk-11','new/ld-01','new/ld-02','new/ld-04'):
    im=Image.open(B+f+'.jpg').convert('RGB'); im.thumbnail((1200,1200)); im.save(O+f.replace('/','-')+'.jpg',quality=85,optimize=True)
print(sum(os.path.getsize(O+x) for x in os.listdir(O))//1024,'KB',len(os.listdir(O)))
