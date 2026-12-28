"""Tabletop still life for the tarot scene. All dimensions are in scene units."""

from math import cos, sin, tau

import bpy


def _surface(label, color, roughness, metal=0.0, grain=0.0):
    material = bpy.data.materials.new("Props • " + label)
    material.diffuse_color = (*color, 1)
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    if grain:
        coord = tree.nodes.new("ShaderNodeTexCoord")
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 63
        noise.inputs["Detail"].default_value = 3
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = grain
        bump.inputs["Distance"].default_value = 0.008
        tree.links.new(coord.outputs["Object"], noise.inputs["Vector"])
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return material


def _flame_material(label, color, power, opacity):
    material = bpy.data.materials.new("Props • " + label)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    glow = tree.nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = (*color, 1)
    glow.inputs["Strength"].default_value = power
    surface = glow.outputs[0]
    if opacity < 1:
        clear = tree.nodes.new("ShaderNodeBsdfTransparent")
        mix = tree.nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = opacity
        tree.links.new(clear.outputs[0], mix.inputs[1])
        tree.links.new(surface, mix.inputs[2])
        surface = mix.outputs[0]
    tree.links.new(surface, output.inputs["Surface"])
    return material


def _amethyst(label, light):
    # The vertical gradient is local to each crystal. The facets share a
    # continuous color field but each plane catches a different highlight.
    mat = _surface(label, (0.16, 0.065, 0.32), 0.23, 0.09)
    tree = mat.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["IOR"].default_value = 1.54
    shader.inputs["Transmission Weight"].default_value = 0.075
    shader.inputs["Coat Weight"].default_value = 0.28
    shader.inputs["Coat Roughness"].default_value = 0.14
    tex = tree.nodes.new("ShaderNodeTexCoord")
    xyz = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(tex.outputs["Generated"], xyz.inputs[0])
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    tree.links.new(xyz.outputs["Z"], ramp.inputs["Fac"])
    stops = ramp.color_ramp.elements
    for p, color in (
        (0.0, (0.038, 0.017, 0.076)),
        (0.29, (0.105, 0.044, 0.221)),
        (0.56, (0.192, 0.082, 0.345)),
        (0.70, (0.116, 0.036, 0.239)),
        (0.85, (0.350, 0.224, 0.554)),
        (1.0, (0.764, 0.676, 0.949)),
    ):
        stop = stops[0] if p == 0 else stops[-1] if p == 1 else stops.new(p)
        stop.color = (*[min(1, c * light) for c in color], 1)
    tree.links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(ramp.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 0.085
    return mat


def _mesh(label, location, verts, faces, materials, smooth=True):
    name = "Props • " + label
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    mesh.update()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    bpy.context.collection.objects.link(obj)
    return obj


def _turned(label, origin, profile, material, deform=None, steps=96, closed=False):
    """Sweep a radial profile from its underside, up the outside and inward."""
    verts, rings, faces = [], [], []
    for index, (radius, z) in enumerate(profile):
        ring = []
        for j in range(1 if radius == 0 else steps):
            angle = tau * j / steps
            point = (radius * cos(angle), radius * sin(angle), z)
            if deform:
                point = deform(index, angle, *point)
            ring.append(len(verts))
            verts.append(point)
        rings.append(ring)
    if closed:
        rings.append(rings[0])
    for lower, upper in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            if len(lower) == 1:
                faces.append((lower[0], upper[j], upper[i]))
            elif len(upper) == 1:
                faces.append((lower[i], lower[j], upper[0]))
            else:
                faces.append((lower[i], lower[j], upper[j], upper[i]))
    return _mesh(label, origin, verts, faces, [material])


def _ring(label, origin, radius, z, width, material):
    profile = [(radius + width * cos(i * tau / 12), z + width * sin(i * tau / 12))
               for i in range(12)]
    return _turned(label, origin, profile, material, steps=128, closed=True)


def _wire(label, origin, paths, thickness, material, cyclic=False):
    name = "Props • " + label
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = thickness
    data.bevel_resolution = 2
    data.use_fill_caps = True
    for pts in paths:
        spline = data.splines.new("POLY")
        spline.points.add(len(pts) - 1)
        for pt, xyz in zip(spline.points, pts):
            pt.co = (*xyz, 1)
        spline.use_cyclic_u = cyclic
    data.materials.append(material)
    obj = bpy.data.objects.new(name, data)
    obj.location = origin
    bpy.context.collection.objects.link(obj)
    return obj


def _tray(origin, brass, gilt, patina):
    # A foot, low basin and broad raised lip support the two pillars.
    _turned("Petalled salver", origin, [
        (0, 0.039), (0.675, 0.039), (0.7, 0.035), (0.72, 0.005),
        (0.74, 0.002), (0.775, 0.002), (0.79, 0.009), (0.815, 0.047),
        (0.962, 0.069), (1.021, 0.089), (1.062, 0.118), (1.068, 0.142),
        (1.061, 0.166), (1.04, 0.179), (1.01, 0.166), (0.989, 0.146),
        (0.975, 0.142), (0.868, 0.142), (0.851, 0.137), (0.835, 0.115),
        (0.81, 0.107), (0.78, 0.105), (0, 0.105)
    ], brass, steps=160)
    for r, z, w, mat in (
        (1.041, 0.177, 0.012, gilt), (0.997, 0.153, 0.007, patina),
        (0.986, 0.147, 0.006, gilt), (0.863, 0.14, 0.009, gilt),
        (0.819, 0.111, 0.006, patina)
    ):
        _ring("Turned salver fillet", origin, r, z, w, mat)
    # A single curve object contains the marquise-shaped inlay around the rim.
    leaves = []
    for k in range(26):
        points = []
        for i in range(24):
            a = i * tau / 24
            phi = k * tau / 26 + 0.103 * cos(a)
            r = 0.924 + 0.043 * sin(a) * abs(sin(a))
            points.append((r * cos(phi), r * sin(phi), 0.144))
        leaves.append(points)
    _wire("Salver laurel", origin, leaves, 0.006, gilt, cyclic=True)


def _fire(label, center, scale, lean, core, mantle, charcoal):
    def flame_shape(i, angle, x, y, z):
        return (scale * (x + lean * z * z), scale * (0.88 * y + 0.02 * z),
                scale * z)

    _wire(label + " wick", center, [[(0, 0, -0.016), (0.007, 0, 0.059),
                                   (-0.009, 0, 0.107)]], 0.012 * scale, charcoal)
    for suffix, mat, profile in (
        (" halo", mantle, [(0, 0.049), (0.04, 0.053), (0.078, 0.081),
                            (0.094, 0.122), (0.09, 0.173), (0.075, 0.227),
                            (0.048, 0.296), (0.025, 0.365), (0.012, 0.419), (0, 0.468)]),
        (" heart", core, [(0, 0.067), (0.035, 0.075), (0.056, 0.113),
                          (0.061, 0.153), (0.048, 0.208), (0.024, 0.263), (0, 0.348)]),
    ):
        flame = _turned(label + suffix, center, profile, mat, flame_shape, 32)
        flame.visible_shadow = False
    light = bpy.data.lights.new("Props • " + label + " soft amber", "POINT")
    light.energy = 17 * scale * scale
    light.color = (1, 0.456, 0.126)
    light.shadow_soft_size = 0.265 * scale
    lamp = bpy.data.objects.new(light.name, light)
    lamp.location = (center[0] + 0.042 * lean, center[1], center[2] + 0.205 * scale)
    bpy.context.collection.objects.link(lamp)


def _pillar(label, x, y, radius, height, phase, wax, melted, fire, drips):
    base = 0.105
    def lip(angle):
        return (0.017 * sin(3 * angle + phase) + 0.009 * cos(5 * angle - phase)
                + 0.004 * sin(8 * angle + phase))

    def surface(i, angle, vx, vy, z):
        relief = (1 + 0.006 * cos(7 * angle + phase) + 0.004 * sin(4 * angle))
        factor = (0, 0, 0, 0, 0, 0.53, 0.82, 1, 1, 0.77, 0.37, 0, 0)[i]
        return (vx * relief, vy * relief, z + factor * lip(angle))

    r, h = radius, height
    _turned(label + " ivory pillar", (x, y, base), [
        (0, 0), (r - 0.03, 0), (r - 0.009, 0.006), (r, 0.021),
        (r, h * 0.55), (r, h - 0.117), (r + 0.002, h - 0.045),
        (r - 0.006, h - 0.014), (r - 0.028, h), (r * 0.795, h - 0.013),
        (r * 0.6, h - 0.054), (r * 0.42, h - 0.084), (0, h - 0.088)
    ], wax, surface)
    _turned(label + " melt pool", (x, y, base + h - 0.07), [
        (0, -0.025), (0.47 * r, -0.019), (0.552 * r, 0.001),
        (0.514 * r, 0.004), (0.401 * r, 0.002), (0, 0)
    ], melted, steps=48)
    for phi, length, width in drips:
        # The lower end rounds out like a bead, then narrows into a trail.
        xx, yy = x + cos(phi) * (r - 0.009), y + sin(phi) * (r - 0.009)
        origin = (xx, yy, base + h + lip(phi) - length - 0.016)
        _turned(label + " wax trail", origin, [
            (0, 0), (0.75 * width, width * 0.26), (width, width),
            (width * 0.65, width * 1.94), (width * 0.53, length * 0.53),
            (width * 0.70, length * 0.84), (width * 1.12, length * 0.94),
            (width * 0.93, length), (0, length + 0.01)
        ], wax, steps=22)
    _fire(label, (x, y, base + h - 0.068), 1 if h > 1 else 0.84,
          0.235 if h > 1 else -0.225, *fire)


def _votive(origin, brass, gilt, patina, wax, melted, fire):
    # Shallow flutes fade into smooth rims above and below the bowl.
    def flutes(i, a, x, y, z):
        amp = {9: 0.011, 10: 0.023, 11: 0.021, 12: 0.008}.get(i, 0)
        dent = amp * (0.5 + 0.5 * cos(32 * a))
        return x - dent * cos(a), y - dent * sin(a), z

    _turned("Fluted brass votive", origin, [
        (0, 0.018), (0.373, 0.018), (0.403, 0.004), (0.427, 0.002),
        (0.457, 0.012), (0.459, 0.037), (0.436, 0.057), (0.384, 0.076),
        (0.398, 0.104), (0.515, 0.139), (0.64, 0.202), (0.704, 0.297),
        (0.737, 0.402), (0.739, 0.458), (0.763, 0.476), (0.772, 0.504),
        (0.769, 0.521), (0.756, 0.53), (0.735, 0.524), (0.721, 0.508),
        (0.713, 0.478), (0.676, 0.405), (0.582, 0.256), (0, 0.225)
    ], brass, flutes, 256)
    for r, z, w, mat in (
        (0.45, 0.04, 0.012, gilt), (0.385, 0.085, 0.014, patina),
        (0.74, 0.429, 0.009, gilt), (0.742, 0.449, 0.009, patina),
        (0.758, 0.523, 0.012, gilt), (0.712, 0.482, 0.008, patina)
    ):
        _ring("Votive chased band", origin, r, z, w, mat)
    _turned("Votive ivory wax", origin, [
        (0, 0.301), (0.568, 0.311), (0.698, 0.434), (0.699, 0.450),
        (0.681, 0.446), (0.577, 0.443), (0.327, 0.432), (0.26, 0.414),
        (0.19, 0.405), (0, 0.402)
    ], wax)
    _turned("Votive melt pool", origin, [
        (0, 0.395), (0.236, 0.405), (0.254, 0.414), (0.206, 0.413), (0, 0.411)
    ], melted, steps=64)
    _fire("Votive", (origin[0], origin[1], origin[2] + 0.413),
          0.95, -0.27, *fire)


def _crystal(label, position, radius, height, lean, twist, mats):
    # The irregular hexagonal shaft leans while its base stays on the table.
    # Dissimilar facet heights and an offset apex keep the tips asymmetrical.
    verts, faces, shades = [], [], []
    for ring, (t, size) in enumerate(((0, 0.81), (0.08, 1), (0.705, 0.97))):
        for j in range(6):
            a = twist + j * tau / 6
            r = radius * size * (1 + 0.064 * sin(3 * a + twist) + 0.04 * cos(2 * a))
            f = t + (0.078 * sin(2 * a) if ring == 2 else 0)
            verts.append((r * cos(a) + f * lean[0], r * sin(a) + f * lean[1],
                          f * height))
    verts.append((lean[0] + 0.11 * radius * cos(twist),
                  lean[1] + 0.17 * radius * sin(twist), height))
    faces.append(tuple(reversed(range(6))))
    shades.append(0)
    for j in range(6):
        k = (j + 1) % 6
        for offset in (0, 6):
            faces.append((offset + j, offset + k, offset + k + 6, offset + j + 6))
            shades.append((j + int(3 * twist)) % 3)
        faces.append((12 + j, 12 + k, 18))
        shades.append(1 + j % 2)
    obj = _mesh(label, (*position, 0.002), verts, faces, mats, smooth=False)
    for poly, shade in zip(obj.data.polygons, shades):
        poly.material_index = shade
    bevel = obj.modifiers.new("Props • Fine cut edges", "BEVEL")
    bevel.width = 0.004
    bevel.segments = 2


def build_props():
    """Create the tabletop props without changing the active scene or selection."""
    brass = _surface("Aged brass", (0.384, 0.192, 0.057), 0.32, 0.88, 0.12)
    gilt = _surface("Polished fillets", (0.738, 0.431, 0.139), 0.215, 0.91)
    patina = _surface("Burnished grooves", (0.094, 0.045, 0.017), 0.43, 0.73)
    wax = _surface("Warm ivory", (0.811, 0.685, 0.482), 0.45, grain=0.055)
    shader = wax.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Subsurface Weight"].default_value = 0.072
    shader.inputs["Subsurface Scale"].default_value = 0.062
    melted = _surface("Liquid wax", (0.883, 0.603, 0.269), 0.225)
    fire = (_flame_material("Luminous wick", (1, 0.762, 0.272), 4.2, 1),
            _flame_material("Amber mantle", (1, 0.255, 0.021), 2.5, 0.42),
            _surface("Charred wick", (0.041, 0.014, 0.006), 0.76))

    _tray((-6.255, 3.136, 0), brass, gilt, patina)
    _pillar("Tall", -6.60, 3.29, 0.426, 1.47, 0.8, wax, melted, fire,
            ((-2.18, 0.22, 0.031), (-1.79, 0.41, 0.042), (-1.63, 0.17, 0.028),
             (-0.38, 0.205, 0.03), (1.32, 0.29, 0.036)))
    _pillar("Short", -5.87, 2.956, 0.323, 0.884, 2.3, wax, melted, fire,
            ((-1.12, 0.24, 0.034), (-0.86, 0.12, 0.022), (2.2, 0.196, 0.03)))
    _votive((6.8, 1.55, 0), brass, gilt, patina, wax, melted, fire)

    quartz = [_amethyst(name, power) for name, power in
              (("Dusk violet", 0.69), ("Iris", 0.94), ("Lilac", 1.23))]
    for idx, spec in enumerate((
        ((-6.842, -3.795), 0.269, 1.045, (-0.042, 0.092), 0.26),
        ((-7.139, -3.795), 0.196, 0.696, (-0.271, 0.129), 1.52),
        ((-6.554, -3.802), 0.181, 0.689, (0.226, 0.144), 2.20),
        ((-6.888, -4.035), 0.181, 0.474, (-0.123, -0.225), 0.99),
        ((-6.505, -4.139), 0.139, 0.284, (0.182, -0.097), 2.56)
    )):
        _crystal("Amethyst %02d" % (idx + 1), *spec, quartz)
