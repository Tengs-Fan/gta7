# python pack.py <rooms dir> <out dir>
import sys
from PIL import Image
R=['r_living','r_books','r_dining','r_kitchen','r_bed','r_office','r_openoffice','r_hall']; S=['s_laundry','s_salon','s_grocery','s_cafe','s_pawn','s_office','s_bar','s_lobby','s_lobby2','s_bank']
a=Image.new('RGB',(2048,1024)); b=Image.new('RGB',(2048,2560))
for k,n in enumerate(R): a.paste(Image.open(f'{sys.argv[1]}/{n}.png').convert('RGB').resize((512,512),3),((k%4)*512,(k//4)*512))
for k,n in enumerate(S): b.paste(Image.open(f'{sys.argv[1]}/{n}.png').convert('RGB').resize((1024,512),3),((k%2)*1024,(k//2)*512))
a.save(sys.argv[2]+'/rooms.png'); b.save(sys.argv[2]+'/shop_rooms.png')
