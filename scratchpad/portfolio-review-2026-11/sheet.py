import sys,glob
from PIL import Image
B=sys.argv[1]; pre=sys.argv[2]; out=sys.argv[3]; w=int(sys.argv[4]); cols=int(sys.argv[5])
ims=[Image.open(f).convert('RGB') for f in sorted(glob.glob(B+'/'+pre+'*.jpg'))]; ims=[i.resize((w,int(i.height*w/i.width))) for i in ims]
rows=[ims[i:i+cols] for i in range(0,len(ims),cols)]; H=sum(max(i.height for i in r)+10 for r in rows); W=Image.new('RGB',(cols*(w+10),H),'#777'); y=0
for r in rows:
    x=0
    for i in r: W.paste(i,(x,y)); x+=w+10
    y+=max(i.height for i in r)+10
W.save(out); print(out,W.size)
