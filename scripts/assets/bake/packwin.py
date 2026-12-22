# python packwin.py <win dir> <out dir>: 4x4 tiles of 512 px. albedo rgb + joinery mask in alpha; normal xy + AO
import sys
from PIL import Image
W,O=sys.argv[1:3]; a=Image.new('RGBA',(2048,2048),(128,128,128,3)); n=Image.new('RGB',(2048,2048),(128,128,255))
for k in range(13):
    g=lambda s:Image.open(f'{W}/{k}_{s}.png').convert('RGB').resize((512,512),Image.LANCZOS)
    c,m,nn,ao=g('albedo'),g('mask').split()[0].point(lambda v:max(3,v)),g('normal').split(),g('ao').split()[0]
    p=((k%4)*512,(k//4)*512); c.putalpha(m); a.paste(c,p); n.paste(Image.merge('RGB',(nn[0],nn[1],ao)),p)
a.save(O+'/windows_albedo.png'); n.save(O+'/windows_normal.png')
