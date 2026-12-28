"""Build a self-contained editable scene. Run only in a new background Blender."""
from pathlib import Path
import argparse
import json
import math
import sys

import bpy

sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from motion import Deal, ROOT, FPS, demo, ease
import stage
import props


def bake(cards,cam,deal):
    prefs=bpy.context.preferences.edit
    prefs.keyframe_new_interpolation_type='LINEAR'
    # Keep keys bracketing each hold, and one key per moving frame. No handlers
    # or Python drivers are required to play the saved file.
    for i,ob in enumerate(cards):
        poses=[deal.pose(i,f) for f in range(1,deal.end+1)]
        for k,pose in enumerate(poses):
            if k and k+1<len(poses) and poses[k-1]==pose==poses[k+1]:
                continue
            ob.location=pose[:3]
            ob.rotation_euler=(0,pose[3],pose[4])
            ob.keyframe_insert(data_path='location',frame=k+1,group='Travel')
            ob.keyframe_insert(data_path='rotation_euler',frame=k+1,group='Turn')
    for f in range(1,deal.end+1):
        scale,y,t=deal.camera(f)
        cam.data.ortho_scale=scale
        a=math.radians(-16+25*ease(f,1,97)-9*ease(f,97,158))
        cam.location=(24*math.sin(t)*math.sin(a),y-24*math.sin(t)*math.cos(a),24*math.cos(t))
        cam.rotation_euler=(t,0,a)
        cam.keyframe_insert(data_path='location',frame=f)
        cam.keyframe_insert(data_path='rotation_euler',frame=f)
        cam.data.keyframe_insert(data_path='ortho_scale',frame=f)


def setup(deal):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.name='Celestial  |  Tarot'
    scene.render.engine='CYCLES'
    scene.render.fps=FPS
    scene.frame_start=1
    scene.frame_end=deal.end
    scene.render.resolution_x=1600
    scene.render.resolution_y=1000
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.compression=18
    scene.render.filepath='//renders/tarot_'
    scene.render.use_persistent_data=True
    scene.cycles.samples=32
    scene.cycles.max_bounces=5
    scene.cycles.use_denoising=True
    scene.render.film_transparent=False
    scene.unit_settings.system='METRIC'
    scene.unit_settings.scale_length=.05
    scene.unit_settings.length_unit='MILLIMETERS'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    world=bpy.data.worlds.new('Midnight skylight')
    scene.world=world
    world.use_nodes=True
    bg=world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value=(.29,.40,.54,1.)
    bg.inputs['Strength'].default_value=.28
    names=json.loads((ROOT/'data/tarot.json').read_text(encoding='utf-8'))['cards']
    main=stage.collection('01  |  Cards  •  78')
    table=stage.collection('02  |  Velvet & inlay')
    setdress=stage.collection('03  |  Candles & amethysts')
    studio=stage.collection('04  |  Camera & lights')
    cards=stage.deck(deal,main,names)
    stage.cloth(table)
    stage.engraved(table)
    bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[setdress.name]
    props.build_props()
    for j,lamp in enumerate(o.data for o in setdress.objects if o.type=='LIGHT'):
        power=lamp.energy*1.64
        for f in range(1,deal.end+4,3):
            lamp.energy=power*(1.+.07*math.sin(.59*f+j)+.045*math.sin(.31*f+j))
            lamp.keyframe_insert(data_path='energy',frame=f)
    bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection
    stage.light(studio)
    cam=stage.link(studio,'Camera  |  Table',bpy.data.cameras.new('Lens  |  Overhead'))
    cam.data.type='ORTHO'
    cam.data.passepartout_alpha=1.0
    scene.camera=cam
    for frame,name in deal.markers.items():
        scene.timeline_markers.new(name,frame=frame)
    bake(cards,cam,deal)
    bpy.ops.object.select_all(action='DESELECT')
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            space=area.spaces.active
            space.camera=cam
            space.clip_start=.005
            space.overlay.show_overlays=False
            space.shading.type='SOLID'
            space.shading.color_type='TEXTURE'
            space.shading.light='STUDIO'
            space.shading.show_specular_highlight=False
            space.shading.show_shadows=True
            space.shading.background_type='WORLD'
            space.region_3d.view_perspective='CAMERA'
            space.region_3d.view_camera_zoom=14
    manifest=bpy.data.texts.new('Draw.json')
    manifest.write(json.dumps(deal.data,ensure_ascii=False,indent=2))
    scene['cut']=deal.cut
    scene['picked_cards']=', '.join(cards[i]['card_id'] for i in deal.selected)
    scene['picked_positions']=', '.join(deal.slots)
    scene.sync_mode='FRAME_DROP'
    scene.frame_set(1)
    # Evaluate the actual depsgraph at action boundaries, not just input math.
    for f in (1,76,126,168,deal.end):
        scene.frame_set(f)
        for i,ob in enumerate(cards):
            target=deal.pose(i,f)
            values=(*ob.location,ob.rotation_euler.y,ob.rotation_euler.z)
            assert max(abs(a-b) for a,b in zip(target,values))<.00001, (ob.name,f)
    scene.frame_set(1)
    return scene


def render(scene,args):
    if args.gpu:
        cp=bpy.context.preferences.addons['cycles'].preferences
        cp.compute_device_type='METAL'
        cp.refresh_devices()
        for dev in cp.devices:
            dev.use=dev.type=='METAL'
        if not any(d.use for d in cp.devices): raise RuntimeError('Metal unavailable')
        scene.cycles.device='GPU'
    scene.render.resolution_x=args.width
    scene.render.resolution_y=round(args.width*5/8)
    scene.cycles.samples=args.samples
    scene.cycles.use_denoising=not args.no_denoise
    if args.samples<10:
        scene.cycles.max_bounces=2
        scene.cycles.sample_clamp_indirect=2.
    if args.frames=='all':
        scene.render.filepath=str(args.render/'shot_')
        scene.render.use_overwrite=False
        bpy.ops.render.render(animation=True)
    else:
        for f in map(int,args.frames.split(',')):
            scene.frame_set(f)
            file=args.render/('shot_%04d.png'%f)
            scene.render.filepath=str(file)
            bpy.ops.render.render(write_still=True)
            print('PREVIEW',file,flush=True)


if __name__=='__main__':
    if not bpy.app.background:
        raise RuntimeError('Use a separate background Blender process to keep open scenes intact.')
    parser=argparse.ArgumentParser()
    parser.add_argument('--draw',type=Path)
    parser.add_argument('--save',type=Path)
    parser.add_argument('--render',type=Path)
    parser.add_argument('--frames',default='1,49,100,166,260,305,343')
    parser.add_argument('--width',type=int,default=1120)
    parser.add_argument('--samples',type=int,default=8)
    parser.add_argument('--gpu',action='store_true')
    parser.add_argument('--no-denoise',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    data=json.loads(args.draw.read_text(encoding='utf-8')) if args.draw else demo()
    deal=Deal(data)
    scene=setup(deal)
    scene['source']='Browser deal' if args.draw else 'Directed demo  |  XVII, XVIII, XIX'
    print('SCENE',scene['picked_cards'],len(scene.objects),'objects,',deal.end,'frames',flush=True)
    if args.save or not args.render:
        target=(args.save or ROOT/'blender'/('Replay.blend' if args.draw else 'Celestial.blend')).resolve()
        if target.suffix!='.blend': raise ValueError('Expected a .blend output')
        if target.exists(): raise FileExistsError('Choose a new filename to preserve edits: '+str(target))
        target.parent.mkdir(parents=True,exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(target),compress=True)
    if args.render:
        args.render=args.render.resolve()
        args.render.mkdir(parents=True,exist_ok=True)
        render(scene,args)
