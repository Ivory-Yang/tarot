"""Original celestial artwork for a 7:12 UV map. No reference bitmaps.

Run python3 blender/make_art.py to produce the 79 embedded-ready RGB PNGs.
An optional list of ids limits generation, e.g. back M17 M18 M19.
Only the generator needs Pillow and the script's macOS system typefaces.
"""
from functools import lru_cache
import json
from math import cos, sin, pi, sqrt, radians
from pathlib import Path
from random import Random
import sys
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "assets" / "deck"
DECK = json.loads((ROOT / "data" / "tarot.json").read_text("utf-8"))["cards"]
W, H, SS = 560, 960, 3
INK, NIGHT, DUSK = "#102138", "#101C36", "#182E4E"
JADE, DEEP, MIST = "#217578", "#134850", "#74B0A2"
RED, RUST, PINK = "#B74832", "#8E3D30", "#E49D77"
GOLD, SHADE, BRASS = "#E3B35C", "#A0632D", "#BD8540"
IVORY, LIGHT, PEARL = "#F8E9C9", "#FFDD86", "#FFF4D4"
TAU = pi * 2


def polar(x, y, r, a):
    return x + r*cos(a), y + r*sin(a)


def arc(x, y, w, h, start=0, end=360, n=80):
    angles = (radians(start+(end-start)*i/n) for i in range(n+1))
    return [(x+w*cos(a), y+h*sin(a)) for a in angles]


def bez(a,b,c,d,n=30):
    def at(t):
        u=1-t
        return tuple(z0*u**3+3*z1*u*u*t+3*z2*u*t*t+z3*t**3
                     for z0,z1,z2,z3 in zip(a,b,c,d))
    return [at(i/n) for i in range(n+1)]


def polygon(x,y,r,n,offset=-pi/2):
    return [polar(x,y,r,offset+i*TAU/n) for i in range(n)]


@lru_cache(None)
def font(name, size):
    file, index = {'zh':('Songti',1), 'en':('Baskerville',4), 'num':('Baskerville',0)}[name]
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/'+file+'.ttc', size*SS, index=index)


class Pen:
    """A small local coordinate system for repeated radial and mirrored engraving."""
    def __init__(self, image, x=0, y=0, scale=1, angle=0, reflect=False):
        self.image, self.draw = image, ImageDraw.Draw(image)
        self.x, self.y, self.scale, self.angle, self.reflect = x, y, scale, angle, reflect
        self.a, self.b, self.s = scale*cos(angle), scale*sin(angle), -1 if reflect else 1

    def transform(self,x,y):
        return self.x+self.a*self.s*x-self.b*y, self.y+self.b*self.s*x+self.a*y

    def local(self,x,y,k=1,a=0,mirror=False):
        return Pen(self.image, *self.transform(x,y), self.scale*k, self.angle+self.s*a,
                   self.reflect!=mirror)

    def xy(self,x,y):
        u,v=self.transform(x,y)
        return round(SS*u),round(SS*v)

    def line(self, pts, fill=GOLD, width=1.5):
        self.draw.line([self.xy(x,y) for x,y in pts], fill=fill,
                       width=max(1,round(self.scale*SS*width)), joint='curve')

    def poly(self, pts, fill=None, edge=None, width=1.5):
        if fill: self.draw.polygon([self.xy(x,y) for x,y in pts],fill=fill)
        if edge: self.line([*pts,pts[0]],edge,width)

    def circle(self,x,y,r,fill=None,edge=None,width=1.5):
        xx,yy=self.xy(x,y)
        rr=round(r*SS*self.scale)
        self.draw.ellipse((xx-rr,yy-rr,xx+rr,yy+rr),fill=fill,outline=edge,
                          width=max(1,round(SS*self.scale*width)))

    def box(self,x,y,u,v,r,fill=None,edge=None,width=1.5):
        self.draw.rounded_rectangle((*self.xy(x,y),*self.xy(u,v)),round(SS*r),
                                    fill=fill,outline=edge,width=round(SS*width))

    def text(self,x,y,s,size,face='zh',fill=INK,track=0,limit=420):
        while size>10:
            f=font(face,size)
            widths=[f.getlength(c) for c in s]
            total=sum(widths)+track*SS*(len(s)-1)
            if total <= limit*SS:break
            size-=1
        left=x*SS-total/2
        box=f.getbbox(s,anchor='ls')
        base=y*SS-(box[1]+box[3])/2
        for c,w in zip(s,widths):
            self.draw.text((left,base),c,font=f,anchor='ls',fill=fill)
            left+=w+track*SS


def star(p,x,y,r,n=4,ratio=.23,fill=LIGHT,shadow=None,offset=-pi/2):
    outer=polygon(x,y,r,n,offset)
    inner=polygon(x,y,r*ratio,n,offset+pi/n)
    p.poly([t for pair in zip(outer,inner) for t in pair],fill)
    if shadow:
        for a,b in zip(outer,inner):p.poly([(x,y),a,b],shadow)


def beam(p,x,y,lo,hi,count,color=GOLD,width=1,alt=0,offset=0):
    for i in range(count):
        a=TAU*i/count+offset
        p.line([polar(x,y,lo,a),polar(x,y,hi+(alt if i%2==0 else 0),a)],color,width)


def leaf(p,x,y,r,angle,fill=GOLD,vein=INK,slender=.32):
    q=p.local(x,y,r/100,angle)
    q.poly(bez((0,0),(-slender*100,-35),(-slender*45,-71),(0,-100))
           +bez((0,-100),(slender*38,-75),(slender*93,-34),(0,0)),fill)
    if vein:q.line([(0,0),(0,-76)],vein,2.6)


def dust(p,seed,n,x0,y0,x1,y1,include=lambda x,y:True):
    rng=Random(seed)
    for i in range(n):
        x,y=rng.uniform(x0,x1),rng.uniform(y0,y1)
        if not include(x,y):continue
        if i%11==1:star(p,x,y,rng.uniform(3.5,7.5),4,.18,IVORY)
        else:p.circle(x,y,rng.uniform(.7,1.9),rng.choice((MIST,IVORY,GOLD)))


def crescent(p,x,y,r,angle=0,fill=LIGHT):
    q=p.local(x,y,r,angle)
    q.poly(arc(0,0,1,1,26,154)+arc(0,-.34,1.19,1.19,139,41),fill)


def back(p):
    p.box(0,0,W,H,0,NIGHT)
    for i,col,w,r in ((8,BRASS,2.2,21),(14,LIGHT,1.2,16),(24,GOLD,3,14),
                      (30,SHADE,1.5,10),(38,GOLD,1,5)):
        p.box(i,i,W-i,H-i,r,None,col,w)
    for h in (0,pi):
        # One half-turn constructs the second end for rotational symmetry.
        q=p.local(280,480,1,h)
        q.poly([(-222,-221),(0,-434),(222,-221),(88,-82),(-88,-82)],DUSK,BRASS,1)
        q.poly([(-138,-287),(0,-420),(138,-287),(0,-116)],DEEP,BRASS,1)
        dust(q,14,103,-228,-425,228,-145)
        for s in (False,True):
            t=q.local(0,0,1,0,s)
            for a in (0,6,12,23):
                t.line(bez((12,-432+a),(76,-315+a),(206,-290+a),(229,-174+a)),
                       GOLD if a in (0,23) else BRASS,1.4 if not a else .8)
            t.line([(0,-412),(204,-412),(220,-395),(220,-186)],GOLD,1.6)
            t.line([(0,-391),(157,-391),(201,-342),(201,-215)],BRASS,1)
            t.line([(242,-177),(165,-248),(165,-337),(113,-391)],GOLD,1)
            t.line(bez((217,-399),(203,-307),(103,-300),(44,-387)),GOLD,1.5)
            for i in range(7):
                a=radians(186+i*12)
                leaf(t,216,-409,48+(3-abs(i-3))*11,a,BRASS if i%2 else LIGHT,NIGHT,.2)
            for i in range(6):
                leaf(t,233,-188-i*19,42,-.57,GOLD,NIGHT,.15)
            for x,y,r in ((231,-431,7),(110,-310,10),(57,-365,5),(167,-237,8),
                          (92,-417,3),(133,-364,17),(221,-133,9)):
                star(t,x,y,r,4,.21,LIGHT)
                if r>10:t.circle(x,y,r+2,None,BRASS,1)
        # Small moon phase observatory at each pole
        beam(q,0,-315,49,66,40,BRASS,.9,7)
        q.circle(0,-315,54,NIGHT,GOLD,1.5)
        q.circle(0,-315,48,DEEP,BRASS,2)
        q.circle(0,-315,42,NIGHT,GOLD,1)
        q.poly(arc(0,-315,34,34,-12,192)+arc(0,-333,35,35,162,18),LIGHT)
        star(q,0,-327,20,8,.36,LIGHT,BRASS)
        q.circle(0,-327,3,PEARL)
        for x in (-25,25):star(q,x,-319,5)
        q.line([(0,-435),(0,-366)],GOLD,1.5)
        star(q,0,-400,19,4,.23,LIGHT)
        for i in range(3):q.circle(0,-367-5*i,1.7,GOLD)
        q.line([(0,-258),(0,-208)],GOLD,2)
        q.circle(0,-251,6,GOLD)
        for x in (-26,26): q.circle(x,-240,2.8,LIGHT)
    # Astrolabe discs and faceted compass
    p=p.local(280,480)
    p.circle(0,0,231,NIGHT,GOLD,2.8)
    p.circle(0,0,224,DEEP,BRASS,1.5)
    p.circle(0,0,212,NIGHT,GOLD,1.4)
    beam(p,0,0,215,219,144,LIGHT,1.1,4)
    for i in range(24):
        t=p.local(0,0,1,i*TAU/24)
        t.line([(0,-211),(-23,-179),(0,-167),(23,-179),(0,-211)],BRASS,.9)
        if i%2==0:star(t,0,-195,13,4,.24,LIGHT,BRASS)
        else:t.circle(0,-195,4,GOLD)
        t.poly([(0,-179),(-22,-133),(0,-89),(22,-133)],DEEP,GOLD,1)
    p.circle(0,0,173,None,GOLD,1.1)
    p.circle(0,0,167,None,BRASS,1.5)
    p.circle(0,0,143,NIGHT,GOLD,2.4)
    p.circle(0,0,137,DUSK,BRASS,1.1)
    beam(p,0,0,80,130,144,BRASS,.9,6)
    for i in range(16):
        t=p.local(0,0,1,i*TAU/16)
        t.poly([(0,-153),(-17,-84),(0,-57),(17,-84)],NIGHT,GOLD,1.6)
        t.poly([(0,-140),(0,-65),(13,-84)],BRASS)
        t.line([(0,-122),(0,-74)],LIGHT,1)
    p.circle(0,0,101,DEEP,GOLD,1.4)
    p.circle(0,0,94,NIGHT,BRASS,1.2)
    p.poly(polygon(0,0,109,8),None,GOLD,1.6)
    for i in range(8):
        t=p.local(0,0,1,i*pi/4)
        r=204 if i%2==0 else 164
        t.poly([(0,-r),(-27,-66),(0,-29),(27,-66)],NIGHT,GOLD,2.7)
        t.poly([(0,-r+17),(-22,-65),(0,-35)],LIGHT)
        t.poly([(0,-r+17),(22,-65),(0,-35)],BRASS)
        t.poly([(0,-r+41),(14,-67),(0,-40)],INK)
    p.circle(0,0,51,NIGHT,LIGHT,2)
    p.circle(0,0,44,DEEP,GOLD,1.2)
    star(p,0,0,43,8,.35,LIGHT,GOLD)
    p.circle(0,0,10,INK,IVORY,2)
    p.circle(0,0,4,PEARL)


def numeral(n):
    return ('0 I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI'.split()[n])


def frame(p,cid):
    c=DECK[cid]
    n=int(cid[1:])
    p.box(0,0,W,H,0,IVORY)
    for i,col,w,r in ((10,SHADE,1.6,21),(16,INK,3.7,17),(22,BRASS,1,14)):
        p.box(i,i,W-i,H-i,r,None,col,w)
    for flip in (True,False):
        q=p.local(280,0,1,0,flip)
        q.line([(0,43),(200,43),(236,79),(236,744),(199,782),(0,782)],BRASS,1.7)
        q.line([(78,53),(196,53),(225,82),(225,205)],SHADE,1.2)
        q.line([(50,73),(134,73),(211,150),(211,216)],BRASS,1.2)
        for i in range(6):leaf(q,231,48,56+32*sin(pi*i/5),pi+.3*i,BRASS if i%2 else INK,IVORY,.2)
        q.poly([(202,122),(166,92),(130,92),(202,167)],None,SHADE,1)
        for x,y,r in ((145,111,14),(111,80,6),(191,162,9),(236,47,9)):
            star(q,x,y,r,4,.2,SHADE)
        for i in range(3):q.circle(96+10*i,55,2,SHADE)
        for i in range(5):leaf(q,242,774,67,pi*2-.363*i,INK if i%2 else BRASS,IVORY,.21)
        q.line([(249,107),(249,248),(241,259),(241,683),(250,697),(250,752)],BRASS,1)
        q.line([(59,908),(187,908),(215,884),(215,837)],BRASS,1.6)
        q.line([(93,898),(170,898)],BRASS,1)
        for i in range(3):leaf(q,239,921,54,4.96+i*.44,BRASS,IVORY,.25)
        for x,y,r in ((213,834,13),(170,834,5),(188,834,4),(238,800,5)):
            star(q,x,y,r,4,.24,SHADE)
    # Cathedral window. Artwork below gets clipped at its inset perimeter.
    for x in (38,44,49):
        p.line(window(x),INK if x!=44 else BRASS,3 if x==49 else 1.8)
    p.box(208,31,352,95,32,IVORY,INK,2)
    p.box(214,36,346,90,27,None,BRASS,1.5)
    p.text(280,63,numeral(n),35,'num',INK,2,115)
    p.text(280,823,c['name'],51,'zh',INK,10,315)
    p.text(280,873,c['en'].upper(),25,'en',INK,3,408)
    star(p,280,908,13,4,.34,SHADE)
    for s in (-1,1):
        p.line([(280+s*18,908),(280+s*81,908)],BRASS,1.5)
        p.circle(280+s*32,908,3,SHADE)
    path=window(51)
    mask=Image.new('L',p.image.size)
    ImageDraw.Draw(mask).polygon([p.xy(x,y) for x,y in path],255)
    art=Image.new('RGB',p.image.size,NIGHT)
    q=Pen(art)
    if cid in ('M17','M18','M19'):luminaires(q,n)
    elif cid[0]=='M':trump(q,n)
    else:minor(q,cid[0],n)
    p.image.paste(art,mask=mask)
    p.line(window(55),GOLD,1.3)


def window(x):
    r=280-x
    return arc(280,343,r,r+3,180,360,160)+[(560-x,733+49-x),(472+49-x,772+49-x),
                   (88-49+x,772+49-x),(x,733+49-x),(x,343)]


def ridges(p,y=547,palette=(JADE,DEEP,INK)):
    for j,color in enumerate(palette):
        rng=Random(104+j)
        pts=[(i,y+35*j-abs(i-280)*.23+rng.randint(-34,27)) for i in range(-10,620,50)]
        p.poly(pts+[(610,830),(-10,830)],color)
        p.line(pts,GOLD,1.4)
        for a,b in zip(pts,pts[1:]):
            low=min(a[1],b[1])
            if low==b[1]: continue
            p.poly([a,(a[0]+19,a[1]+48),b],MIST if j==0 else JADE if j==1 else DUSK)
            for i in range(3):
                p.line([(a[0]+i*5,a[1]+i*5),(a[0]+19+i*7,a[1]+48-i*6)],color,1)


def water(p,y,shine):
    p.poly([(0,y),(560,y),(560,820),(0,820)],DEEP)
    p.line([(0,y),(560,y)],GOLD,2)
    rng=Random(96)
    for i in range(90):
        x=rng.randint(45,515)
        v=rng.randint(y+4,775)
        p.line([(x,v),(x+rng.uniform(5,68),v)],rng.choice((JADE,MIST,INK)),rng.uniform(1,3))
    for i in range(44):
        x=280+rng.uniform(-25,25)
        v=rng.randint(y+5,765)
        size=(770-v)*rng.uniform(0,.45)+4
        p.line([(x-size,v),(x+size,v)],rng.choice(shine),rng.uniform(1,4))


def orb_face(p,r):
    q=p.local(0,0,r/100)
    q.circle(0,0,100,GOLD,INK,2)
    q.circle(0,0,95,LIGHT,BRASS,1.6)
    q.circle(0,0,89,None,SHADE,1.2)
    for s in (False,True):
        t=q.local(0,0,1,0,s)
        t.poly(bez((8,-12),(18,-46),(53,-40),(72,-20))+
               bez((72,-20),(46,-31),(17,-36),(8,-12)),INK)
        t.line(bez((11,-8),(25,6),(49,6),(63,-11)),INK,3.1)
        for k in range(6):
            x=29+k*6
            y=2-.012*(x-35)**2
            t.line([(x,y),(x+3+k*.9,y+3+k*.24)],INK,1.6)
        t.line(bez((20,-6),(32,-14),(46,-14),(53,-10)),BRASS,1.3)
        t.circle(53,23,12,"#EB9955")
        star(t,54,23,5,4,.21,IVORY)
        t.poly([(0,43),(8,40),(22,44),(6,47),(0,46)],RUST)
    q.line(bez((14,-26),(-5,-12),(-1,10),(-8,21)),SHADE,1.8)
    q.line([(-8,21),(1,25),(8,21)],SHADE,1.8)
    q.line(bez((-16,48),(-5,55),(5,55),(16,48)),RUST,2)
    star(q,0,-56,17,4,.2,SHADE)
    q.circle(0,-39,2.5,SHADE)


def luminaires(p,n):
    if n==19:
        p.box(0,0,W,H,0,"#A93C29")
        p.circle(280,362,247,"#CE562A",GOLD,3)
        for i in range(32):
            q=p.local(280,362,1,i*pi/16)
            if i%2:
                q.poly(bez((-10,-118),(-29,-159),(23,-187),(0,-220))
                       +bez((0,-220),(45,-192),(-10,-162),(10,-118)),GOLD,INK,1.3)
            else:
                q.poly([(-18,-109),(0,-252),(18,-109)],LIGHT,INK,1.6)
                q.poly([(0,-118),(0,-252),(17,-111)],GOLD)
                q.line([(0,-120),(0,-222)],SHADE,1.4)
        for i in range(16):
            a=pi*i/8+pi/16
            star(p,*polar(280,362,234,a),11)
        p.circle(280,362,137,GOLD,INK,4)
        beam(p,280,362,120,131,104,SHADE,1,3)
        orb_face(p.local(280,362),120)
        for j in range(3):
            ridge=bez((15,577+j*33),(250,500+j*42),(386,703+j*21),(560,535+j*31))
            color=(MIST,JADE,DEEP)[j]
            p.poly(ridge+[(580,790),(-10,790)],color)
            for i in range(4):
                p.line([(x,y+i*8) for x,y in ridge],GOLD if i==0 else INK,1.8 if i==0 else 1)
        for x,y,r in ((106,608,51),(454,608,51),(190,663,54),(370,663,54),(280,608,64)):
            q=p.local(x,y,r/60)
            q.line([(0,0),(3,201)],INK,10)
            q.line([(0,0),(3,201)],GOLD,2)
            for i in (-1,1):
                leaf(q,0,83 if i==1 else 134,82,i*.83,JADE if i==1 else INK,LIGHT,.46)
            for j in range(18):
                leaf(q,0,0,60,j*pi/9, LIGHT if j%2 else GOLD,BRASS,.26)
            q.circle(0,0,29,SHADE,INK,2)
            for j in range(65):
                q.circle(*polar(0,0,3*sqrt(j),j*2.39),1.8,GOLD)
        return
    y=343
    p.circle(280,y,220,DUSK,BRASS,1.8)
    p.circle(280,y,216,None,GOLD,1.2)
    dust(p,991,340,50,100,510,600)
    if n==17:
        beam(p,280,y,80,143,120,GOLD,.9,13)
        p.circle(280,y,109,DEEP,GOLD,1.6)
        p.circle(280,y,104,None,GOLD,1)
        # Seven companion stars and a central faceted ray.
        for i in range(7):
            x,v=polar(280,y,177,i*TAU/7+pi/2)
            p.circle(x,v,32,NIGHT,GOLD,1.5)
            star(p,x,v,31,8,.36,PEARL,GOLD,i*.1)
        p.poly(polygon(280,y,122,8),None,GOLD,2)
        star(p,280,y,146,8,.295,PEARL,GOLD)
        star(p,280,y,88,8,.32,JADE,INK)
        star(p,280,y,58,8,.29,GOLD,PEARL)
        p.circle(280,y,13,NIGHT,GOLD,3)
        star(p,280,y,10)
        ridges(p,584)
        water(p,615,(LIGHT,GOLD,IVORY,MIST))
        for mirrored in (False,True):
            t=p.local(280,0,1,0,mirrored)
            for i in range(5):
                t.line(bez((85+i*5,560),(43+i*5,544),(125+i*4,660),(86+i*5,704)),MIST if i%2 else PEARL,4)
            t.line(arc(97,706,40,7),IVORY,2)
            t.line(arc(97,706,52,12),MIST,1.5)
            q=t.local(108,560,1,1.27)
            q.line(arc(26,-4,29,30,225,488),GOLD,8)
            q.line(arc(-26,-4,29,30,55,316),GOLD,8)
            q.poly([(-30,0),(30,0),(24,-24),(46,-53),(30,-98),(25,-116),
                    (-25,-116),(-30,-98),(-46,-53),(-24,-24)],INK,GOLD,3)
            q.poly([(-41,-54),(41,-54),(29,-90),(-29,-90)],JADE,GOLD,2)
            q.line([(-25,-114),(25,-114)],GOLD,7)
            q.line([(-31,0),(31,0)],LIGHT,6)
            q.line([(-36,-46),(36,-46)],LIGHT,2)
            for j in range(7):star(q,10*j-30,-72,7,4,.33,LIGHT)
        return
    # Moon, paired towers and river.
    p.circle(280,y,180,DEEP,GOLD,2.2)
    beam(p,280,y,120,161,96,GOLD,.9,12)
    p.circle(280,y,141,NIGHT,GOLD,2)
    p.circle(280,y,132,None,GOLD,1)
    q=p.local(280,y,1,-.27)
    q.circle(0,0,121,LIGHT)
    q.circle(0,0,115,None,SHADE,1.4)
    q.poly(arc(51,-24,116,116,73,236)+arc(0,0,123,123,-97,47),NIGHT)
    q.poly(bez((-54,-53),(-56,-25),(-32,-18),(-26,-6))+
           [(-39,1),(-34,10),(-38,15),(-32,21),(-33,30),(-44,34),(-58,38),(-84,-12)],LIGHT)
    q.line(bez((-101,-29),(-82,-37),(-72,-35),(-53,-25)),INK,3)
    q.line(bez((-95,-18),(-80,-5),(-65,-3),(-54,-15)),INK,3)
    q.line([(-54,9),(-39,10),(-32,9)],RUST,2)
    q.circle(-85,11,9,PINK)
    star(q,56,-13,50,8,.3,IVORY,GOLD)
    for x,v,r in [(3,-65,14),(27,55,13),(0,14,6),(77,33,7),(-20,57,6)]:
        star(q,x,v,r,4,.2,LIGHT)
    ridges(p,548)
    water(p,600,(MIST,IVORY,JADE))
    for flip in [False,True]:
        q=p.local(280,0,1,0,flip)
        q.poly([(118,590),(131,424),(117,409),(117,381),(136,381),(136,396),
                (153,396),(153,381),(170,381),(170,396),(187,396),(187,381),
                (206,381),(206,409),(192,424),(207,590)],INK,GOLD,2.2)
        q.poly([(116,590),(131,425),(153,425),(148,590)],JADE)
        q.line([(131,425),(192,425)],GOLD,4)
        q.line([(165,454),(165,490)],GOLD,7)
        q.line([(165,514),(165,561)],GOLD,7)
        for j in range(4):
            q.line([(124,540+j*9),(156,540+j*9)],MIST,1.4)
        q.poly([(52,798),(90,711),(182,683),(251,567),(281,567),(280,799)],INK,GOLD,2.2)
        for j in range(6):
            leaf(q,187+8*j,718-j*10,80-j*6,-.53,JADE,MIST,.26)
        q.poly([(97,707),(105,663),(94,626),(70,608),(50,561),(65,560),(91,581),
                (121,581),(147,570),(142,600),(165,619),(158,628),(194,681),
                (192,703),(165,717),(97,707)], DUSK if flip else INK,LIGHT,2)
        q.poly([(69,592),(100,607),(123,625),(110,661),(94,626)],MIST)
        q.circle(104,594,3,LIGHT)
        q.line([(61,573),(83,591)],LIGHT,1.5)
        for j in range(3):star(q,25+j*27,506+(j%2)*27,8)


def chalice(q):
    q.poly([(-64,-76),(64,-76)] + bez((64,-76),(58,8),(27,10),(8,19))
           +[(6,57),(44,76),(44,84),(-44,84),(-44,76),(-6,57),(-8,19)]
           +bez((-8,19),(-27,10),(-58,8),(-64,-76)),GOLD,INK,3)
    q.poly([(-52,-62),(52,-62)]+bez((52,-62),(42,13),(-42,13),(-52,-62)),JADE,LIGHT,2)
    q.line([(-66,-76),(66,-76)],PEARL,7)
    q.line([(-42,78),(42,78)],SHADE,4)
    q.circle(0,37,12,JADE,GOLD,4)
    for i in (-1,0,1):star(q,28*i,-39,18 if not i else 9,4,.35,LIGHT)


def coin(q):
    for r,c in ((78,INK),(74,LIGHT),(67,BRASS),(63,DEEP),(54,INK)):
        q.circle(0,0,r,c,GOLD,2)
    beam(q,0,0,57,64,48,LIGHT,1.6)
    pts=polygon(0,0,54,5)
    q.line([pts[i] for i in (0,2,4,1,3,0)],LIGHT,5)
    q.circle(0,0,8,GOLD)


def sword(q):
    q.poly([(0,-116),(14,-79),(11,45),(-11,45),(-14,-79)],PEARL,INK,3)
    q.poly([(0,-113),(14,-79),(11,45),(0,45)],MIST)
    q.line([(0,-97),(0,45)],DUSK,2)
    q.line([(0,45),(0,99)],GOLD,14)
    for i in range(6):
        q.line([(-7,53+6*i),(7,57+6*i)],SHADE,3)
    q.poly([(-47,30),(0,42),(47,30),(47,45),(0,55),(-47,45)],GOLD,INK,2)
    q.circle(0,44,12,RED,LIGHT,3)
    q.circle(0,99,11,GOLD,INK,2.5)
    q.circle(0,99,6,RED)


def wand(q):
    q.poly([(-8,-68),(8,-68),(6,91),(0,107),(-6,91)],GOLD,INK,3)
    q.line([(2,-66),(2,91)],SHADE,3)
    for y in (-47,67):
        q.line([(-12,y),(12,y)],LIGHT,11)
        q.line([(-12,y),(12,y)],RED,4)
    for i in (-1,1):
        leaf(q,0,-33,58,.86*i,LIGHT,RED,.31)
    leaf(q,0,40,54,.89,IVORY,RUST)
    leaf(q,0,1,50,-.89,IVORY,RUST)
    q.poly([(0,-120),(29,-85),(0,-50),(-29,-85)],RED,LIGHT,3)
    star(q,0,-84,21,4,.34,LIGHT)


def crown(q,queen=False):
    pts=[(-90,27),(-106,-51),(-59,-12),(-47,-65),(-20,-17),(0,-87),
         (20,-17),(47,-65),(59,-12),(106,-51),(90,27)]
    q.poly(pts,GOLD,LIGHT,3)
    for x,y in pts[1:-1:2]:q.circle(x,y,8,JADE,LIGHT,3)
    q.poly([(-92,0),(92,0),(89,29),(-89,29)],RUST,LIGHT,3)
    for i in range(-3,4):
        star(q,25*i,15,11,4,.35,PEARL)
    if queen:
        for i in (-1,1):leaf(q,i*44,3,48,i*.35,DEEP,IVORY,.5)
        q.circle(0,-2,24,PEARL,LIGHT,3)
    else:
        q.poly([(0,-52),(21,-12),(0,13),(-21,-12)],DEEP,LIGHT,3)


def wing(p,x,y,k=1,flip=False,color=LIGHT):
    q=p.local(x,y,k,0,flip)
    for i in reversed(range(9)):
        h=39-i*13
        q.poly(bez((0,35),(40,9),(115-i*6,h-9),(133-i*8,h-47))
               +bez((133-i*8,h-47),(86-i*4,h-16),(54,1),(0,-28)),color,INK,2.2)
    q.line(bez((0,-29),(55,-16),(87,-108),(75,-117)),BRASS,2.6)


def crest(q,n):
    if n==11:
        for f in (-1,1):leaf(q,0,19,111,.84*f,GOLD,DEEP,.58)
        q.line([(0,21),(0,-76)],LIGHT,5)
        q.poly([(-54,10),(0,-36),(54,10),(0,34)],RED,GOLD,4)
    if n==12:
        for f in (False,True):wing(q,0,0,.92,f)
        q.poly([(-38,-47),(38,-47),(34,8),(0,39),(-34,8)],RUST,GOLD,4)
        star(q,0,-8,33,4,.31,LIGHT)
    if n in (13,14):crown(q,n==13)


def halo(q,r=210):
    q.circle(0,0,r,DUSK,GOLD,2.3)
    q.circle(0,0,r-7,None,BRASS,1)
    beam(q,0,0,r-26,r-10,120,GOLD,.9,4)
    q.circle(0,0,r-34,INK,GOLD,1.7)


def minor(p,suit,n):
    color,icon={'S':(DUSK,sword),'P':(DEEP,coin),'W':(RUST,wand),'C':('#144869',chalice)}[suit]
    p.box(0,0,W,H,0,color)
    p.poly([(280,121),(506,328),(506,588),(280,799),(54,588),(54,328)],NIGHT,GOLD,2.2)
    p.poly([(280,141),(494,334),(494,585),(280,781),(66,585),(66,334)],None,BRASS,1.2)
    dust(p,121+n*ord(suit),213,49,115,510,780)
    q=p.local(280,457)
    if n==1 or n>=11:
        if n==1:
            halo(q)
            for y in (174,744):star(p,280,y,20)
            for i in (-1,1):
                for j in range(5):
                    leaf(p,280+i*(49+26*j),714-18*j,47,-i*.4,BRASS,IVORY)
        else:
            q=p.local(280,514,.92)
            halo(q)
            crest(p.local(280,242,1.06),n)
        beam(q,0,0,96,158,60,BRASS,1,8)
        q.circle(0,0,116,color,GOLD,2)
        icon(q.local(0,0,1.37 if suit in 'SW' else 1.68))
    else:
        # Pip layouts leave room for the arched top, with an optional final row.
        pos={
            2:[(0,-119),(0,119)],
            3:[(0,-136),(-103,96),(103,96)],
            4:[(x,y) for x in (-93,93) for y in (-119,119)],
            5:[(x,y) for x in (-98,98) for y in (-149,149)]+[(0,0)],
            6:[(x,y) for x in (-103,103) for y in (-184,0,184)],
            7:[(0,-230)]+[(x,y) for x in (-103,103) for y in (-108,53,215)],
            8:[(x,y) for x in (-102,102) for y in (-209,-66,77,220)],
            9:[(x,y) for x in (-128,0,128) for y in (-166,12,190)],
            10:[(0,-230)]+[(x,y) for x in (-128,0,128) for y in (-101,59,219)]}
        size=[0,0,1.24,1.22,1.10,1.0,.96,.88,.79,.76,.75][n]
        if suit in 'SW':size*=.76
        for f in (False,True):
            t=p.local(280,0,1,0,f)
            for j in range(7):
                leaf(t,192-21*j,655+15*j,48,pi-.14-j*.1,LIGHT,INK,.22)
        for x,y in pos[n]:
            q.circle(x,y,81*size,color,GOLD,1.4)
            q.circle(x,y,75*size,None,BRASS,1)
            icon(q.local(x,y,size))
        if n not in (7,8,10):star(p,280,174,20)
        if n not in (5,9):star(p,280,617,16)


def heart(q,col=RED):
    pts=bez((0,98),(-196,-47),(-57,-146),(0,-59))
    q.poly(pts+[(-x,y) for x,y in pts[::-1]],col,GOLD,3)
    q.poly([(0,-59),(-62,-44),(-87,-8),(0,98)],RUST)
    star(q,0,-8,35)


def balance(q):
    sword(q.local(0,-7,1.47))
    q.line([(-116,-52),(116,-52)],GOLD,8)
    for i in (-1,1):
        x=i*112
        q.line([(x-60,46),(x,-52),(x+60,46)],GOLD,3)
        q.poly(arc(x,46,61,43,0,180),GOLD,IVORY,2)
        q.circle(x,-52,9,RED,GOLD,2)
        q.line([(x-56,58),(x+56,58)],SHADE,4)


def major_emblem(q,n):
    if n==0:
        q.poly([(-187,143),(-159,14),(-13,7),(-29,39),(-87,106),(-85,175)],JADE,GOLD,3)
        q.circle(66,-91,53,GOLD,LIGHT,3)
        beam(q,66,-91,58,78,25,LIGHT,2)
        q.circle(-57,-94,23,IVORY)
        q.poly([(-71,-81),(-43,-75),(0,-42),(-46,-54),(-16,-17),(-71,-26)],RED,GOLD,3)
        q.line([(-48,-31),(-14,9),(37,12)],IVORY,9)
        q.line([(-60,-33),(-81,9)],IVORY,9)
        q.line([(-151,-108),(6,-44)],GOLD,6)
        q.circle(-126,-80,24,PINK,GOLD,3)
        star(q,-139,-61,13)
    elif n==1:
        wand(q.local(0,8,1.44,.52))
        q.line([(167*sin(a),45*sin(2*a)-74) for a in (i*pi/100 for i in range(201))],LIGHT,6)
        coin(q.local(-91,62,.58))
        chalice(q.local(83,66,.62))
        sword(q.local(0,123,1.11,pi/2))
    elif n==2:
        for i in (-1,1):
            q.poly([(i*105,-102),(i*155,-102),(i*155,104),(i*105,104)],
                   DUSK if i<0 else IVORY,GOLD,3)
            for y in (-101,-89,89,101):
                q.line([(i*93,y),(i*166,y)],GOLD,7)
            q.circle(i*93,-92,16,JADE,LIGHT,2)
        q.poly(arc(0,-69,86,92,0,180)+arc(0,-88,90,71,167,13),LIGHT)
        q.circle(0,-66,47,PEARL,GOLD,2.5)
        q.poly([(-82,42),(0,57),(82,42),(82,119),(0,133),(-82,119)],GOLD,LIGHT,3)
        for s in (-1,1):
            for i in range(6):q.line([(s*14,68+i*10),(s*70,57+i*10)],SHADE,2.3)
    elif n==3:
        crown(q.local(0,-83),True)
        q.circle(0,20,59,None,GOLD,10)
        q.line([(0,76),(0,158)],GOLD,10)
        q.line([(-39,111),(39,111)],GOLD,10)
        heart(q.local(0,20,.43))
        for s in (-1,1):
            for j in range(8):leaf(q,s*(112-j*6),j*20-40,66,s*.65,JADE,LIGHT,.36)
    elif n==4:
        for s in (-1,1):
            p=q.local(0,0,1,0,s<0)
            p.line(arc(104,0,64,74,12,298),GOLD,34)
            p.line(arc(104,0,64,74,12,298),RED,15)
            p.line(arc(104,2,39,37,0,188),GOLD,13)
            p.circle(143,0,9,LIGHT)
        crown(q.local(0,-78))
        q.poly([(-64,-24),(64,-24),(43,109),(0,130),(-43,109)],RUST,GOLD,3)
        star(q,0,16,52,4,.3,LIGHT)
    elif n==5:
        for s in (-1,1):
            t=q.local(0,0,1,s*.62)
            t.circle(0,-127,40,None,GOLD,15)
            t.line([(0,-87),(0,164)],GOLD,13)
            t.line([(0,125),(37,125),(37,160),(0,160)],GOLD,10)
        for i in range(3):
            q.line([(-22-14*i,-147+i*27),(22+14*i,-147+i*27)],IVORY,8)
        q.line([(0,-170),(0,53)],IVORY,8)
    elif n==6:
        for s in (-1,1):
            wing(q,s*48,-38,.93,s<0)
            chalice(q.local(s*82,63,.87))
        heart(q.local(0,-48,.79))
    elif n==7:
        q.poly([(-130,-93),(-90,81),(90,81),(130,-93)],JADE,GOLD,4)
        for s in (-1,1):
            coin(q.local(102*s,72,.74))
            wing(q,49*s,-46,.96,s<0)
        star(q,0,-35,76,8,.4,LIGHT,BRASS)
        q.line([(-85,118),(85,118)],GOLD,6)
    elif n==8:
        for i in range(24):leaf(q,0,0,164,i*pi/12,GOLD if i%2 else RED,INK,.41)
        for i in (-1,1):q.circle(70*i,-55,35,RUST,GOLD,7)
        q.poly([(-70,-67),(0,-91),(70,-67),(82,7),(31,87),(0,111),(-31,87),(-82,7)],GOLD,INK,3)
        for s in (-1,1):
            q.poly([(14*s,-17),(66*s,-35),(39*s,-4)],INK)
            q.circle(22*s,47,25,LIGHT)
        q.poly([(-21,26),(21,26),(0,48)],INK)
        q.line([(70*sin(a),20*sin(2*a)-124) for a in (i*pi/100 for i in range(201))],IVORY,5)
    elif n==9:
        q.circle(0,-81,63,None,GOLD,7)
        q.poly([(-77,82),(-94,-72),(0,-117),(94,-72),(77,82),(94,123),(-94,123)],
               DUSK,LIGHT,5)
        q.line([(-95,-68),(95,-68)],GOLD,6)
        q.line([(-76,82),(76,82)],GOLD,7)
        star(q,0,3,72,6,.47,PEARL,GOLD)
        for s in (-1,1):q.line([(59*s,-66),(53*s,79)],GOLD,4)
    elif n==10:
        q.circle(0,0,164,GOLD,IVORY,4)
        q.circle(0,0,132,RUST,INK,3)
        for j in range(8):
            t=q.local(0,0,1,pi/4*j)
            star(t,0,-147,14,4,.38,INK)
            t.line([(0,-130),(0,0)],GOLD,11)
            t.circle(0,-99,11,JADE,LIGHT,2)
        q.circle(0,0,52,INK,LIGHT,3)
        star(q,0,0,53,8,.37,LIGHT,BRASS)
    elif n==11:balance(q)
    elif n==12:
        q.line([(-133,-119),(133,-119)],BRASS,16)
        q.line([(0,-125),(0,-50),(-54,-96),(0,-32)],IVORY,14)
        q.line([(-40,-22),(0,22),(40,-22)],GOLD,11)
        q.poly([(-24,-41),(24,-41),(35,47),(-35,47)],RED,GOLD,3)
        beam(q,0,92,36,71,32,LIGHT,2.5)
        q.circle(0,90,33,LIGHT,GOLD,4)
        for s in (-1,1):leaf(q,s*60,-119,68,s*.89,JADE,LIGHT,.45)
    elif n==13:
        for a in (-.78,.78):sword(q.local(0,0,1.67,a))
        q.circle(0,-17,105,IVORY,BRASS,5)
        q.poly([(-58,0),(58,0),(47,111),(-47,111)],IVORY)
        for i in (-1,1):q.circle(42*i,-4,28,INK)
        q.poly([(0,12),(-13,34),(13,34)],INK)
        for i in range(-2,3):q.line([(18*i,72),(18*i,109)],INK,4)
        q.line([(-48,79),(48,79)],INK,4)
        star(q,0,-75,35,4,.28,RUST)
    elif n==14:
        for s in (-1,1):wing(q,0,-70,.95,s<0)
        chalice(q.local(-95,54,.88,-.39))
        chalice(q.local(88,-30,.88,-.89))
        for j in range(4):
            q.line(bez((32-j*5,-84),(5-j*7,4),(-45-j*5,-53),(-67-j*7,26)),
                   MIST if j%2 else LIGHT,5)
        q.poly(polygon(85,105,40,3),None,GOLD,4)
    elif n==15:
        for s in (-1,1):
            t=q.local(0,0,1,0,s<0)
            t.poly(bez((44,-49),(124,-62),(147,-89),(109,-171))+
                   bez((109,-171),(108,-77),(43,-119),(27,-74)),PINK,GOLD,3)
            for i in range(6):t.circle(i*23+17,144-i*i*4,18,None,GOLD,6)
        pts=polygon(0,0,111,5,pi/2)
        q.line([pts[i] for i in (0,2,4,1,3,0)],RED,11)
        q.circle(0,0,111,None,RED,5)
        star(q,0,0,35,4,.38,GOLD)
    elif n==16:
        q.poly([(-50,-67),(50,-67),(79,151),(-79,151)],BRASS,LIGHT,3)
        q.poly([(-50,-67),(-20,-67),(-31,151),(-79,151)],RUST)
        for y in range(-50,147,25):q.line([(-53-y*.14,y),(53+y*.14,y)],INK,2)
        q.poly([(-110,-169),(44,-44),(-23,-56),(103,81),(-103,-79),(-41,-68)],PEARL,GOLD,3)
        crown(q.local(70,-112,.53,.42))
        for s in (-1,1):
            for i in range(6):star(q,s*(114+32*(i%2)),i*31-39,11,4,.28,RED)
    elif n==20:
        for s in (-1,1):wing(q,s*3,-53,1.18,s<0)
        t=q.local(-19,0,1,-.51)
        t.poly([(-5,-151),(5,-151),(13,38),(72,122),(-72,122),(-13,38)],GOLD,IVORY,3)
        t.poly(arc(0,126,78,23),RUST,GOLD,7)
        t.circle(19,-45,36,None,GOLD,10)
        q.poly([(-126,13),(-30,-16),(-8,74),(-105,112)],PEARL)
        q.line([(-70,9),(-49,84)],RED,10)
        q.line([(-96,52),(-25,32)],RED,10)
    elif n==21:
        q.circle(0,0,114,DEEP,LIGHT,3)
        for y in (-61,-28,0,28,61):q.line(arc(0,y,sqrt(114**2-y**2),16),MIST,1.6)
        for x in (29,59,93):q.line(arc(0,0,x,114),MIST,1.6)
        for i in range(32):
            a=i*pi/16
            leaf(q,*polar(0,0,127,a),52,a+.59,GOLD if i%2 else IVORY,INK,.34)
        star(q,0,0,79,8,.39,LIGHT,BRASS)


def trump(p,n):
    c=(DUSK,DEEP,RUST,JADE)[n%4]
    p.box(0,0,W,H,0,c)
    dust(p,32+n,301,50,100,510,780)
    for j in range(3):
        p.line(arc(280,363,211-14*j,240-14*j,188,352),GOLD,1.4)
    star(p,280,196,32,8,.29,LIGHT,BRASS)
    for s in (-1,1):
        for j in range(3):
            star(p,280+s*(75+32*j),203+j*18,9-1.7*j,4,.2,PEARL)
    ridges(p,672)
    q=p.local(280,445)
    halo(q)
    major_emblem(q,n)
    for f in (False,True):
        t=p.local(280,0,1,0,f)
        t.line(bez((0,732),(122,718),(155,613),(208,577)),GOLD,3)
        for j in range(10):
            leaf(t,29+19*j,727-(j**1.5)*5.1,51,.4+j*.058,JADE,LIGHT,.37)
    star(p,280,724,30,4,.27,PEARL,GOLD)


def make(card_id):
    canvas=Image.new('RGB',(W*SS,H*SS),NIGHT)
    if card_id=='back':back(Pen(canvas))
    else:frame(Pen(canvas),card_id)
    result=canvas.resize((W,H),Image.Resampling.LANCZOS)
    # Retain edge smoothing in a restricted enamel palette, store ordinary RGB.
    result=result.quantize(124,dither=Image.Dither.NONE).convert('RGB')
    result.save(ART/(card_id+'.png'),optimize=True)


if __name__=='__main__':
    ART.mkdir(exist_ok=True,parents=True)
    requested=sys.argv[1:] or ['back',*DECK]
    for key in requested:
        if key!='back' and key not in DECK:raise SystemExit('Unknown card id: '+key)
        make(key)
    print('Generated',len(requested),'maps in',ART)
