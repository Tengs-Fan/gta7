# python -I leafatlas.py <LeafSet024 colour> <LeafSet024 opacity> <out.png>
# A 2x2 atlas of a street tree's foliage: the ambientCG scan's single leaves set along forking twigs, each turned its own
# way (narrowed and lit by its tilt) and throwing a soft shadow on those behind it. A leaf is 6 to 7 cm on a card of 1.1 m,
# and there is sky between the twigs: with closed sprays a crown was a heap of green slabs. Tiles 0-2 open sprays, tile 3
# several across one another.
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
    sh=Image.new('L',(S,S),0); sh.paste(p.getchannel('A'),(int(x)-R+3,int(y)-R+8)); sh=np.asarray(sh.filter(ImageFilter.GaussianBlur(5))).astype(float)/255
    t=np.asarray(tile).astype(float); t[...,:3]*=(1-0.62*sh)[...,None]
    tile=Image.fromarray(t.clip(0,255).astype('uint8'),'RGBA')
    full=Image.new('RGBA',(S,S),(0,0,0,0)); full.paste(p,(int(x)-R,int(y)-R)); tile.alpha_composite(full); return tile
def bough(foot,a0,L,forks,leaf,low=0.0,high=1.0):
    """A branch from `foot` with side twigs either way, twigs on those, and leaves alternating along the thin ones."""
    fx,fy=foot; bend=random.uniform(-.25,.25); at=lambda f:(fx+math.cos(a0+bend*f)*L*f,fy+math.sin(a0+bend*f)*L*f)
    pts=[at(k/10) for k in range(11)]; d.line(pts,fill=(70,58,44,255),width=9,joint='curve')
    jobs=[]
    def twig(x,y,a,l,w,z):
        c=random.uniform(-.5,.5); q=[(x,y)]
        for k in range(1,7): q.append((q[-1][0]+math.cos(a+c*k/6)*l/6,q[-1][1]+math.sin(a+c*k/6)*l/6))
        d.line(q,fill=(74,62,46,255),width=w,joint='curve')
        m=max(2,round(l/(leaf*0.46)))
        for i in range(m+1):
            f=0.16+0.84*i/m; k=min(5,int(f*6)); g=f*6-k; b=a+c*f
            jobs.append((q[k][0]+(q[k+1][0]-q[k][0])*g,q[k][1]+(q[k+1][1]-q[k][1])*g,b+(random.uniform(-.2,.2) if i==m else (-1)**i*random.uniform(.55,1.25)),leaf*random.uniform(.75,1.2),min(1,max(0,z+random.uniform(-.3,.3)))))
        return q
    n=forks
    for k in range(n):
        f=.16+.8*k/(n-1); x,y=at(f); side=1 if k%2 else -1; z=random.uniform(low,high)
        l=L*random.uniform(.34,.5)*(1.12-.62*f)*(.75+.25*min(1,f*4)); a=a0+bend*f+side*random.uniform(.65,1.05)
        q=twig(x,y,a,l,5,z)
        for e in (2,3,4): twig(*q[e],a+(-1)**e*random.uniform(.5,.95),l*random.uniform(.26,.42),4,z)
    twig(*at(.9),a0+bend,L*.16,5,.9)
    return jobs
for t in range(4):
    tile=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(tile)
    if t<3: jobs=bough((S/2,S-24),-math.pi/2+random.uniform(-.1,.1),S*.8,(12,11,13)[t],S*.064)
    else:
        # The body of a crown: five boughs across one another from round about, denser than a spray and still not closed.
        jobs=[]
        for k in range(5):
            q=k*1.2566+random.uniform(-.3,.3); jobs+=bough((S/2-math.cos(q)*S*.3,S/2-math.sin(q)*S*.3),q,S*.62,9,S*.062,k/7,.35+k/7)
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
