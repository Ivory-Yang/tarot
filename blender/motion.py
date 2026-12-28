"""Deterministic, top-first 78-card choreography. No Blender dependency.
Units: one Blender unit is 5 cm. Every card has an independent rigid pose.
"""
import json
import math
from pathlib import Path
import random

ROOT = Path(__file__).resolve().parents[1]
IDS = tuple(json.loads((ROOT/'data/tarot.json').read_text(encoding='utf-8'))['cards'])
W, H, THICKNESS, PITCH, RADIUS = 1.4, 2.4, .0090, .00985, .089
FLOOR = THICKNESS/2 + .0014
N, FPS = 78, 24
PI = math.pi
FAN_R = 8.7
FAN_A = .51
TILT = .107


def check(source):
    if not isinstance(source, dict) or type(source.get('version')) is not int or source['version'] != 1:
        raise ValueError('Expected version 1 of tarot-draw.json')
    cards, cut, picks = (source.get(k) for k in ('deck','cut','picks'))
    if not isinstance(cards,list) or len(cards) != N:
        raise ValueError('Expected exactly 78 cards')
    if not all(isinstance(c,dict) and c.get('id') in IDS and c.get('side') in ('upright','reversed') for c in cards):
        raise ValueError('Invalid card identity or orientation')
    if len({c['id'] for c in cards}) != N:
        raise ValueError('Each card is needed exactly once')
    if type(cut) is not int or not (0 < cut < N):
        raise ValueError('Cut must be between 1 and 77')
    if (not isinstance(picks,list) or not 1 <= len(picks) <= 5 or
        any(type(p) is not int or p not in range(N) for p in picks) or len(set(picks)) != len(picks)):
        raise ValueError('Pick 1–5 distinct card indices, starting at 0')
    slots = source.get('slots',[str(i+1) for i in range(len(picks))])
    if not isinstance(slots,list) or len(slots)!=len(picks) or any(not isinstance(s,str) or len(s)>60 for s in slots):
        raise ValueError('Position labels must match the chosen cards')
    return dict(version=1, deck=[dict(id=c['id'],side=c['side']) for c in cards],cut=cut,picks=picks,slots=slots)


def demo():
    """Directed lighting reel only. A browser export always replaces this whole deal."""
    rng = random.Random(1349)
    trio = ('M17', 'M18', 'M19')
    others=[x for x in IDS if x not in trio]
    rng.shuffle(others)
    cut, picks = 32, [12, 41, 64]
    cards = []
    for i in range(N):
        pos = (i-cut) % N
        if pos in picks:
            cards.append(dict(id=trio[picks.index(pos)],side='upright'))
        else:
            cards.append(dict(id=others.pop(),side=rng.choice(('upright','reversed'))))
    return check(dict(version=1,deck=cards,cut=cut,picks=picks,slots=['过去','现在','未来']))


def ease(frame, start, stop):
    x = max(0.,min(1.,(frame-start)/(stop-start)))
    return x*x*x*(10+x*(6*x-15))


class Deal:
    def __init__(self,source):
        self.data=check(source)
        self.cards=self.data['deck']
        self.cut=self.data['cut']
        self.positions=self.data['picks']
        self.selected=[(self.cut+p)%N for p in self.positions]
        self.slots=self.data['slots']
        self.n=len(self.positions)
        self.landing=169+self.n*31
        self.reveal=self.landing+24
        self.finish=self.reveal+12*(self.n-1)+22
        self.end=self.finish+43
        self.markers={1:'01  |  DECK',12:'02  |  SHUFFLE',77:'03  |  CUT',128:'04  |  FAN',
                      self.reveal:'06  |  REVEAL', self.finish:'07  |  SPREAD'}
        for rank in range(self.n):
            self.markers[169+31*rank]='05  |  DRAW   %02d'%(rank+1)

    def pose(self,i,f):
        """Card i is indexed by its position AFTER the interlace, BEFORE cutting."""
        rev = self.cards[i]['side']=='reversed'
        def pos(x,y,z,angle=0.,tilt=0.):
            return (x,y,z, -tilt if rev else tilt, angle+(PI if rev else 0.))
        layer=lambda a: FLOOR+(77-a)*PITCH
        # Separate into two complete packets before opening the vertical gaps.
        if f<=76:
            left=i%2==0
            index=i//2+(0 if left else 39)
            out=ease(f,11,32)
            spread=ease(f,27,40)
            start=36+15*(1-i/77)
            tuck=ease(f,start,start+16)
            x=(-1 if left else 1)*1.63*out*(1-tuck)
            # Flat packets separate laterally. Each card is now on its own layer
            # before the short edges intersect, even while the weave is staggered.
            gap=1+.44*spread*(1-ease(f,62,74))
            z=layer(index)*(1-spread)+(FLOOR+(77-i)*PITCH*gap)*spread
            z+=left*.37*math.sin(PI*ease(f,10,38))
            a=(1 if left else -1)*.11*out*(1-ease(f,28,40))
            return pos(x,0.,z,a)
        # Upper packet travels to the left. Lift the other packet over it.
        j=(i-self.cut)%N
        if f<=126:
            upper=i<self.cut
            split=ease(f,77,95)
            join=ease(f,104,121)
            z=layer(i)+(layer(j)-layer(i))*ease(f,91,105)
            z+=.37*math.sin(PI*ease(f,76,103) if upper else PI*ease(f,93,125))
            x=(-1 if upper else 1)*1.38*(split-join)
            y=(-1 if upper else 1)*.29*(split-join)
            a=(1 if upper else -1)*.09*(split-join)
            return pos(x,y,z,a)
        # Fan cards around a common centre. Tilt about the long edge to let
        # neighbours rest like shingles instead of floating at 78 heights.
        angle=FAN_A*(2*j/77-1)
        sx,cy=math.sin(angle),math.cos(angle)
        s=ease(f,128,155)
        rest=ease(f,148,165)
        row=ease(f,self.landing,self.landing+23)
        y0=-2.32*ease(f,126,161)+row*.89
        x=sx*FAN_R*s
        y=y0+(cy-1)*FAN_R*s
        tilt=-TILT*rest
        z=FLOOR+(77-j)*PITCH*(1-rest)+W/2*math.sin(-tilt)
        if i not in self.selected or f<169:
            return pos(x,y,z,-angle*s,tilt)
        # Slide radially clear of both neighbours BEFORE raising or turning.
        rank=self.selected.index(i)
        t=f-169-31*rank
        fly=ease(t,12,30)
        dist=2.52*ease(t,0,12)
        x=(x+dist*sx)*(1-fly)
        y=(y+dist*cy)*(1-fly)
        z=FLOOR+(z-FLOOR)*(1-fly)+.70*math.sin(PI*fly)
        x+=(rank-(self.n-1)/2)*1.94*fly
        y+=(2.69-.95*row)*fly
        fl=PI*ease(f,self.reveal+rank*12,self.reveal+rank*12+21)
        z+=(W/2+.25)*math.sin(fl)
        return pos(x,y,z,-angle*(1-fly),tilt*(1-fly)+fl)

    def camera(self,f):
        # Orthographic scale, look-at height on the table, angle from vertical.
        cut=ease(f,69,90)
        fan=ease(f,114,165)
        settle=ease(f,self.landing,self.landing+25)
        show=ease(f,self.reveal+4,self.finish+21)
        wide=7.6+1.65*ease(f,7,39)-.5*cut+6.85*fan
        target=max(9.0,3.2+2.04*self.n)
        return (wide-1.05*settle-(14.55-target)*show,
                .20-.63*fan+.59*settle+1.02*show,
                math.radians(34+4*cut-17*fan-9*show))
