# python -I leafatlas.py <LeafSet024 colour> <LeafSet024 opacity> <out.png>
# A 2x2 atlas of a street tree's foliage: the ambientCG scan's single leaves set along forking twigs, each turned its own
# way (narrowed and lit by its tilt) and throwing a soft shadow on those behind it, so a card still reads as leaves with
# dark gaps between them from across the street. Tiles 0-2 open sprays, tile 3 a dense clump.
import sys, math, random
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
from scipy import ndimage
col=np.asarray(Image.open(sys.argv[1]).convert('RGB')); op=np.asarray(Image.open(sys.argv[2]).convert('L'))
lab,n=ndimage.label(op>127); leaves=[]
for k,(sy,sx) in enumerate(ndimage.find_objects(lab)):
    m=lab[sy,sx]==k+1
    if m.sum()<20000: continue
    im=Image.fromarray(np.dstack([col[sy,sx],np.where(m,255,0).astype('uint8')]),'RGBA'); leaves.append(im)
leaves=leaves[:6]; print('leaves',len(leaves))
random.seed(11)
S=1024; atlas=Image.new('RGBA',(S*2,S*2),(0,0,0,0))
def paste(tile,x,y,ang,length,depth):
    """A leaf with its stem at (x, y) pointing along ang; depth 0 at the back of the spray, 1 at its front."""
    leaf=random.choice(leaves); tilt=random.uniform(-1.15,1.15); roll=random.uniform(0.55,1.0)
    w=max(5,int(length*0.74*math.cos(tilt))); h=max(8,int(length*roll))
    im=leaf.resize((w,h),Image.LANCZOS)
    v=np.asarray(im).astype(float)
    # Lit by its tilt, one half of the blade a little lighter than the other, as a folded leaf is.
    light=(0.6+0.74*depth)*(0.86+0.3*math.sin(tilt)+random.uniform(-.1,.1))
    side=np.where(np.arange(w)[None,:,None]<w/2,1.1,0.9)
    yel=random.uniform(-.05,.12)
    v[...,:3]*=light*side*np.array([0.86+yel,0.80,0.80-yel])
    im=Image.fromarray(v.clip(0,255).astype('uint8'),'RGBA')
    R=int(math.hypot(w,h))+14; p=Image.new('RGBA',(2*R,2*R),(0,0,0,0)); p.paste(im,(R-w//2,R-h),im)
    p=p.rotate(-math.degrees(ang)-90,Image.BICUBIC)
    # Its shadow falls down the picture on what is already there, and nowhere else.
    sh=Image.new('L',(S,S),0); sh.paste(p.getchannel('A'),(int(x)-R+5,int(y)-R+13)); sh=np.asarray(sh.filter(ImageFilter.GaussianBlur(7))).astype(float)/255
    t=np.asarray(tile).astype(float); t[...,:3]*=(1-0.62*sh)[...,None]
    tile=Image.fromarray(t.clip(0,255).astype('uint8'),'RGBA')
    full=Image.new('RGBA',(S,S),(0,0,0,0)); full.paste(p,(int(x)-R,int(y)-R)); tile.alpha_composite(full); return tile
for t in range(4):
    tile=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(tile); jobs=[]
    if t<3:
        # A twig from the foot with side twigs either way, leaves alternating close along them all.
        a0=-math.pi/2+random.uniform(-.1,.1); twigs=[(S/2,S-30,a0,S*0.74,9)]
        for f,s in ((.10,-1),(.18,1),(.30,-1),(.40,1),(.52,-1),(.62,1),(.76,-1),(.84,1)):
            twigs.append((S/2+math.cos(a0)*S*0.74*f,S-30+math.sin(a0)*S*0.74*f,a0+s*random.uniform(.7,1.05),S*random.uniform(.30,.42)*(1-.35*f),6))
        for x,y,a,L,w in twigs:
            d.line([(x,y),(x+math.cos(a)*L,y+math.sin(a)*L)],fill=(66,55,42,255),width=w)
            m=int(L/(S*0.026))
            for i in range(m+1):
                f=0.12+0.88*i/m
                jobs.append((x+math.cos(a)*L*f,y+math.sin(a)*L*f,a+(0 if i==m else (-1)**i*random.uniform(.5,1.3)),S*random.uniform(.095,.135),random.random()))
    else:
        for i in range(330):
            r=S*0.38*random.random()**0.75; q=random.uniform(0,6.283)
            jobs.append((S/2+math.cos(q)*r,S/2+math.sin(q)*r,q+random.uniform(-1.4,1.4),S*random.uniform(.095,.135),i/330))
    jobs.sort(key=lambda j:j[4])
    for j in jobs: tile=paste(tile,*j)
    # A clear margin, so mips do not bleed between tiles.
    al=np.asarray(tile).copy(); al[:10]=0; al[-10:]=0; al[:,:10]=0; al[:,-10:]=0
    atlas.paste(Image.fromarray(al,'RGBA'),((t%2)*S,(t//2)*S))
# Bleed the leaf colour under the transparent texels, or the mips go black at the edges.
v=np.asarray(atlas).astype(float); al=v[...,3]>128
idx=ndimage.distance_transform_edt(~al,return_distances=False,return_indices=True)
v[...,:3]=v[...,:3][idx[0],idx[1]]
out=Image.fromarray(v.astype('uint8'),'RGBA').resize((1024,1024),Image.LANCZOS); out.save(sys.argv[3])
print('coverage',[float((np.asarray(out)[(t//2)*512:(t//2+1)*512,(t%2)*512:(t%2+1)*512,3]>128).mean().round(2)) for t in range(4)],'mean',v[al][:,:3].mean(0).round())
