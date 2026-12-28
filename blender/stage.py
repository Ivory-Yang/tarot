"""Blender assets for a 7 x 12 cm foil-edged deck on a celestial cloth."""
import bpy
from math import sin,cos,pi,radians
import random
from motion import ROOT,W,H,THICKNESS,RADIUS

def rgb(h):
    s=h.lstrip('#')
    def comp(n):
        v=int(s[n:n+2],16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return tuple(comp(i) for i in (0,2,4))+(1.,)


def collection(name):
    group=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(group)
    return group


def link(group,name,data):
    ob=bpy.data.objects.new(name,data)
    group.objects.link(ob)
    return ob


def shader(name,color,metal=0,rough=.52):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.diffuse_color=rgb(color)
    tree=mat.node_tree
    bs=tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=rgb(color)
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    return mat,tree,bs


def print_mat(id):
    file=ROOT/'assets'/'deck'/(id+'.png')
    mat,tree,bs=shader('Ink  |  '+id,'#1e3152' if id=='back' else '#fdeccd',.015,.50)
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.location=(-620,360)
    tex.image=bpy.data.images.load(str(file),check_existing=True)
    tex.image.pack()
    tex.extension='EXTEND'
    tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
    # This is also the texture that solid viewport mode displays.
    tree.nodes.active=tex
    if id=='back':
        mask=tree.nodes.new('ShaderNodeRGBToBW')
        mask.location=(-280,30)
        foil=tree.nodes.new('ShaderNodeMath')
        foil.operation='MULTIPLY'
        foil.inputs[1].default_value=.40
        foil.location=(-120,30)
        tree.links.new(tex.outputs['Color'],mask.inputs[0])
        tree.links.new(mask.outputs[0],foil.inputs[0])
        tree.links.new(foil.outputs[0],bs.inputs['Metallic'])
        bs.inputs['Specular IOR Level'].default_value=.23
    else:
        bs.inputs['Specular IOR Level'].default_value=.18
    return mat


def stock():
    """A closed rounded rectangle with four perimeter loops and gilded bevels.
    Local +Z is the back. Local -Z is the face, mapped for a physical Y turn.
    """
    verts,polys,regions=[],[],[]
    for z,inset in [(-THICKNESS/2,.0020),(-THICKNESS/2+.002,0),
                    (THICKNESS/2-.002,0),(THICKNESS/2,.0020)]:
        for k,(u,v) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for n in range(9):
                a=(k+n/8)*pi/2
                verts.append((u*(W/2-RADIUS)+(RADIUS-inset)*cos(a),
                              v*(H/2-RADIUS)+(RADIUS-inset)*sin(a),z))
    count=len(verts)//4
    polys.append(tuple(reversed(range(count))))
    regions.append(1)
    polys.append(tuple(range(3*count,4*count)))
    regions.append(0)
    for k in range(3):
        for i in range(count):
            j=(i+1)%count
            polys.append((k*count+i,k*count+j,(k+1)*count+j,(k+1)*count+i))
            regions.append(2)
    data=bpy.data.meshes.new('Tarot  |  70 × 120 × 0.45 mm')
    data.from_pydata(verts,[],polys)
    data.update()
    uv=data.uv_layers.new(name='Ink')
    for face,region in zip(data.polygons,regions):
        face.material_index=region
        for idx in face.loop_indices:
            x,y,z=verts[data.loops[idx].vertex_index]
            uv.data[idx].uv=(.5+x/W*(-1 if region==1 else 1),.5+y/H)
    assert all(len(p.vertices)>=3 for p in data.polygons)
    return data


def deck(deal,group,names):
    back=print_mat('back')
    rim=shader('Edges  |  brushed gold','#D59B51',.57,.38)[0]
    model=stock()
    model.materials.append(back)
    model.materials.append(None)
    model.materials.append(rim)
    result=[]
    for i,c in enumerate(deal.cards):
        id=c['id']
        ob=link(group,id+'  ·  '+names[id]['name'],model)
        ob.material_slots[1].link='OBJECT'
        ob.material_slots[1].material=print_mat(id)
        ob['card_id']=id
        ob['side']=c['side']
        ob['after_shuffle']=i
        ob['after_cut']=(i-deal.cut)%78
        if i in deal.selected:
            slot=deal.selected.index(i)
            ob['position']=slot+1
            ob['position_label']=deal.slots[slot]
        result.append(ob)
    return result


def cloth(group):
    verts=[(-19,-19,0),(19,-19,0),(19,19,0),(-19,19,0)]
    mesh=bpy.data.meshes.new('Velvet substrate')
    mesh.from_pydata(verts,[],[(0,1,2,3)])
    link(group,'01  |  Peacock velvet',mesh)
    mat,tree,bs=shader('Cloth  |  jade, jacquard','#124240',0,.88)
    mesh.materials.append(mat)
    bs.inputs['Specular IOR Level'].default_value=.09
    nodes,join=tree.nodes,tree.links.new
    coord=nodes.new('ShaderNodeTexCoord')
    coord.location=(-1050,40)
    noise=nodes.new('ShaderNodeTexNoise')
    noise.location=(-820,80)
    noise.inputs['Scale'].default_value=89
    noise.inputs['Detail'].default_value=2
    noise.inputs['Roughness'].default_value=.76
    join(coord.outputs['Object'],noise.inputs['Vector'])
    r=nodes.new('ShaderNodeValToRGB')
    r.location=(-550,260)
    lo,hi=r.color_ramp.elements
    lo.position=.18
    lo.color=rgb('#09262A')
    hi.position=.85
    hi.color=rgb('#184844')
    join(noise.outputs['Fac'],r.inputs['Fac'])
    join(r.outputs['Color'],bs.inputs['Base Color'])
    bump=nodes.new('ShaderNodeBump')
    bump.location=(-230,20)
    bump.inputs['Distance'].default_value=.0012
    bump.inputs['Strength'].default_value=.32
    join(noise.outputs['Fac'],bump.inputs['Height'])
    join(bump.outputs['Normal'],bs.inputs['Normal'])


def engraved(group):
    # Two print layers of very fine gold inlay on the cloth. Mesh geometry
    # avoids transparent decals, external typefaces or image dependencies.
    pale=shader('Gilt  |  bright embroidery','#C99C5B',.38,.48)[0]
    patina=shader('Gilt  |  faded antique brass','#846E45',.27,.62)[0]
    v,p,m=[],[],[]
    def xy(r,a): return (r*cos(a),r*sin(a))
    def poly(points,light=0):
        p.append(tuple(range(len(v),len(v)+len(points))))
        v.extend((x,y,.00027+.00010*light) for x,y in points)
        m.append(light)
    def line(pt,qt,w=.009,light=0):
        x,y=pt; X,Y=qt
        d=max(.0001,((X-x)**2+(Y-y)**2)**.5)
        u,vv=w*(Y-y)/(2*d),w*(x-X)/(2*d)
        poly([(x+u,y+vv),(X+u,Y+vv),(X-u,Y-vv),(x-u,y-vv)],light)
    def arc(x,y,r,w,a=0,b=2*pi,light=0,steps=None):
        n=steps or max(20,int(42*r*(b-a)))
        for i in range(n):
            t=a+(b-a)*i/n
            s=a+(b-a)*(i+1)/n
            poly([(x+rr*cos(aa),y+rr*sin(aa)) for aa,rr in [(t,r),(t,r+w),(s,r+w),(s,r)]],light)
    def star(x,y,r,light=1):
        for k in range(4):
            t=pi*k/2
            poly([(x+rr*cos(a+t),y+rr*sin(a+t)) for a,rr in
                  [(0,r*.72),(pi/4,.22*r),(pi/2,r),(0,0)]],light)
    def dot(x,y,r,light=1):
        poly([(x+r*cos(i*pi/6),y+r*sin(i*pi/6)) for i in range(12)],light)
    for r,w,bright in [(3.72,.011,0),(3.82,.016,0),(4.13,.016,1),(4.18,.007,0),(4.45,.007,0)]:
        arc(0,0,r,w,light=bright)
    for i in range(240):
        a=i*pi/120
        major=i%10==0
        line(xy(3.86 if major else 3.94 if i%5==0 else 4.02,a),xy(4.095,a),.018 if major else .009,1 if major else 0)
        if major:
            x,y=xy(4.45,a)
            dot(x,y,.044 if i%30==0 else .021)
    for i in range(8):
        a=i*pi/4
        x,y=xy(3.47,a)
        star(x,y,.128)
        arc(0,0,3.48,.007,a+.072,a+pi/4-.072)
        for d in [-1,1]:
            line(xy(4.21,a+.036*d),xy(4.63,a),.012,0)
            line(xy(4.21,a+.036*d),xy(4.32,a),.012,0)
    # Paired lunar phases on either side of the central dial.
    for side in (-1,1):
        for j in range(3):
            x,y=side*(4.92+j*.54),0
            r=.17
            arc(x,y,r,.009,light=1)
            if j!=1:
                for k in range(32):
                    a=pi*(k/32-.5); b=a+pi/32
                    poly([(x+side*(1-j)*rr*cos(t),y+.16*sin(t))
                          for t,rr in [(a,.047),(a,.16),(b,.16),(b,.047)]],1)
            else: star(x,y,.09)
        line((side*6.32,0),(side*7.14,0),.009)
        star(side*7.23,0,.09)
    # Sparse constellation clusters outside the focal area.
    rng=random.Random(102)
    for _ in range(365):
        x,y=rng.uniform(-8.4,8.4),rng.uniform(-5.8,5.8)
        d=(x*x+y*y)**.5
        if d<1.8 or 3.3<d<4.7 or (abs(y)<.32 and abs(x)>4.5):continue
        if rng.random()<.13:star(x,y,rng.uniform(.031,.082))
        else:dot(x,y,rng.uniform(.006,.019),rng.randrange(2))
    for sx,sy in ((1,1),(-1,-1)):
        coords=[(4.42,2.76),(4.8,3.35),(5.54,3.26),(5.95,3.81),(6.85,4.14),(6.97,3.5)]
        coords=[(x*sx,y*sy) for x,y in coords]
        for a,b in zip(coords,coords[1:]):line(a,b,.008)
        for x,y in coords:
            star(x,y,.085);arc(x,y,.14,.008,steps=28)
    mesh=bpy.data.meshes.new('Astronomical dial')
    mesh.from_pydata(v,[],p); mesh.update()
    mesh.materials.append(patina); mesh.materials.append(pale)
    for f,region in zip(mesh.polygons,m):f.material_index=region
    link(group,'02  |  Celestial inlay',mesh)


def light(group):
    for name,loc,color,power,size in [('Softbox',(-3.8,-3,8.7),'#FFF1D7',930,5.2),
                                      ('Moonlight',(4.6,4.3,7),'#B9D9FF',690,5.8)]:
        lamp=bpy.data.lights.new(name,'AREA')
        ob=link(group,name,lamp)
        ob.location=loc
        lamp.shape='DISK'
        lamp.color=rgb(color)[:3]
        lamp.energy=power
        lamp.size=size
        ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()
