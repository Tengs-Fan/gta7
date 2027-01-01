# python pack.py <rooms dir> <out dir>: the homes' and offices' rooms (rooms.png: eight pictures in two rows, then in four rows of
# half the height each room's left and right side wall, as src/render/city/streetFacade.ts reads them) and the shops' atlas (shop_windows.png): ten rooms, then
# the sixteen side walls, then what stands behind the glass and hangs on it. src/render/city/shopWindows.ts holds the same places.
import json, sys
import numpy as np
from PIL import Image
D, OUT = sys.argv[1], sys.argv[2]
R=['r_living','r_books','r_dining','r_kitchen','r_bed','r_office','r_openoffice','r_hall']; S=['s_laundry','s_salon','s_grocery','s_cafe','s_pawn','s_office','s_bar','s_lobby','s_lobby2','s_bank']
WALLS=['dryers','nails','flash','grocery','fridge','liquor','pharmacy','cafe','booths','tiles','pawn','vinyl','surf','arcade','phones','office']
THINGS=['plant','fern','mannequin','cans','crates','bottles','barrel','cakes','boxes','table','decks','guitar','sets','handsets','boards','soap','polish','remedy','easel','cabinet','lamp','chair','stools']
NEON=['nOpen','nBeer','nCross','nPizza','nInk','nEat']; PAPER=['sale','slice','gig','eggs','hands','walkins','tacos','coffee','phone','wave','flu','hours','stickers','lost','help']; GOODS=['posterCola','posterDeli','posterLotto','posterCoffee']
ROOM_H, WALL_H, THING = 448, 320, (128, 192)
def open_(n): return Image.open(f'{D}/{n}.png')
try:
    a=Image.new('RGB',(2048,2048))
    for k,n in enumerate(R): a.paste(open_(n).convert('RGB').resize((512,512),3),((k%4)*512,(k//4)*512))
    # (Each wall's plaster brought to the colour that it has in its room's picture.)
    for k in range(16):
        w=np.asarray(open_(R[k//2].replace('openoffice','open')+'_'+'lr'[k%2]).convert('RGB').resize((512,256),3)).astype(float); x,y=(k//2%4)*512,(k//8)*512
        tone=lambda p: np.median(p.reshape(-1,3),0); f=np.asarray(a.crop((x+(20 if k%2==0 else 442),y+150,x+(70 if k%2==0 else 492),y+230)))
        a.paste(Image.fromarray(np.clip(w*(tone(f)/tone(w[12:40])),0,255).astype('uint8')),((k%4)*512,1024+(k//4)*256))
    a.save(OUT+'/rooms.png')
except FileNotFoundError as e: print('homes left as they are:', e)
b=Image.new('RGBA',(2048,4096),(0,0,0,255))
for k,n in enumerate(S): b.paste(open_(n).convert('RGB').resize((1024,ROOM_H),3),((k%2)*1024,(k//2)*ROOM_H))
for k,n in enumerate(WALLS): b.paste(open_('wall_'+n).convert('RGB').resize((512,WALL_H),3),((k%4)*512,5*ROOM_H+(k//4)*WALL_H))
def blur(q,r,ax):
    if not r: return q
    k=np.pad(q,[(r+1,r) if i==ax else (0,0) for i in (0,1)],'edge').cumsum(ax); n=q.shape[ax]; i=np.arange(n)
    return (np.take(k,i+2*r+1,ax)-np.take(k,i,ax))/(2*r+1)
def spread(im):
    """Colour under the transparent parts, from the nearest solid ones: the small mip levels mix it in. Never quite clear: WebP drops the colour of what is."""
    im=im.resize(THING,3); p=np.asarray(im).astype(np.float32)/255; a=p[...,3:]; c=p[...,:3]*a; out=np.zeros_like(c); got=np.zeros_like(a)
    for r in (0,1,2,4,8,16,32,64):
        f=lambda q: blur(blur(q,r,0),r,1)
        w=f(a[...,0])[...,None]; m=np.stack([f(c[...,i]) for i in range(3)],-1)/np.maximum(w,1e-4); t=np.clip(w*(1e3 if r else 1),0,1)*(1-got); out+=m*t; got+=t
    out+= (1-got)*c.sum((0,1))/max(a.sum(),1e-4)
    return Image.fromarray((np.concatenate([out,np.maximum(a,3/255)],-1).clip(0,1)*255+.5).astype(np.uint8),'RGBA')
G,A=json.load(open(f'{D}/goods.json')),json.load(open(f'{D}/shopart.json')); gs,ar=open_('goods').convert('RGBA'),open_('shopart').convert('RGBA')
def cut(sheet,r): return sheet.crop((r[0],r[1],r[0]+r[2],r[1]+r[3]))
cells=[open_('thing_'+n).convert('RGBA') for n in THINGS]+[cut(ar,A[n]) for n in NEON+PAPER]+[cut(gs,G[n]) for n in GOODS]
for k,im in enumerate(cells): b.paste(spread(im),((k%16)*THING[0],5*ROOM_H+4*WALL_H+(k//16)*THING[1]))
b.save(OUT+'/shop_windows.png'); print(len(cells),'cells')
