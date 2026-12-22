# python -I leafatlas.py <jacaranda leaves diffuse> <out.png>
# A 2x2 atlas of honey-locust sprays: compound leaves cut from the Poly Haven jacaranda leaf sheet, laid along forking
# twigs, the lower ones darker. Tiles 0-2 open sprays, tile 3 a dense clump.
import sys, math, random
from PIL import Image, ImageEnhance, ImageDraw, ImageFilter
import numpy as np
from scipy import ndimage
src=Image.open(sys.argv[1]).convert('RGBA'); a=np.asarray(src).copy()
rgb=a[...,:3].astype(float); mask=rgb.max(2)>26
mask=ndimage.binary_opening(mask,iterations=1)
lab,n=ndimage.label(ndimage.binary_dilation(mask,iterations=2)); sizes=ndimage.sum(mask,lab,range(1,n+1))
leaves=[]
for k in np.argsort(sizes)[::-1][:3]:
    ys,xs=np.where(lab==k+1); y0,y1,x0,x1=ys.min(),ys.max(),xs.min(),xs.max()
    m=(lab==k+1)&mask; cut=np.dstack([a[...,:3],np.where(m,255,0).astype('uint8')])[y0:y1+1,x0:x1+1]
    im=Image.fromarray(cut,'RGBA')
    # Stem end to the left for all: the end where the sheet's stem is thinnest in extent.
    al=np.asarray(im)[...,3]>0; w=im.width
    left=al[:,:w//10].sum(); right=al[:,-w//10:].sum()
    if right<left: im=im.transpose(Image.FLIP_LEFT_RIGHT)
    leaves.append(im); print('leaf',im.size)
random.seed(5)
S=1024; atlas=Image.new('RGBA',(S*2,S*2),(0,0,0,0))
def paste(tile,leaf,x,y,ang,length,shade,warm):
    im=leaf.resize((int(length),max(2,int(length*leaf.height/leaf.width*0.85))),Image.LANCZOS)
    p=Image.new('RGBA',(im.width*2,im.width*2),(0,0,0,0)); p.paste(im,(im.width,im.width-im.height//2),im)
    p=p.rotate(-math.degrees(ang),Image.BICUBIC)
    v=np.asarray(p).astype(float); v[...,0]*=shade*(1+warm); v[...,1]*=shade; v[...,2]*=shade*(1-warm)
    p=Image.fromarray(v.clip(0,255).astype('uint8'),'RGBA')
    tile.alpha_composite(p,(max(0,int(x-im.width)),max(0,int(y-im.width)))) if x>=im.width and y>=im.width else tile.alpha_composite(p.crop((max(0,int(im.width-x)),max(0,int(im.width-y)),p.width,p.height)),(max(0,int(x-im.width)),max(0,int(y-im.width))))
for t in range(4):
    tile=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(tile)
    jobs=[]
    if t<3:
        # A twig from the foot, two or three side twigs; leaves alternate along them.
        twigs=[((S/2,S-16),-math.pi/2+random.uniform(-.12,.12),S*0.62)]
        for f,s in ((.22,-1),(.38,1),(.58,-1),(.72,1)):
            twigs.append((None,twigs[0][1]+s*random.uniform(.6,.95),S*random.uniform(.26,.36),f))
        for tw in twigs:
            if tw[0] is None:
                b=twigs[0]; o=(b[0][0]+math.cos(b[1])*b[2]*tw[3],b[0][1]+math.sin(b[1])*b[2]*tw[3])
            else: o=tw[0]
            ang,L=tw[1],tw[2]; e=(o[0]+math.cos(ang)*L,o[1]+math.sin(ang)*L)
            d.line([o,e],fill=(74,62,48,255),width=9 if tw[0] else 6)
            m=9 if tw[0] else 6
            for i in range(m+1):
                f=(0.18 if tw[0] else 0.1)+(0.85)*i/m
                s=(-1)**i; q=0.0 if i==m else s*random.uniform(.55,1.05)
                jobs.append((o[0]+math.cos(ang)*L*f,o[1]+math.sin(ang)*L*f,ang+q,S*random.uniform(.2,.3),random.uniform(.62,1.0)))
    else:
        for i in range(96):
            # Start near the middle, any way out, so the clump is full to its heart.
            r=S*0.24*math.sqrt(random.random()); q=random.uniform(0,6.283); th=random.uniform(0,6.283)
            x=S/2+math.cos(q)*r; y=S/2+math.sin(q)*r
            jobs.append((x,y,th,S*random.uniform(.17,.25),.5+.5*i/96))
    random.shuffle(jobs) if t<3 else None
    jobs.sort(key=lambda j:j[4])
    for j in jobs: paste(tile,random.choice(leaves),j[0],j[1],j[2],j[3],j[4],random.uniform(-.03,.09))
    # Keep a clear margin so mips do not bleed between tiles.
    al=np.asarray(tile).copy(); al[:10]=0; al[-10:]=0; al[:,:10]=0; al[:,-10:]=0
    atlas.paste(Image.fromarray(al,'RGBA'),((t%2)*S,(t//2)*S))
# Bleed the leaf colour under the transparent texels, or the mips go black at the edges.
v=np.asarray(atlas).astype(float); al=v[...,3]>128
idx=ndimage.distance_transform_edt(~al,return_distances=False,return_indices=True)
v[...,:3]=v[...,:3][idx[0],idx[1]]
out=Image.fromarray(v.astype('uint8'),'RGBA').resize((1024,1024),Image.LANCZOS); out.save(sys.argv[2]); print('coverage',[(np.asarray(out)[(t//2)*512:(t//2+1)*512,(t%2)*512:(t%2+1)*512,3]>128).mean().round(2) for t in range(4)], 'mean',v[al][:,:3].mean(0).round())
