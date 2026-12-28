"""Open an existing .blend in a NEW background session, verify and export only its deck."""
from pathlib import Path
import argparse
import json
import struct
import sys

import bpy

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from motion import Deal, N, ROOT, IDS, FPS

def verify():
    scene=bpy.context.scene
    deal=Deal(json.loads(bpy.data.texts['Draw.json'].as_string()))
    cards=sorted([c for c in scene.objects if 'card_id' in c],key=lambda c:c['after_shuffle'])
    assert len(cards)==N
    images=set()
    assert scene.frame_end==deal.end and scene.render.fps==FPS
    for obj,c in zip(cards,deal.cards):
        assert obj['card_id']==c['id'] and obj['side']==c['side']
        assert obj.animation_data.action and obj.data.uv_layers.active
        for slot,expected in enumerate(('back',c['id'])):
            mat=obj.material_slots[slot].material
            node=next(n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
            image=node.image
            assert image.packed_file and Path(image.filepath).stem==expected
            assert image.packed_file.size>1024
            images.add(image.name)
    assert len(images)==79
    for f in range(1,deal.end+1):
        scene.frame_set(f)
        for i,ob in enumerate(cards):
            values=(*ob.location,ob.rotation_euler.y,ob.rotation_euler.z)
            assert max(abs(a-b) for a,b in zip(deal.pose(i,f),values))<1e-5, (i,f,values)
    picked=sorted([ob for ob in cards if ob.matrix_world.to_3x3()[2][2]<0],key=lambda ob:ob.location.x)
    assert [ob['card_id'] for ob in picked]==[deal.cards[i]['id'] for i in deal.selected]
    for ob in picked:
        assert (ob.matrix_world.to_3x3()[1][1]<0)==(ob['side']=='reversed')
    scene.frame_set(1)
    print('Verified',len(cards),'cards with',len(images),'packed textures,',deal.end,'frames')
    return deal,cards

def export(target):
    deal,cards=verify()
    if target.exists() or target.suffix.lower()!='.glb':raise ValueError('Choose an unused .glb output path')
    bpy.ops.object.select_all(action='DESELECT')
    # glTF units are metres, whereas the Blender rig uses 0.05 m per unit.
    # A common parent converts both the animated translations and meshes.
    rig=bpy.data.objects.new('Deck • 70 × 120 mm',None)
    bpy.context.collection.objects.link(rig)
    rig.scale=(.05,)*3
    rig.select_set(True)
    for ob in cards:
        ob.parent=rig
        ob.select_set(True)
    bpy.context.view_layer.objects.active=rig
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,
        export_animations=True,export_animation_mode='SCENE',export_anim_scene_split_object=False,export_frame_range=True,
        export_force_sampling=True,export_extras=True,export_materials='EXPORT',
        export_image_format='AUTO',export_yup=True,export_cameras=False,export_lights=False)
    with target.open('rb') as fd:
        magic,version,size,length,kind=struct.unpack('<4sIII4s',fd.read(20))
        assert magic==b'glTF' and version==2 and size==target.stat().st_size and kind==b'JSON'
        data=json.loads(fd.read(length))
    # Besides the 79 maps Cycles may bake another channel for the metallic foil.
    assert {image['name'] for image in data['images']}==set(IDS)|{'back'}
    assert all('bufferView' in image for image in data['images'])
    nodes=data['nodes']
    assert len(data['animations'])==1
    targets={(c['target']['node'],c['target']['path']) for c in data['animations'][0]['channels']}
    found=set()
    for i,node in enumerate(nodes):
        if 'mesh' not in node:continue
        key=node['extras']['card_id']
        assert (i,'translation') in targets and (i,'rotation') in targets
        prims=data['meshes'][node['mesh']]['primitives']
        names={data['materials'][p['material']]['name'] for p in prims}
        assert {'Ink  |  back','Ink  |  '+key}<=names
        found.add(key)
    assert len(found)==N
    print('Verified GLB',len(found),'cards,',len(targets),'animated channels')

if __name__=='__main__':
    if not bpy.app.background:raise RuntimeError('Use a new background session')
    p=argparse.ArgumentParser()
    p.add_argument('--scene',type=Path,default=ROOT/'blender'/'Celestial.blend')
    p.add_argument('--out',type=Path)
    args=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bpy.ops.wm.open_mainfile(filepath=str(args.scene.resolve()),load_ui=False,use_scripts=False)
    if args.out:export(args.out.resolve())
    else:verify()
