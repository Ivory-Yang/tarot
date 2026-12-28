"""Extract the visible stock and 76 shuffle samples from Blender's Deck.glb.

The web player never loads the textures, faces or the demo draw from this
file. It only needs the back outline, side wall, and the 78 anonymous tracks,
in their *post-shuffle* order. glTF (X, Y, Z) maps to Blender (X, -Z, Y).
"""

import json
import math
from pathlib import Path
import struct

GLB = Path(__file__).resolve().parents[1] / 'blender' / 'Deck.glb'
SAMPLES, RATE, N, QUANT = 76, 24, 78, 100000


def _check(ok, why):
    if not ok:
        raise ValueError(f'Unsupported Deck.glb: {why}')


def _view(stream):
    magic, version, total, length, section = struct.unpack('<4sIII4s', stream.read(20))
    _check(magic == b'glTF' and version == 2 and total == GLB.stat().st_size
           and section == b'JSON', 'expected a binary glTF 2.0 scene')
    doc = json.loads(stream.read(length))
    size, kind = struct.unpack('<I4s', stream.read(8))
    first = stream.tell()
    _check(kind == b'BIN\x00' and first + size == total, 'bad binary section')

    def rows(index, count=None):
        acc = doc['accessors'][index]
        buf = doc['bufferViews'][acc['bufferView']]
        _check(acc['componentType'] == 5126 and not buf['buffer'] and 'sparse' not in acc,
               'expected packed float channels')
        line = struct.Struct('<' + str({'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]) + 'f')
        length = acc['count'] if count is None else count
        step = buf.get('byteStride', line.size)
        start = acc.get('byteOffset', 0)
        used = (length - 1)*step + line.size
        _check(length <= acc['count'] and start + used <= buf['byteLength'], 'truncated accessor')
        stream.seek(first + buf.get('byteOffset', 0) + start)
        data = stream.read(used)
        return [line.unpack_from(data, i * step) for i in range(length)]

    return doc, rows


def _profile(doc, mesh, rows):
    parts = doc['meshes'][mesh]['primitives']
    by_name = {doc['materials'][p['material']]['name']: p['attributes'] for p in parts}
    back = by_name['Ink  |  back']
    face = rows(back['POSITION'])
    edge = rows(by_name['Edges  |  brushed gold']['POSITION'])
    uv = rows(back['TEXCOORD_0'])
    xyz = list(zip(*edge))
    w, thick, h = (round(max(v) - min(v), 6) for v in xyz)
    _check(0 < thick < w < h, 'bad card dimensions')
    _check(len(uv) == len(face) and all(
        abs(y-thick/2) < 1e-6 and abs(.5+x/w-u) < 1e-5 and abs(.5+z/h-v) < 1e-5
        for (x,y,z),(u,v) in zip(face,uv)), 'back UV mismatch')

    # Canvas local Y runs downwards, like glTF texture V. Winding is clockwise.
    def ring(points):
        pts = {(round(x, 6), round(z, 6)) for x, _, z in points}
        return sorted(pts, key=lambda pt: math.atan2(pt[1], pt[0]))

    inset = ring(face)
    sleeve = ring((x,y,z) for x,y,z in edge if abs(y) < thick/2 - .00001)
    _check(len(inset) == len(sleeve) >= 12, 'missing bevel loops')
    return dict(width=w, height=h, thick=thick, back=inset, rim=sleeve)


def bake_rig():
    with GLB.open('rb') as stream:
        doc, rows = _view(stream)
        nodes = doc['nodes']
        root, = doc['scenes'][doc.get('scene', 0)]['nodes']
        indices = sorted(nodes[root]['children'], key=lambda i: nodes[i]['extras']['after_shuffle'])
        _check([nodes[i]['extras']['after_shuffle'] for i in indices] == list(range(N)),
               'bad card order')
        _check(len({nodes[i]['extras']['card_id'] for i in indices}) == N, 'duplicate cards')
        curves, = doc['animations']
        tracks = {(c['target']['node'], c['target']['path']): curves['samplers'][c['sampler']]
                  for c in curves['channels']}
        profiles = {}
        frames = [[] for _ in range(SAMPLES)]
        for i in indices:
            node = nodes[i]
            # Blender can deduplicate vertex buffers across distinct face materials.
            mesh = node['mesh']
            signature = tuple(a['attributes']['POSITION'] for a in doc['meshes'][mesh]['primitives'])
            if signature not in profiles:
                profiles[signature] = _profile(doc, mesh, rows)
            arrays = []
            for path in ('translation', 'rotation'):
                channel = tracks[i, path]
                times = rows(channel['input'], SAMPLES)
                _check(channel.get('interpolation','LINEAR') == 'LINEAR' and all(
                    abs(t[0]*RATE - n) < .0001 for n,t in enumerate(times,1)), 'wrong sample rate')
                arrays.append(rows(channel['output'], SAMPLES))

            for frame, (point, rotation) in enumerate(zip(*arrays)):
                x, z, minus_y = point
                qx, qy, qz, qw = rotation
                _check(abs(minus_y)+abs(qx)+abs(qz) < 1e-5, 'non-planar shuffle')
                # Erase only the demo card orientation. The shared back is half-turn symmetric.
                angle = math.remainder(2*math.atan2(qy, qw), math.pi)
                frames[frame].extend(round(v * QUANT) for v in (x, z, angle))

        shape = next(iter(profiles.values()))
        _check(all(p == shape for p in profiles.values()), 'non-identical stock')
        layers = frames[-1][1::3]
        pitch = layers[-2] - layers[-1]
        _check(pitch > QUANT * shape['thick'] and all(
            abs(z - layers[-1] - pitch*(N-1-i)) <= 1 for i,z in enumerate(layers)), 'invalid pitch')
        _check(not any(frames[-1][::3] + frames[-1][2::3]), 'shuffle did not settle')
        return dict(**shape, count=N, pitch=pitch/QUANT, floor=layers[-1]/QUANT,
                    quant=QUANT, frames=frames)


if __name__ == '__main__':
    result = bake_rig()
    print(result['count'], 'cards,', len(result['frames']), 'frames,',
          len(json.dumps(result, separators=(',', ':'))), 'bytes')
